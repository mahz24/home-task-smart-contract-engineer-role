import { ethers } from "hardhat";

async function main() {
  console.log("Deploying contracts...");

  const ReputationSystem = await ethers.getContractFactory("ReputationSystem");
  const reputationSystem = await ReputationSystem.deploy();
  await reputationSystem.waitForDeployment();
  const repAddress = await reputationSystem.getAddress();
  console.log("ReputationSystem:", repAddress);

  const WorldCupBetting = await ethers.getContractFactory("WorldCupBetting");
  const worldCupBetting = await WorldCupBetting.deploy(repAddress);
  await worldCupBetting.waitForDeployment();
  const marketAddress = await worldCupBetting.getAddress();
  console.log("WorldCupBetting:", marketAddress);

  const tx = await reputationSystem.setPredictionMarket(marketAddress);
  await tx.wait();
  console.log("Connected contracts");

  const MockERC20 = await ethers.getContractFactory("MockERC20");
  const usdc = await MockERC20.deploy("Mock USDC", "USDC");
  await usdc.waitForDeployment();
  const usdcAddress = await usdc.getAddress();
  console.log("Mock USDC:", usdcAddress);

  console.log("\n=== SAVE THESE ADDRESSES ===");
  console.log("WORLD_CUP_BETTING_ADDRESS=", marketAddress);
  console.log("REPUTATION_SYSTEM_ADDRESS=", repAddress);
  console.log("MOCK_USDC_ADDRESS=", usdcAddress);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
