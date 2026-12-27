export function transactionUrl(transactionHash: string) {
  return `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(transactionHash)}`;
}

export function accountUrl(address: string) {
  const entity = address.startsWith('C') ? 'contract' : 'account';
  return `https://stellar.expert/explorer/testnet/${entity}/${encodeURIComponent(address)}`;
}
