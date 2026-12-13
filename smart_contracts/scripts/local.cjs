const { ethers, network } = require('hardhat');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function deploy() {
  const chain = await ethers.provider.getNetwork();
  assert.equal(chain.chainId, 31337n, 'Local development only');
  assert.ok(['localhost', 'hardhat'].includes(network.name));
  const [issuer] = await ethers.getSigners();
  const credit = await ethers.deployContract('CarbonCreditToken');
  await credit.waitForDeployment();
  const token = await ethers.deployContract('CarbonXToken');
  await token.waitForDeployment();
  return { issuer, credit, token };
}

async function setup() {
  assert.ok(['localhost', 'hardhat'].includes(network.name));
  const env = require('node:util').parseEnv(fs.readFileSync('../.env.local','utf8'));
  assert.equal(env.NEXT_PUBLIC_CHAIN_ID, '31337');
  const creditAddr = ethers.getAddress(env.NEXT_PUBLIC_CONTRACT_ADDRESS);
  const tokenAddr = ethers.getAddress(env.NEXT_PUBLIC_ERC20_ADDRESS);
  const [owner] = await ethers.getSigners();
  const nonce = await ethers.provider.getTransactionCount(owner.address);
  if (nonce === 0) {
    assert.equal(ethers.getCreateAddress({ from: owner.address, nonce: 0 }), creditAddr);
    assert.equal(ethers.getCreateAddress({ from: owner.address, nonce: 1 }), tokenAddr);
    await deploy();
  }
  const credit = await ethers.getContractAt('CarbonCreditToken', creditAddr);
  const token = await ethers.getContractAt('CarbonXToken', tokenAddr);
  for (const contract of [credit, token]) {
    assert.notEqual(await ethers.provider.getCode(contract.target), '0x');
    assert.equal(await contract.owner(), owner.address);
    console.log(contract.target, 'verified');
  }
  if (await credit.getCurrentTokenId() === 0n) {
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 31536000;
    const price = ethers.parseEther('0.001');
    await (await credit.createProject('Demo solar farm', 'Local simulation', 100, price, expiry, 'Karnataka', 'Renewable Energy', '')).wait();
    await (await credit.mintCredits(1, 20)).wait();
    await (await credit.listCredits(1, 5, price)).wait();
  }
  console.log('Listings:', String(await credit.getCurrentListingId()), 'ERC20:', await token.symbol());
}
module.exports = { deploy };
if (require.main === module) setup().catch(e => { console.error(e.message); process.exitCode = 1; });
