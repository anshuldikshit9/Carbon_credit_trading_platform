import { BrowserProvider, Eip1193Provider, isAddress } from 'ethers';

export const NETWORK_CONFIG = {
  chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID || 31337),
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || 'http://127.0.0.1:8545',
};
export const CONTRACTS = {
  CarbonCreditToken: { address: process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || '' },
  CarbonXToken: { address: process.env.NEXT_PUBLIC_ERC20_ADDRESS || '' },
};

export async function connectCredits(wallet: Eip1193Provider, interactive = false) {
  const { chainId, rpcUrl } = NETWORK_CONFIG;
  const address = CONTRACTS.CarbonCreditToken.address;
  if (!isAddress(address) || !Number.isSafeInteger(chainId) || chainId <= 0) throw new Error('Invalid CarbonX network configuration.');
  const hex = '0x' + chainId.toString(16);
  if (interactive && Number(await wallet.request({ method: 'eth_chainId' })) !== chainId) {
    try {
      await wallet.request({method:'wallet_switchEthereumChain', params:[{chainId:hex}]});
    } catch (error: any) {
      if (error.code !== 4902 || chainId !== 31337) throw error;
      await wallet.request({method:'wallet_addEthereumChain', params:[{
        chainId:hex, chainName:'CarbonX Hardhat', rpcUrls:[rpcUrl],
        nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},
      }]});
    }
  }
  const provider = new BrowserProvider(wallet);
  if (Number((await provider.getNetwork()).chainId) !== chainId) throw new Error('Switch wallet to chain ' + chainId);
  if (await provider.getCode(address) === '0x') throw new Error('CarbonCreditToken is missing on chain ' + chainId);
  return provider;
}
