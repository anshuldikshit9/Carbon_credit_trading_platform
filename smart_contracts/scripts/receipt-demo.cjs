const assert = require('node:assert/strict');
process.chdir(require('node:path').resolve(__dirname, '..'));
process.env.HARDHAT_CONFIG = require('node:path').resolve('demo.config.cjs');
process.env.HARDHAT_NETWORK = 'hardhat';
const { ethers } = require('hardhat');

async function run() {
  const [issuer, buyer] = await ethers.getSigners();
  const receipts = [];
  async function record(label, transaction) {
    const receipt = await (await transaction).wait();
    assert.equal(receipt.status, 1);
    receipts.push({ label, hash: receipt.hash, block: receipt.blockNumber,
      gas: Number(receipt.gasUsed), fee: ethers.formatEther(receipt.fee),
      payer: receipt.from === buyer.address ? 'Buyer' : 'Issuer' });
  }
  const credit = await ethers.deployContract('CarbonCreditToken');
  await record('Deploy credit contract', credit.deploymentTransaction());
  const token = await ethers.deployContract('CarbonXToken');
  await record('Deploy offset token', token.deploymentTransaction());
  const expiry = (await ethers.provider.getBlock('latest')).timestamp + 86400;
  const price = ethers.parseEther('0.001');
  await record('Register Deccan Solar', credit.createProject('Deccan Solar','Simulation',10,price,expiry,'Karnataka','Solar',''));
  await record('Issue 10 credits', credit.mintCredits(1,10));
  await record('List 3 credits', credit.listCredits(1,3,price));
  const before = await ethers.provider.getBalance(issuer.address);
  const purchase = credit.connect(buyer).buyCredits;
  await record('Buy 3 credits', purchase(1,{value:3n*price}));
  const paid = await ethers.provider.getBalance(issuer.address) - before;
  const remaining = await credit.balanceOf(issuer.address,1);
  const sold = await credit.balanceOf(buyer.address,1);
  assert.equal(paid, 3n*price);
  assert.equal(remaining, 7n);
  assert.equal(sold, 3n);
  await assert.rejects(purchase.staticCall(1,{value:3n*price}), /Listing not active/);
  const unit = ethers.parseEther('1');
  const supply = await token.totalSupply();
  await record('Mint 1 offset token',token.mint(buyer.address,unit));
  assert.equal(await token.balanceOf(buyer.address),unit);
  await record('Retire 1 offset token',token.connect(buyer).offsetCarbon(unit));
  assert.equal(await token.balanceOf(buyer.address),0n);
  assert.equal(await token.totalSupply(),supply);
  console.log(JSON.stringify({at:new Date().toISOString(), chainId:Number((await ethers.provider.getNetwork()).chainId),
    issuer:issuer.address, buyer:buyer.address, credit:await credit.getAddress(), token:await token.getAddress(),
    remaining:Number(remaining),sold:Number(sold),paid:ethers.formatEther(paid),receipts}));
}
run().catch(error => {console.error(error);process.exitCode=1});
