import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder,
  authorizeEntry, hash, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import type { Transaction } from '@stellar/stellar-sdk';

type Invoke = ReturnType<Contract['call']>;
type Signer = (payload: Uint8Array) => xdr.ScVal;
type AuthMode = rpc.Api.SimulationAuthMode;
type Recording = { unsigned: Transaction; entry: xdr.SorobanAuthorizationEntry; ledger: number };
type Progress = (event: { label: string; status: string; hash: string; ledger?: number }) => void;

export const modes = ['Classical', 'Hybrid', 'PostQuantum'] as const;
export type Mode = 0 | 1 | 2;
const network = Networks.TESTNET;

function requireSuccess(simulation: rpc.Api.SimulateTransactionResponse) {
  if (rpc.Api.isSimulationError(simulation)) throw new Error(simulation.error);
  if (rpc.Api.isSimulationRestore(simulation)) throw new Error('Testnet footprint requires restoration');
  return simulation;
}

export function createSession(feePayer = Keypair.random(), onProgress: Progress = () => {}) {
  const server = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 15_000 });
  const payer = Address.fromString(feePayer.publicKey());
  const asset = new Contract(Asset.native().contractId(network));
  const classical = Keypair.random();
  const { publicKey, secretKey } = ml_dsa65.keygen();
  const edSignature = (signer: Keypair): Signer => (payload) => xdr.ScVal.scvBytes(signer.sign(payload));
  const ed = edSignature(classical);
  const pq: Signer = (payload) => xdr.ScVal.scvBytes(ml_dsa65.sign(payload, secretKey));
  const hybridSignature = (ed: xdr.ScVal, pq: xdr.ScVal) => xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('classical'), val: ed }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('post_quantum'), val: pq }),
  ]);
  const hybrid: Signer = (payload) => hybridSignature(ed(payload), pq(payload));

  async function prepare(fund: boolean) {
    if ((await server.getVersionInfo()).protocolVersion !== 30) {
      throw new Error('This demo requires Stellar Testnet Protocol 30');
    }
    if (fund) {
      await fundTestAddress(payer);
    }
  }

  async function fundTestAddress(address: Address) {
    const result = await server.fundAddress(address.toString());
    onProgress({ label: 'Friendbot funding', status: result.status, hash: result.txHash, ledger: result.ledger });
  }

  async function build(operation: Invoke) {
    const source = await server.getAccount(payer.toString());
    return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: network })
      .addOperation(operation)
      .setTimeout(120)
      .build();
  }

  const simulate = (tx: Transaction, mode: AuthMode = 'enforce') =>
    server.simulateTransaction(tx, undefined, mode);

  async function submit(label: string, tx: Transaction, mode: AuthMode = 'enforce') {
    const simulation = requireSuccess(await simulate(tx, mode));
    const signed = rpc.assembleTransaction(tx, simulation).build();
    signed.sign(feePayer);
    const sent = await server.sendTransaction(signed);
    onProgress({ label, status: sent.status, hash: sent.hash });
    if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
      throw new Error(`${label}: submission ${sent.status} (${sent.hash})`);
    }
    const confirmed = await server.pollTransaction(sent.hash, { attempts: 30 });
    if (confirmed.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      if (confirmed.status === rpc.Api.GetTransactionStatus.FAILED) {
        onProgress({ label, status: confirmed.status, hash: sent.hash, ledger: confirmed.ledger });
      }
      throw new Error(`${label}: confirmation ${confirmed.status} (${sent.hash})`);
    }
    onProgress({ label, status: confirmed.status, hash: sent.hash, ledger: confirmed.ledger });
    return confirmed;
  }

  const invoke = async (label: string, operation: Invoke) => submit(label, await build(operation), 'record');

  async function deployment(wasm: Uint8Array) {
    const encoder = new TextEncoder();
    const proofMessage = new Uint8Array([
      ...encoder.encode('QUASITRA/REGISTER-PQ/v1'),
      ...hash(encoder.encode(network)),
      ...classical.rawPublicKey(),
    ]);
    const proof = ml_dsa65.sign(proofMessage, secretKey);
    const wasmHash = hash(wasm);
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(32));
    await invoke('Upload account WASM', Operation.uploadContractWasm({ wasm }));
    const create = (candidateProof: Uint8Array) => Operation.createCustomContract({
      address: payer,
      salt,
      wasmHash,
      constructorArgs: [
        ...[classical.rawPublicKey(), publicKey, candidateProof].map((bytes) => xdr.ScVal.scvBytes(bytes)),
        asset.address().toScVal(),
      ],
    });
    async function deploy() {
      const result = await invoke('Deploy account', create(proof));
      if (!result.returnValue) throw new Error('Deployment did not return an account address');
      return connect(Address.fromScVal(result.returnValue));
    }
    return { create, proof, deploy };
  }

  async function read(operation: Invoke): Promise<unknown> {
    const result = requireSuccess(await simulate(await build(operation))).result;
    if (!result) throw new Error('Missing contract simulation result');
    return scValToNative(result.retval);
  }

  function connect(address: Address) {
    const wallet = new Contract(address.toString());
    const move = (sender: Address, recipient: Address, amount: bigint) =>
      asset.call('transfer', sender.toScVal(), recipient.toScVal(), nativeToScVal(amount, { type: 'i128' }));
    return {
      address,
      fund: (amount: bigint) => invoke('Fund account', move(payer, address, amount)),
      transfer: (amount: bigint, recipient = payer) => move(address, recipient, amount),
      migrate: (target: Mode) => wallet.call('migrate', xdr.ScVal.scvU32(target)),
      call: (name: string) => wallet.call(name),
      async balance() {
        const balance = await read(asset.call('balance', address.toScVal()));
        if (typeof balance !== 'bigint') throw new Error('Invalid balance response');
        return balance;
      },
      async mode(): Promise<Mode> {
        const mode = await read(wallet.call('mode'));
        if (mode !== 0 && mode !== 1 && mode !== 2) throw new Error('Invalid mode response');
        return mode;
      },
    };
  }

  async function record(operation: Invoke): Promise<Recording> {
    const unsigned = await build(operation);
    const simulation = requireSuccess(await simulate(unsigned, 'record'));
    if (simulation.result?.auth.length !== 1) throw new Error('Expected one custody authorization entry');
    const [entry] = simulation.result.auth;
    const root = entry.rootInvocation;
    const invocation = unsigned.operations[0];
    if (
      invocation.type !== 'invokeHostFunction'
      || invocation.func.type !== 'hostFunctionTypeInvokeContract'
      || root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn'
      || root.function.contractFn.toXdr('base64') !== invocation.func.invokeContract.toXdr('base64')
      || root.subInvocations.length !== 0
    ) {
      throw new Error('RPC authorization does not match the requested invocation');
    }
    return { unsigned, entry, ledger: simulation.latestLedger };
  }

  const sign = (recording: Recording, signPayload: Signer, expiry = recording.ledger + 30, onDigest?: (digest: Uint8Array) => void) =>
    authorizeEntry(recording.entry, async (_preimage, payload) => {
      const signatureScVal = signPayload(payload);
      onDigest?.(payload);
      return { signatureScVal };
    }, expiry, network);

  function withAuth(tx: Transaction, auth: xdr.SorobanAuthorizationEntry) {
    const operation = tx.operations[0];
    if (operation.type !== 'invokeHostFunction') throw new Error('Expected a contract invocation');
    return build(Operation.invokeHostFunction({ func: operation.func, auth: [auth] }));
  }

  const authorize = async (recording: Recording, signer: Signer, expiry?: number, onDigest?: (digest: Uint8Array) => void) =>
    withAuth(recording.unsigned, await sign(recording, signer, expiry, onDigest));

  return {
    payer, asset, prepare, fundTestAddress, build, simulate, submit, deployment, record, sign, withAuth, authorize,
    ed, pq, hybrid, hybridSignature, feePayerSigner: edSignature(feePayer),
    destroy: () => secretKey.fill(0),
  };
}
