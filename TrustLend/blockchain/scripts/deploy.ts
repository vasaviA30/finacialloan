import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying TrustLendLedger with:", deployer.address);
  const Factory = await ethers.getContractFactory("TrustLendLedger");
  const ledger = await Factory.deploy();
  await ledger.waitForDeployment();
  console.log("TrustLendLedger deployed to:", await ledger.getAddress());
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
