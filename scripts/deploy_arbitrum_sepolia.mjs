import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, formatEther, http, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CODE_ROOT = path.resolve(__dirname, "..");
const ARTIFACTS_DIR = path.join(CODE_ROOT, "artifacts");

// Verified Arbitrum Sepolia & Canonical Paxos USDG constants
const ARBITRUM_SEPOLIA_CHAIN = defineChain({
  id: 421614,
  name: "Arbitrum Sepolia",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc"],
    },
  },
  blockExplorers: {
    default: { name: "Arbiscan Sepolia", url: "https://sepolia.arbiscan.io" },
  },
  testnet: true,
});

const CANONICAL_ARBITRUM_SEPOLIA_USDG = "0xFFC95faa3d63Cde504a05B567C600B78C0b41892";
const EXPLORER = "https://sepolia.arbiscan.io";

function loadArtifact(name) {
  return JSON.parse(fs.readFileSync(path.join(ARTIFACTS_DIR, `${name}.json`), "utf8"));
}

async function deployContract(publicClient, walletClient, name, args = []) {
  const art = loadArtifact(name);
  const hash = await walletClient.deployContract({
    abi: art.abi,
    bytecode: art.bytecode,
    args,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    throw new Error(`Deployment of ${name} failed (tx: ${hash})`);
  }
  console.log(`  [DEPLOYED] ${name.padEnd(24)} ${receipt.contractAddress} | tx: ${EXPLORER}/tx/${hash}`);
  return { address: receipt.contractAddress, txHash: hash, abi: art.abi };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const rpcUrl = process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc";
  const publicClient = createPublicClient({
    chain: ARBITRUM_SEPOLIA_CHAIN,
    transport: http(rpcUrl),
  });

  console.log("=== MandateRail USDG — Arbitrum Sepolia (421614) Deployment ===");
  console.log(`RPC: ${rpcUrl}`);
  console.log(`Canonical Paxos USDG (Arbitrum Sepolia): ${CANONICAL_ARBITRUM_SEPOLIA_USDG}`);

  const [chainId, blockNumber, gasPrice, usdgCode] = await Promise.all([
    publicClient.getChainId(),
    publicClient.getBlockNumber(),
    publicClient.getGasPrice(),
    publicClient.getCode({ address: CANONICAL_ARBITRUM_SEPOLIA_USDG }),
  ]);

  if (chainId !== 421614) {
    throw new Error(`Unexpected chainId ${chainId} (expected 421614 Arbitrum Sepolia)`);
  }
  console.log(
    `Preflight OK: chainId=${chainId} | block=${blockNumber} | gasPrice=${gasPrice} wei | canonical USDG deployed=${Boolean(usdgCode && usdgCode !== "0x")}`,
  );

  const rawKey = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  if (dryRun || !rawKey) {
    console.log(
      dryRun
        ? "[DRY-RUN] Preflight verified cleanly. Supply DEPLOYER_PRIVATE_KEY without --dry-run to broadcast."
        : "[PREFLIGHT ONLY] DEPLOYER_PRIVATE_KEY not set. Export an ephemeral testnet key in .env and re-run to broadcast.",
    );
    return;
  }

  const privateKey = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
  const account = privateKeyToAccount(privateKey);
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`Deployer: ${account.address} | Balance: ${formatEther(balance)} ETH`);
  if (balance === 0n) {
    throw new Error("Deployer has 0 Arbitrum Sepolia ETH. Fund via Arbitrum Sepolia faucet before deploying.");
  }

  const walletClient = createWalletClient({
    account,
    chain: ARBITRUM_SEPOLIA_CHAIN,
    transport: http(rpcUrl),
  });

  const useDemoTokens = process.env.DEPLOY_TESTNET_DEMO_TOKENS === "1";
  let usdgAddress = process.env.ARBITRUM_SEPOLIA_USDG || CANONICAL_ARBITRUM_SEPOLIA_USDG;
  const deployments = { network: "arbitrum-sepolia", chainId: 421614, deployer: account.address, contracts: {} };

  if (useDemoTokens) {
    const usdg = await deployContract(publicClient, walletClient, "UsdgToken", [account.address]);
    usdgAddress = usdg.address;
    deployments.contracts.UsdgToken = usdg.address;
  } else {
    deployments.contracts.UsdgToken = usdgAddress;
  }

  const oracle = await deployContract(publicClient, walletClient, "OraclePriceFeed", [account.address]);
  deployments.contracts.OraclePriceFeed = oracle.address;

  const solidityKernel = await deployContract(publicClient, walletClient, "SolidityRiskEngine");
  deployments.contracts.SolidityRiskEngine = solidityKernel.address;

  const stylusOverride = process.env.STYLUS_RISK_KERNEL_ADDRESS?.trim();
  const activeKernel = stylusOverride && isAddress(stylusOverride) ? stylusOverride : solidityKernel.address;
  deployments.contracts.ActiveRiskKernel = activeKernel;

  const venue = await deployContract(publicClient, walletClient, "RwaSettlementVenue", [
    usdgAddress,
    oracle.address,
    account.address,
  ]);
  deployments.contracts.RwaSettlementVenue = venue.address;

  const vault = await deployContract(publicClient, walletClient, "MandateRailVault", [
    account.address,
    usdgAddress,
    oracle.address,
    activeKernel,
    500, // 5.00% global HWM drawdown latch
  ]);
  deployments.contracts.MandateRailVault = vault.address;

  const router = await deployContract(publicClient, walletClient, "CrossChainPolicyRouter", [
    account.address,
    usdgAddress,
    vault.address,
  ]);
  deployments.contracts.CrossChainPolicyRouter = router.address;

  const linkHash = await walletClient.writeContract({
    address: vault.address,
    abi: vault.abi,
    functionName: "setPolicyRouter",
    args: [router.address],
  });
  await publicClient.waitForTransactionReceipt({ hash: linkHash });
  console.log(`  [WIRED]    Vault.setPolicyRouter -> ${router.address} | tx: ${EXPLORER}/tx/${linkHash}`);

  deployments.deployedAt = new Date().toISOString();
  const outPath = path.join(ARTIFACTS_DIR, "deployment_arbitrum_sepolia.json");
  fs.writeFileSync(outPath, JSON.stringify(deployments, null, 2));
  console.log(`Saved deployment manifest: ${outPath}`);
}

main().catch((err) => {
  console.error("[ERROR]", err.message || err);
  process.exit(1);
});
