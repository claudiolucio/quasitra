import { StrKey } from '@stellar/stellar-sdk';
import type {
  AccountSigning, AnalysisResult, Evidence, Finding, InspectAccount, SecurityMode,
} from '../../packages/quasitra-analyzer/types.ts';
import {
  describeNextStep, describeResult, evidenceKindLabels, evidenceOutcomeLabels, findingStatusLabels,
  signatureLabels, signerTypeLabels,
} from './analyzer-copy.ts';
import { downloadReport } from './analyzer-report.ts';
import './analyzer.css';
import { accountUrl, transactionUrl } from './explorer.ts';
import { renderObservedPlate, type PlateMode } from './identity-plate.ts';

type AnalyzerOptions = { inspectAccount: InspectAccount; notice?: string };

const plateModes: Record<SecurityMode, PlateMode> = {
  classical: 'classical',
  hybrid: 'hybrid',
  'post-quantum': 'postquantum',
  unknown: 'unobserved',
};

function requireElement<ElementType extends HTMLElement>(selector: string): ElementType {
  const node = document.querySelector<ElementType>(selector);
  if (!node) throw new Error(`Missing element ${selector}`);
  return node;
}

function createElement<TagName extends keyof HTMLElementTagNameMap>(
  tagName: TagName, text = '', className = '',
): HTMLElementTagNameMap[TagName] {
  const node = document.createElement(tagName);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function createExternalLink(text: string, url: string) {
  const link = createElement('a', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function createButton(text: string, onClick: () => void) {
  const button = createElement('button', text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

function createDefinition(term: string, detail: string | Node) {
  const row = document.createElement('div');
  const description = document.createElement('dd');
  description.append(detail);
  row.append(createElement('dt', term), description);
  return row;
}

function createParagraphList(items: string[]) {
  const list = document.createElement('ul');
  list.append(...items.map((item) => createElement('li', item)));
  return list;
}

/** Returns a message when the address cannot be analyzed, so no request is made. */
function findAddressProblem(address: string): string | undefined {
  if (!address) return 'Enter a Stellar address that starts with G or C.';
  if (StrKey.isValidEd25519SecretSeed(address)) {
    return 'That was a secret key, so it was cleared and not sent. Analysis only needs a public address.';
  }
  if (!StrKey.isValidEd25519PublicKey(address) && !StrKey.isValidContract(address)) {
    return 'This is not a valid G or C address. Check for missing or extra characters.';
  }
  return undefined;
}

function renderEvidence(evidence: Evidence) {
  const fields = document.createElement('dl');
  fields.append(
    createDefinition('Source', evidenceKindLabels[evidence.kind]),
    createDefinition('Method', evidence.method),
  );
  if (evidence.outcome) fields.append(createDefinition('Outcome', evidenceOutcomeLabels[evidence.outcome]));
  if (evidence.ledger !== undefined) fields.append(createDefinition('Ledger', String(evidence.ledger)));
  if (evidence.codeHash) fields.append(createDefinition('Code hash', evidence.codeHash));
  if (evidence.transactionHash) {
    fields.append(createDefinition(
      'Transaction', createExternalLink(evidence.transactionHash, transactionUrl(evidence.transactionHash)),
    ));
  }
  const item = document.createElement('li');
  item.append(createElement('p', evidence.detail), fields);
  return item;
}

function renderFinding(finding: Finding, allEvidence: Evidence[]) {
  const item = createElement('li', '', 'finding');
  item.dataset.status = finding.status;
  const heading = createElement('h4', finding.property);
  const status = createElement('strong', findingStatusLabels[finding.status], 'finding-status');
  item.append(status, heading, createElement('p', finding.rationale));
  if (finding.recommendation) item.append(createElement('p', finding.recommendation));

  const evidence = allEvidence.filter(({ id }) => finding.evidenceIds.includes(id));
  if (evidence.length === 0) {
    item.append(createElement('p', 'No ledger evidence is attached to this finding.', 'finding-note'));
    return item;
  }
  const disclosure = document.createElement('details');
  const evidenceList = createElement('ul', '', 'evidence-list');
  evidenceList.append(...evidence.map(renderEvidence));
  disclosure.append(createElement('summary', `Show evidence (${evidence.length})`), evidenceList);
  item.append(disclosure);
  return item;
}

function renderOverview(result: AnalysisResult) {
  const { title, explanation } = describeResult(result);
  const isRecognized = result.recognition === 'recognized';
  const overview = createElement('div', '', 'analysis-overview');
  const plate = createElement('div', '', 'analysis-plate');
  renderObservedPlate(plate, isRecognized ? plateModes[result.mode] : 'unobserved', title);

  const readout = document.createElement('div');
  const facts = createElement('dl', '', 'analysis-facts');
  facts.append(createDefinition('Address', createExternalLink(result.address, accountUrl(result.address))));
  if (result.requiredSignatures?.length) {
    const signatures = result.requiredSignatures.map((algorithm) => signatureLabels[algorithm]).join(' + ');
    facts.append(createDefinition('Signatures required to spend', signatures));
  }
  if (result.implementation) {
    const { name, codeHash, sourceCommit } = result.implementation;
    facts.append(createDefinition('Recognized as', name), createDefinition('Code hash', codeHash));
    if (sourceCommit) facts.append(createDefinition('Source commit', sourceCommit));
  }
  const inspectedAt = createElement('time', new Date(result.inspectedAt).toLocaleString('en', {
    dateStyle: 'medium', timeStyle: 'long',
  }));
  inspectedAt.dateTime = result.inspectedAt;
  facts.append(createDefinition('Network', 'Stellar Testnet'), createDefinition('Checked', inspectedAt));
  if (result.diagnostic) facts.append(createDefinition('Technical detail', result.diagnostic.detail));
  readout.append(createElement('h2', title), createElement('p', explanation), facts);
  overview.append(plate, readout);
  return overview;
}

function renderAccountSigning({ signers, thresholds }: AccountSigning) {
  const section = document.createElement('section');
  const table = createElement('table', '', 'signer-table');
  table.createCaption().textContent = 'Signers registered on the account';
  const header = table.createTHead().insertRow();
  for (const columnName of ['Type', 'Public key', 'Weight']) {
    const headerCell = createElement('th', columnName);
    headerCell.scope = 'col';
    header.append(headerCell);
  }
  const body = table.createTBody();
  for (const signer of signers) {
    const row = body.insertRow();
    for (const value of [signerTypeLabels[signer.type], signer.key, String(signer.weight)]) {
      row.insertCell().textContent = value;
    }
  }
  section.append(
    createElement('h3', 'Signers and thresholds'),
    table,
    createElement('p', `Thresholds: low ${thresholds.low}, medium ${thresholds.medium}, high ${thresholds.high}. `
      + 'An operation needs signers whose combined weight reaches its threshold.'),
  );
  return section;
}

function renderNextStep(result: AnalysisResult) {
  const nextStep = describeNextStep(result);
  if (!nextStep) return undefined;
  const section = createElement('section', '', 'research-note');
  section.append(createElement('h3', nextStep.title));
  section.append(...nextStep.paragraphs.map((paragraph) => createElement('p', paragraph)));
  if (result.accountKind === 'G') {
    section.append(createExternalLink('Read the foundation’s plan', 'https://stellar.org/quantum-readiness'));
  }
  if (nextStep.offersThreatLab) {
    const threatLabLink = createElement('a', 'Try the transition in Threat Lab', 'demo-link');
    threatLabLink.href = '#demo';
    const actions = createElement('p', '', 'project-actions');
    actions.append(threatLabLink);
    section.append(actions, createElement(
      'p', 'Threat Lab creates a separate practice account. It does not change the address you analyzed.', 'finding-note',
    ));
  }
  return section;
}

function renderResult(result: AnalysisResult, onRetry: () => void) {
  const actions = createElement('div', '', 'analysis-actions');
  if (result.recognition === 'unavailable') actions.append(createButton('Try again', onRetry));
  actions.append(createButton('Download JSON report', () => downloadReport(result)));
  const sections: Node[] = [renderOverview(result), actions];
  if (result.accountSigning) sections.push(renderAccountSigning(result.accountSigning));
  if (result.findings.length > 0) {
    const findings = createElement('ul', '', 'finding-list');
    findings.append(...result.findings.map((finding) => renderFinding(finding, result.evidence)));
    sections.push(createElement('h3', 'Findings'), findings);
  }
  const nextStep = renderNextStep(result);
  if (nextStep) sections.push(nextStep);
  if (result.limitations.length > 0) {
    sections.push(createElement('h3', 'Limits of this analysis'), createParagraphList(result.limitations));
  }
  return sections;
}

export function mountAnalyzer({ inspectAccount, notice }: AnalyzerOptions) {
  const form = requireElement<HTMLFormElement>('#analyzer-form');
  const addressInput = requireElement<HTMLInputElement>('#analyzer-address');
  const submitButton = requireElement<HTMLButtonElement>('#analyzer-submit');
  const inputError = requireElement('#analyzer-error');
  const status = requireElement('#analyzer-status');
  const resultPanel = requireElement('#analyzer-result');
  const noticePanel = requireElement('#analyzer-notice');
  let activeRequest: AbortController | undefined;

  function showInputProblem(problem: string | undefined) {
    inputError.textContent = problem ?? '';
    addressInput.setAttribute('aria-invalid', String(problem !== undefined));
  }

  async function analyze(address: string) {
    activeRequest?.abort();
    activeRequest = undefined;
    resultPanel.replaceChildren();
    resultPanel.removeAttribute('aria-busy');
    status.textContent = '';

    const problem = findAddressProblem(address);
    showInputProblem(problem);
    if (problem) {
      if (StrKey.isValidEd25519SecretSeed(address)) addressInput.value = '';
      addressInput.focus();
      return;
    }

    const request = new AbortController();
    activeRequest = request;
    resultPanel.setAttribute('aria-busy', 'true');
    status.textContent = 'Reading the account from Testnet…';
    try {
      const result = await inspectAccount(address, { signal: request.signal });
      if (request.signal.aborted) return;
      resultPanel.replaceChildren(...renderResult(result, () => void analyze(address)));
      const { title } = describeResult(result);
      status.textContent = result.recognition === 'unavailable'
        ? `Analysis incomplete: ${title}.` : `Analysis finished: ${title}.`;
    } catch (error) {
      if (request.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      status.textContent = `The analysis could not finish: ${message}. Select Analyze to try again.`;
    } finally {
      if (activeRequest === request) resultPanel.removeAttribute('aria-busy');
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void analyze(addressInput.value.trim());
  });
  document.querySelectorAll<HTMLButtonElement>('[data-example-address]').forEach((exampleButton) => {
    exampleButton.addEventListener('click', () => {
      addressInput.value = exampleButton.dataset.exampleAddress ?? '';
      void analyze(addressInput.value);
    });
  });
  noticePanel.textContent = notice ?? '';
  noticePanel.hidden = !notice;
  submitButton.disabled = false;
}
