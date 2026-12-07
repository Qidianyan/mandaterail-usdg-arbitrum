import {
  type Address,
  type Hex,
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  keccak256,
  stringToHex,
} from "viem";
import { ABIS, BENCHMARK_SNAPSHOT } from "./generatedAbis";

export { ABIS, BENCHMARK_SNAPSHOT };

export const ZERO_BYTES32: Hex =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

function resolveNodeOrigin(): string {
  const configured = (import.meta.env.VITE_LOCAL_RPC_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return "";
}

export const NODE_API_BASE = resolveNodeOrigin();
export const LOCAL_RPC_URL = NODE_API_BASE ? `${NODE_API_BASE}/rpc` : "/rpc";
export const BOOTSTRAP_URL = NODE_API_BASE
  ? `${NODE_API_BASE}/mandaterail/bootstrap`
  : "/mandaterail/bootstrap";

export type NetworkKey = "local-stylus-evm" | "robinhood-testnet" | "arbitrum-sepolia";

export const NETWORKS: Record<
  NetworkKey,
  {
    label: string;
    chainId: number;
    rpcUrl: string;
    explorerUrl: string;
    canonicalUsdg: Address;
    interactive: boolean;
  }
> = {
  "local-stylus-evm": {
    label: "Stylus-EVM Clearing Node (46630)",
    chainId: 46630,
    rpcUrl: LOCAL_RPC_URL,
    explorerUrl: "https://explorer.testnet.chain.robinhood.com",
    canonicalUsdg: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
    interactive: true,
  },
  "robinhood-testnet": {
    label: "Robinhood Chain Testnet (46630)",
    chainId: 46630,
    rpcUrl: "https://rpc.testnet.chain.robinhood.com",
    explorerUrl: "https://explorer.testnet.chain.robinhood.com",
    canonicalUsdg: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
    interactive: false,
  },
  "arbitrum-sepolia": {
    label: "Arbitrum Sepolia (421614)",
    chainId: 421614,
    rpcUrl: "https://sepolia-rollup.arbitrum.io/rpc",
    explorerUrl: "https://sepolia.arbiscan.io",
    canonicalUsdg: "0xFFC95faa3d63Cde504a05B567C600B78C0b41892",
    interactive: false,
  },
};

export interface EquityInfo {
  symbol: string;
  name: string;
  address: Address;
  initialMarkE8: string;
  initialTwapE8: string;
}

export interface BootstrapData {
  chainId: number;
  networkName: string;
  stylusKernelAddress: Address;
  stylusCallCount: number;
  blockNumber: string;
  timestamp: string;
  seedTxHash: Hex;
  accounts: {
    owner: Address;
    agent: Address;
    attacker: Address;
    lp: Address;
  };
  contracts: {
    usdg: Address;
    oracle: Address;
    solidityKernel: Address;
    stylusKernel: Address;
    venue: Address;
    vault: Address;
    router: Address;
    arbitrumPeerRouter: Address;
  };
  equities: EquityInfo[];
  assetClassTags: {
    rwaEquity: Hex;
    usdgSettlement: Hex;
  };
  mandate: {
    mandateId: Hex;
    agent: Address;
    maxSingleTradeUsdg: string;
    maxEpochSpendUsdg: string;
    epochDurationSeconds: string;
    validAfter: string;
    deadline: string;
    maxVarBps: number;
    maxDrawdownBps: number;
    maxSlippageBps: number;
    maxAssetWeightBps: number;
    policyMerkleRoot: Hex;
    requireEnclaveCosign: boolean;
  };
  ownerSignature: Hex;
  merkleProofs: Record<string, Hex[]>;
  crossChainRevocationPacket: {
    srcChainId: number;
    srcRouter: Address;
    mandateId: Hex;
    packetNonce: Hex;
    deadline: string;
    ownerSignature: Hex;
  };
  stylusBinary: {
    rawBytes: number;
    brotliBytes: number;
    gzipBytes: number;
    arbWasmLimitBytes: number;
  };
}

export interface AssetHolding {
  symbol: string;
  name: string;
  address: Address;
  balanceFormatted: number;
  markPriceUsd: number;
  twapPriceUsd: number;
  valueUsdg: number;
  weightBps: number;
}

export interface LiveVaultSnapshot {
  kernelVersion: string;
  blockNumber: bigint;
  timestamp: bigint;
  totalNavUsdg: number;
  peakNavUsdg: number;
  usdgBalance: number;
  epochSpendUsdg: number;
  maxEpochSpendUsdg: number;
  maxSingleTradeUsdg: number;
  totalVolumeUsdg: number;
  totalExecutions: number;
  paused: boolean;
  circuitBreakerTripped: boolean;
  mandateRevoked: boolean;
  currentVarBps: number;
  currentDrawdownBps: number;
  maxVarBps: number;
  maxDrawdownBps: number;
  maxSlippageBps: number;
  maxAssetWeightBps: number;
  holdings: AssetHolding[];
  stylusCallCount: number;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  verdict: "SETTLED" | "INTERCEPTED" | "SYNC";
  proofCode: string;
  detail: string;
  gasUsed?: string;
  txHash?: string;
}

export const REASON_LABELS: Record<number, string> = {
  0: "APPROVED (REASON_OK)",
  1: "INVALID_WEIGHTS (sum != 10,000 bps)",
  2: "CONCENTRATION_EXCEEDED (> max single equity weight)",
  3: "DRAWDOWN_BREACHED (HWM circuit breaker)",
  4: "ORACLE_TWAP_DEVIATION (flash-loan manipulation)",
  5: "SLIPPAGE_EXCEEDED (execution vs mark spread)",
  6: "ZERO_ORACLE_PRICE",
  7: "INVALID_COVARIANCE (non-PSD matrix)",
  8: "VAR_EXCEEDED (99% 1-day VaR > cap)",
  9: "INVALID_DIMENSIONS",
  10: "NUMERIC_OVERFLOW",
  11: "UNTRACKED_ASSET",
  12: "POLICY_MERKLE_REJECTED",
};

export function createClients(networkKey: NetworkKey) {
  const cfg = NETWORKS[networkKey];
  const chain = defineChain({
    id: cfg.chainId,
    name: cfg.label,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [cfg.rpcUrl] } },
  });
  const publicClient = createPublicClient({
    chain,
    transport: http(cfg.rpcUrl, { timeout: 8_000 }),
  });
  return { chain, publicClient, cfg };
}

