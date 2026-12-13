const { ethers } = require('hardhat');
const { expect } = require('chai');
const { deploy } = require('../scripts/local.cjs');
describe('CarbonX settlement', function () {
  it('settles a listed lot once and enforces issuer and payment checks', async function () {
    const { credit, issuer } = await deploy();
    const [, buyer] = await ethers.getSigners();
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 86400;
    await credit.createProject('Solar', 'Test', 10, 100, expiry, 'India', 'Energy', '');
    await expect(credit.connect(buyer).mintCredits(1, 1)).to.be.reverted;
    await credit.mintCredits(1, 10);
    await expect(credit.mintCredits(1, 1)).to.be.revertedWith('Project capacity exceeded');
    await expect(credit.batchMintCredits(1, [buyer.address], [1])).to.be.revertedWith('Project capacity exceeded');
    await credit.listCredits(1, 3, 100);
    await expect(credit.buyCredits(1, {value: 300})).to.be.reverted;
    await expect(credit.connect(buyer).buyCredits(1, {value: 299})).to.be.reverted;
    const before = await ethers.provider.getBalance(issuer.address);
    await (await credit.connect(buyer).buyCredits(1, { value: 300 })).wait();
    expect(await ethers.provider.getBalance(issuer.address)).to.equal(before + 300n);
    expect(await credit.balanceOf(buyer.address, 1)).to.equal(3n);
    expect(await credit.balanceOf(issuer.address, 1)).to.equal(7n);
    await expect(credit.connect(buyer).buyCredits(1, {value: 300})).to.be.reverted;
  });
  it('blocks other issuers, excess batch issuance and expired trades', async function () {
    const { credit, issuer } = await deploy();
    const [, other] = await ethers.getSigners();
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    await credit.createProject('Solar', 'Test', 5, 1, expiry, 'India', 'Energy', '');
    await credit.authorizeIssuer(other.address);
    await expect(credit.connect(other).batchMintCredits(1, [other.address], [1])).to.be.revertedWith('Not project issuer');
    await expect(credit.batchMintCredits(1, [issuer.address, other.address], [3,3])).to.be.revertedWith('Project capacity exceeded');
    expect(await credit.issuedTonnes(1)).to.equal(0n);
    await credit.mintCredits(1, 2);
    await credit.listCredits(1, 1, 100);
    await ethers.provider.send('evm_setNextBlockTimestamp', [expiry]);
    await expect(credit.connect(other).buyCredits(1, {value:100})).to.be.revertedWith('Project expired');
    await expect(credit.mintCredits(1, 1)).to.be.revertedWith('Project expired');
    await credit.cancelListing(1);
  });
  it('retires ERC20 offsets from the holder balance', async function () {
    const { token, issuer } = await deploy();
    const amount = ethers.parseEther('1');
    const before = await token.balanceOf(issuer.address);
    await token.mint(issuer.address, amount);
    await token.offsetCarbon(amount);
    expect(await token.balanceOf(issuer.address)).to.equal(before);
  });
});
