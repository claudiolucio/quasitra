import type { AnalysisResult } from '../../packages/quasitra-analyzer/types.ts';

function createReportFileName({ address, inspectedAt }: AnalysisResult) {
  const timestamp = inspectedAt.replace(/\.\d+Z$/, 'Z').replaceAll(':', '-');
  return `quasitra-analysis-${address.slice(0, 8)}-${timestamp}.json`;
}

/** Saves the displayed result unchanged, so the file and the page always carry the same evidence. */
export function downloadReport(result: AnalysisResult) {
  const content = `${JSON.stringify(result, null, 2)}\n`;
  const fileUrl = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = fileUrl;
  link.download = createReportFileName(result);
  link.click();
  // Revoking in the same task can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(fileUrl), 1_000);
}
