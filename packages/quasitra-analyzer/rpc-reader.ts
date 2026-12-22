import { rpc, type xdr } from '@stellar/stellar-sdk';

const rpcServer = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 15_000 });

export type ReadLedger = (key: xdr.LedgerKey) => Promise<rpc.Api.GetLedgerEntriesResponse>;

export const readTestnetLedger: ReadLedger = (key) => rpcServer.getLedgerEntries(key);
