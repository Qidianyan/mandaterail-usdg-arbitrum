import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, formatEther, http, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CODE_ROOT = path.resolve(__dirname, "..");
const ARTIFACTS_DIR = path.join(CODE_ROOT, "artifacts");

// Verified Robinhood Chain Testnet (Arbitrum Orbit L2, chainId 46630) configuration
// Note: addresses below are canonical Robinhood Chain Mainnet (4663) references;
// this script explicitly checks eth_getCode on 46630 and auto-deploys UsdgToken.sol
// whenever no canonical USDG bytecode is present on testnet.
const ROBINHOOD_TESTNET_CHAIN = defineChain({
  id: 46630,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.ROBINHOOD_TESTNET_RPC_URL || "https://rpc.testnet.chain.robinhood.com"],
    },
  },
  blockExplorers: {
    default: { name: "Robinhood Chain Testnet Explorer", url: "https://explorer.testnet.chain.robinhood.com" },
  },
  testnet: true,
});

const CANONICAL_RH_USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const CANONICAL_RH_TSLA = "0x322F0929c4625eD5bAd873c95208D54E1c003b2d";
const CANONICAL_RH_WETH = "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73";
const EXPLORER = "https://explorer.testnet.chain.robinhood.com";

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
  const rpcUrl = process.env.ROBINHOOD_TESTNET_RPC_URL || "https://rpc.testnet.chain.robinhood.com";
  const publicClient = createPublicClient({
    chain: ROBINHOOD_TESTNET_CHAIN,
    transport: http(rpcUrl),
  });

  const usdgTarget = process.env.ROBINHOOD_TESTNET_USDG || CANONICAL_RH_USDG;
  console.log("=== MandateRail USDG — Robinhood Chain Testnet (46630) Deployment ===");
  console.log(`RPC: ${rpcUrl}`);
  console.log(`USDG Reference (Mainnet 4663 mirror): ${usdgTarget}`);
  console.log(`TSLA Reference (Mainnet 4663 mirror): ${CANONICAL_RH_TSLA}`);
  console.log(`WETH Reference (Mainnet 4663 mirror): ${CANONICAL_RH_WETH}`);

  const [chainId, blockNumber, gasPrice, usdgCode, tslaCode, wethCode] = await Promise.all([
    publicClient.getChainId(),
    publicClient.getBlockNumber(),
    publicClient.getGasPrice(),
    publicClient.getCode({ address: usdgTarget }),
    publicClient.getCode({ address: CANONICAL_RH_TSLA }),
    publicClient.getCode({ address: CANONICAL_RH_WETH }),
  ]);

  if (chainId !== 46630) {
    throw new Error(`Unexpected chainId ${chainId} (expected 46630 Robinhood Chain Testnet)`);
  }
  const usdgDeployed = Boolean(usdgCode && usdgCode !== "0x");
  const tslaDeployed = Boolean(tslaCode && tslaCode !== "0x");
  const wethDeployed = Boolean(wethCode && wethCode !== "0x");
  console.log(
    `Preflight OK: chainId=${chainId} | block=${blockNumber} | gasPrice=${gasPrice} wei | usdgDeployed=${usdgDeployed} | tslaDeployed=${tslaDeployed} | wethDeployed=${wethDeployed}`,
  );
  if (!usdgDeployed) {
    console.log(
      `  [INFO] No USDG bytecode at ${usdgTarget} on testnet 46630 (eth_getCode=0x); broadcast mode will auto-deploy self-contained UsdgToken.sol unless a deployed ROBINHOOD_TESTNET_USDG is supplied.`,
    );
  }

  const rawKey = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  if (dryRun || !rawKey) {
    console.log(
      dryRun
        ? "[DRY-RUN] Robinhood Chain Testnet RPC verified cleanly. Fund deployer at https://faucet.testnet.chain.robinhood.com and run with DEPLOYER_PRIVATE_KEY to broadcast."
        : "[PREFLIGHT ONLY] DEPLOYER_PRIVATE_KEY not set. Export an ephemeral testnet key in .env and re-run to broadcast.",
    );
    return;
  }

  const privateKey = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
  const account = privateKeyToAccount(privateKey);
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`Deployer: ${account.address} | Balance: ${formatEther(balance)} ETH`);
  if (balance === 0n) {
    throw new Error("Deployer has 0 ETH on Robinhood Chain Testnet. Claim at https://faucet.testnet.chain.robinhood.com");
  }

  const walletClient = createWalletClient({
    account,
    chain: ROBINHOOD_TESTNET_CHAIN,
    transport: http(rpcUrl),
  });

  const useDemoTokens = process.env.DEPLOY_TESTNET_DEMO_TOKENS === "1" || !usdgDeployed;
  let usdgAddress = usdgTarget;
  const deployments = {
    network: "robinhood-chain-testnet",
    chainId: 46630,
    deployer: account.address,
    mainnetReferenceAssets: {
      USDG: CANONICAL_RH_USDG,
      TSLA: CANONICAL_RH_TSLA,
      WETH: CANONICAL_RH_WETH,
    },
    preflightBytecodePresent: {
      USDG: usdgDeployed,
      TSLA: tslaDeployed,
      WETH: wethDeployed,
    },
    contracts: {},
  };

  if (useDemoTokens) {
    if (!usdgDeployed && process.env.DEPLOY_TESTNET_DEMO_TOKENS !== "1") {
      console.log(`  [AUTO-FALLBACK] No bytecode at ${usdgTarget} on chain 46630; deploying self-contained UsdgToken.sol.`);
    }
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
    500,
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

  // If Arbitrum Sepolia router address provided, wire cross-chain peer automatically
  const arbPeer = process.env.ARBITRUM_SEPOLIA_ROUTER_ADDRESS?.trim();
  if (arbPeer && isAddress(arbPeer)) {
    const peerHash = await walletClient.writeContract({
      address: router.address,
      abi: router.abi,
      functionName: "configurePeerChain",
      args: [421614n, arbPeer, 100_000_000_000n, true],
    });
    await publicClient.waitForTransactionReceipt({ hash: peerHash });
    console.log(`  [PAIRED]   Peer Arbitrum Sepolia (421614) -> ${arbPeer} | tx: ${EXPLORER}/tx/${peerHash}`);
  }

  deployments.deployedAt = new Date().toISOString();
  const outPath = path.join(ARTIFACTS_DIR, "deployment_robinhood_testnet.json");
  fs.writeFileSync(outPath, JSON.stringify(deployments, null, 2));
  console.log(`Saved deployment manifest: ${outPath}`);
}

main().catch((err) => {
  console.error("[ERROR]", err.message || err);
  process.exit(1);
});