export function createAccountWallet(networkKey: NetworkKey, account: Address) {
  const { chain, cfg } = createClients(networkKey);
  return createWalletClient({
    account,
    chain,
    transport: http(cfg.rpcUrl, { timeout: 10_000 }),
  });
}

export function buildMandateStruct(boot: BootstrapData) {
  return {
    mandateId: boot.mandate.mandateId,
    agent: boot.mandate.agent,
    maxSingleTradeUsdg: BigInt(boot.mandate.maxSingleTradeUsdg),
    maxEpochSpendUsdg: BigInt(boot.mandate.maxEpochSpendUsdg),
    epochDurationSeconds: BigInt(boot.mandate.epochDurationSeconds),
    validAfter: BigInt(boot.mandate.validAfter),
    deadline: BigInt(boot.mandate.deadline),
    maxVarBps: boot.mandate.maxVarBps,
    maxDrawdownBps: boot.mandate.maxDrawdownBps,
    maxSlippageBps: boot.mandate.maxSlippageBps,
    maxAssetWeightBps: boot.mandate.maxAssetWeightBps,
    policyMerkleRoot: boot.mandate.policyMerkleRoot,
    requireEnclaveCosign: boot.mandate.requireEnclaveCosign,
  };
}

export function freshIntentNonce(tag: string): Hex {
  return keccak256(stringToHex(`${tag}_${Date.now()}_${Math.random().toString(36).slice(2)}`));
}

export function formatUsd(v: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);
}

export function extractRevertReason(err: unknown): { code: string; detail: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/execution reverted:\s*([A-Za-z0-9_]+)/i);
  if (match) {
    return { code: match[1], detail: msg.slice(0, 180) };
  }
  const known = [
    "PolicyMerkleProofRejected",
    "RiskKernelRejected",
    "EpochSpendCapExceeded",
    "SingleTradeCapExceeded",
    "MandateRevoked",
    "VaultPaused",
    "CircuitBreakerTripped",
    "StaleOracleFeed",
    "PacketAlreadyConsumed",
  ];
  for (const k of known) {
    if (msg.includes(k)) {
      return { code: k, detail: msg.slice(0, 180) };
    }
  }
  return { code: "EVM_REVERT", detail: msg.slice(0, 180) };
}
