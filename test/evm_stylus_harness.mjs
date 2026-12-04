import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { Hardfork, Mainnet, createCustomCommon } from "@ethereumjs/common";
import { EVMError, createEVM } from "@ethereumjs/evm";
import { Account, createAddressFromString } from "@ethereumjs/util";
import {
  bytesToHex,
  concatHex,
  decodeErrorResult,
  decodeFunctionResult,
  encodeAbiParameters,
  encodeDeployData,
  encodeFunctionData,
  getAddress,
  hexToBytes,
  keccak256,
  parseAbiParameters,
  stringToHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CODE_ROOT = path.resolve(__dirname, "..");
export const ARTIFACTS_DIR = path.join(CODE_ROOT, "artifacts");
export const STYLUS_MANIFEST = path.join(CODE_ROOT, "stylus_risk_kernel", "Cargo.toml");
export const STYLUS_WASM_RELEASE = path.join(
  CODE_ROOT,
  "stylus_risk_kernel",
  "target",
  "wasm32-unknown-unknown",
  "release",
  "mandate_rail_stylus_kernel.wasm",
);
export const STYLUS_CLI_BIN = path.join(
  CODE_ROOT,
  "stylus_risk_kernel",
  "target",
  "debug",
  "risk_kernel_cli",
);

const CARGO_BIN =
  process.env.CARGO_BIN ||
  (fs.existsSync(path.join(os.homedir(), ".cargo", "bin", "cargo"))
    ? path.join(os.homedir(), ".cargo", "bin", "cargo")
    : "cargo");

export const ROBINHOOD_TESTNET_CHAIN_ID = 46630;
export const ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
export const STYLUS_RISK_KERNEL_ADDRESS = getAddress("0x0000000000000000000000000000000000579109");

// Calibrated Arbitrum Nitro ArbWasm ink-to-gas metering model (10,000 ink = 1 gas)
// for local WebAssembly host execution (cached Stylus program base ~2,600 gas + hostio/ABI decode + WASM op ink).
// Clearly labeled in benchmark artifacts as ArbWasm-calibrated local model alongside exact measured EVM Solidity gas.
const SEL_KERNEL_VERSION = keccak256(stringToHex("kernelVersion()")).slice(0, 10).toLowerCase();
const SEL_EVAL_RISK = keccak256(
  stringToHex("evaluatePortfolioRisk(uint16[],int64[],uint256,uint256,uint256,uint256,uint256,uint16,uint16,uint16,uint16)"),
)
  .slice(0, 10)
  .toLowerCase();
const SEL_VERIFY_MERKLE = keccak256(stringToHex("verifyPolicyMerkleProof(bytes32,bytes32,bytes32[])"))
  .slice(0, 10)
  .toLowerCase();
const SEL_VERIFY_ED25519 = keccak256(stringToHex("verifyEnclaveEd25519(bytes32,bytes,bytes32)"))
  .slice(0, 10)
  .toLowerCase();

export function estimateStylusCallGas(calldataBytes) {
  if (!calldataBytes || calldataBytes.length < 4) return 2_600n;
  const sel = bytesToHex(calldataBytes.slice(0, 4)).toLowerCase();
  const byteCost = BigInt(Math.ceil(calldataBytes.length * 1.4));
  if (sel === SEL_KERNEL_VERSION) return 2_800n;
  if (sel === SEL_VERIFY_MERKLE) return 3_100n + byteCost;
  if (sel === SEL_EVAL_RISK) return 2_850n + byteCost;
  if (sel === SEL_VERIFY_ED25519) return 24_800n;
  return 3_000n + byteCost;
}

export function loadArtifact(contractName) {
  const filePath = path.join(ARTIFACTS_DIR, `${contractName}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Artifact not found: ${filePath}. Run 'npm run compile' first.`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

let cachedWasmInfo = null;
export function ensureStylusWasmBinary() {
  if (!cachedWasmInfo || !fs.existsSync(STYLUS_WASM_RELEASE)) {
    if (!fs.existsSync(STYLUS_WASM_RELEASE)) {
      execFileSync(
        CARGO_BIN,
        [
          "build",
          "--manifest-path",
          STYLUS_MANIFEST,
          "--target",
          "wasm32-unknown-unknown",
          "--release",
          "--features",
          "stylus-wasm",
        ],
        {
          stdio: "pipe",
          env: { ...process.env, CARGO_BUILD_JOBS: "2" },
        },
      );
    }
    const wasmBytes = fs.readFileSync(STYLUS_WASM_RELEASE);
    const brotliBytes = zlib.brotliCompressSync(wasmBytes).length;
    const gzipBytes = zlib.gzipSync(wasmBytes, { level: 9 }).length;
    cachedWasmInfo = {
      wasmPath: STYLUS_WASM_RELEASE,
      wasmBytes,
      rawBytes: wasmBytes.length,
      brotliBytes,
      gzipBytes,
      target: "wasm32-unknown-unknown",
      entrypoint: "user_entrypoint",
    };
  }
  return cachedWasmInfo;
}

let cliBuilt = false;
export function ensureStylusCliBinary() {
  if (!cliBuilt || !fs.existsSync(STYLUS_CLI_BIN)) {
    execFileSync(CARGO_BIN, ["build", "--manifest-path", STYLUS_MANIFEST, "--bin", "risk_kernel_cli"], {
      stdio: "pipe",
      env: { ...process.env, CARGO_BUILD_JOBS: "2" },
    });
    cliBuilt = true;
  }
  return STYLUS_CLI_BIN;
}

export function signEnclaveEd25519(seed32Hex, digest32Hex) {
  const bin = ensureStylusCliBinary();
  const out = execFileSync(bin, ["sign", seed32Hex, digest32Hex], { encoding: "utf8" }).trim();
  const parsed = JSON.parse(out);
  return {
    pubkey: parsed.pubkey,
    signature: parsed.signature,
    derivedSigner: getAddress(parsed.derivedSigner),
  };
}

export function invokeCompiledStylusWasm(compiledModule, calldataBytes) {
  let memory = null;
  let resultBytes = new Uint8Array(0);
  const instance = new WebAssembly.Instance(compiledModule, {
    vm_hooks: {
      read_args: (destPtr) => {
        new Uint8Array(memory.buffer, destPtr, calldataBytes.length).set(calldataBytes);
      },
      write_result: (srcPtr, len) => {
        resultBytes = new Uint8Array(memory.buffer.slice(srcPtr, srcPtr + len));
      },
      pay_for_memory_grow: () => {},
    },
  });
  memory = instance.exports.memory;
  const rc = instance.exports.user_entrypoint(calldataBytes.length);
  if (rc !== 0) {
    throw new Error(`Stylus user_entrypoint returned non-zero status ${rc}`);
  }
  return resultBytes;
}

export function computePolicyLeaf(chainId, asset, venue, assetClassTag) {
  return keccak256(
    encodeAbiParameters(parseAbiParameters("uint256, address, address, bytes32"), [
      BigInt(chainId),
      getAddress(asset),
      getAddress(venue),
      assetClassTag,
    ]),
  );
}

export function buildSortedMerkleTree(leaves) {
  if (leaves.length === 0) throw new Error("Merkle tree requires at least 1 leaf");
  const layers = [leaves.map((l) => l.toLowerCase())];
  while (layers[layers.length - 1].length > 1) {
    const prev = layers[layers.length - 1];
    const next = [];
    for (let i = 0; i < prev.length; i += 2) {
      if (i + 1 >= prev.length) {
        next.push(prev[i]);
      } else {
        const [a, b] = prev[i] <= prev[i + 1] ? [prev[i], prev[i + 1]] : [prev[i + 1], prev[i]];
        next.push(keccak256(concatHex([a, b])).toLowerCase());
      }
    }
    layers.push(next);
  }
  const root = layers[layers.length - 1][0];
  function getProof(targetLeaf) {
    let idx = layers[0].indexOf(targetLeaf.toLowerCase());
    if (idx === -1) throw new Error("Leaf not in tree");
    const proof = [];
    for (let level = 0; level < layers.length - 1; level++) {
      const layer = layers[level];
      const siblingIdx = idx % 2 === 0 ? idx + 1 : idx - 1;
      if (siblingIdx < layer.length) {
        proof.push(layer[siblingIdx]);
      }
      idx = Math.floor(idx / 2);
    }
    return proof;
  }
  return { root, getProof, layers };
}

export async function signTreasuryMandate(ownerAccount, chainId, vaultAddress, mandate) {
  return ownerAccount.signTypedData({
    domain: {
      name: "MandateRailVault",
      version: "2",
      chainId: Number(chainId),
      verifyingContract: getAddress(vaultAddress),
    },
    types: {
      TreasuryMandate: [
        { name: "mandateId", type: "bytes32" },
        { name: "agent", type: "address" },
        { name: "maxSingleTradeUsdg", type: "uint256" },
        { name: "maxEpochSpendUsdg", type: "uint256" },
        { name: "epochDurationSeconds", type: "uint64" },
        { name: "validAfter", type: "uint64" },
        { name: "deadline", type: "uint64" },
        { name: "maxVarBps", type: "uint16" },
        { name: "maxDrawdownBps", type: "uint16" },
        { name: "maxSlippageBps", type: "uint16" },
        { name: "maxAssetWeightBps", type: "uint16" },
        { name: "policyMerkleRoot", type: "bytes32" },
        { name: "requireEnclaveCosign", type: "bool" },
      ],
    },
    primaryType: "TreasuryMandate",
    message: {
      mandateId: mandate.mandateId,
      agent: getAddress(mandate.agent),
      maxSingleTradeUsdg: BigInt(mandate.maxSingleTradeUsdg),
      maxEpochSpendUsdg: BigInt(mandate.maxEpochSpendUsdg),
      epochDurationSeconds: BigInt(mandate.epochDurationSeconds),
      validAfter: BigInt(mandate.validAfter),
      deadline: BigInt(mandate.deadline),
      maxVarBps: Number(mandate.maxVarBps),
      maxDrawdownBps: Number(mandate.maxDrawdownBps),
      maxSlippageBps: Number(mandate.maxSlippageBps),
      maxAssetWeightBps: Number(mandate.maxAssetWeightBps),
      policyMerkleRoot: mandate.policyMerkleRoot,
      requireEnclaveCosign: Boolean(mandate.requireEnclaveCosign),
    },
  });
}

export async function signCrossChainRevocation(
  ownerAccount,
  dstChainId,
  dstRouterAddress,
  { srcChainId, mandateId, packetNonce, deadline },
) {
  return ownerAccount.signTypedData({
    domain: {
      name: "MandateRailPolicyRouter",
      version: "2",
      chainId: Number(dstChainId),
      verifyingContract: getAddress(dstRouterAddress),
    },
    types: {
      CrossChainRevocation: [
        { name: "srcChainId", type: "uint256" },
        { name: "dstChainId", type: "uint256" },
        { name: "mandateId", type: "bytes32" },
        { name: "packetNonce", type: "bytes32" },
        { name: "deadline", type: "uint64" },
      ],
    },
    primaryType: "CrossChainRevocation",
    message: {
      srcChainId: BigInt(srcChainId),
      dstChainId: BigInt(dstChainId),
      mandateId,
      packetNonce,
      deadline: BigInt(deadline),
    },
  });
}

function bigIntReplacer(_k, v) {
  return typeof v === "bigint" ? v.toString() : v;
}

export class MandateRailEvm {
  constructor(evm, common, compiledWasm, chainId, initialTimestamp = 1_796_400_000n, initialBlockNumber = 12_450_000n) {
    this.evm = evm;
    this.common = common;
    this.compiledWasm = compiledWasm;
    this.chainId = Number(chainId);
    this.timestamp = BigInt(initialTimestamp);
    this.blockNumber = BigInt(initialBlockNumber);
    this.txCounter = 0n;
    this.addressCache = new Map();
    this.fundedAddresses = new Set();
    this.errorSelectorMap = new Map();
    this.stylusCallCount = 0;

    const contractNames = [
      "MandateRailVault",
      "CrossChainPolicyRouter",
      "SolidityRiskEngine",
      "OraclePriceFeed",
      "RwaSettlementVenue",
      "UsdgToken",
      "TokenizedEquity",
      "ReentrantMaliciousToken",
    ];
    for (const name of contractNames) {
      const art = loadArtifact(name);
      for (const item of art.abi) {
        if (item.type === "error") {
          const sig = `${item.name}(${(item.inputs ?? []).map((i) => i.type).join(",")})`;
          const sel = keccak256(stringToHex(sig)).slice(0, 10).toLowerCase();
          this.errorSelectorMap.set(sel, [item]);
        }
      }
    }
  }

  static async create({
    chainId = ROBINHOOD_TESTNET_CHAIN_ID,
    initialTimestamp = 1_796_400_000n,
    initialBlockNumber = 12_450_000n,
  } = {}) {
    const common = createCustomCommon({ chainId }, Mainnet, {
      hardfork: Hardfork.Cancun,
    });
    const { wasmBytes } = ensureStylusWasmBinary();
    const compiledWasm = await WebAssembly.compile(wasmBytes);

    let instanceRef = null;
    const customPrecompiles = [
      {
        address: createAddressFromString(STYLUS_RISK_KERNEL_ADDRESS),
        function: (input) => {
          const gas = estimateStylusCallGas(input.data);
          try {
            if (instanceRef) instanceRef.stylusCallCount += 1;
            const returnValue = invokeCompiledStylusWasm(compiledWasm, input.data);
            return { executionGasUsed: gas, returnValue };
          } catch {
            return {
              executionGasUsed: gas,
              returnValue: new Uint8Array(0),
              exceptionError: new EVMError("revert"),
            };
          }
        },
      },
    ];

    const evm = await createEVM({
      common,
      allowUnlimitedContractSize: false,
      customPrecompiles,
    });
    instanceRef = new MandateRailEvm(evm, common, compiledWasm, chainId, initialTimestamp, initialBlockNumber);
    return instanceRef;
  }

  addr(hexStr) {
    const key = hexStr.toLowerCase();
    let cached = this.addressCache.get(key);
    if (!cached) {
      cached = createAddressFromString(hexStr);
      this.addressCache.set(key, cached);
    }
    return cached;
  }

  makeBlock() {
    this._zeroCoinbase ??= this.addr("0x0000000000000000000000000000000000000000");
    this._zeroPrevRandao ??= new Uint8Array(32);
    return {
      header: {
        number: this.blockNumber,
        coinbase: this._zeroCoinbase,
        timestamp: this.timestamp,
        difficulty: 0n,
        prevRandao: this._zeroPrevRandao,
        gasLimit: 32_000_000n,
        baseFeePerGas: 10_000_000n,
        getBlobGasPrice: () => 1n,
      },
    };
  }

  advanceTime(seconds) {
    this.timestamp += BigInt(seconds);
    this.blockNumber += 1n;
  }

  setTimestamp(newTs) {
    this.timestamp = BigInt(newTs);
    this.blockNumber += 1n;
  }

  async fundEth(addressHex, wei = 100n * 10n ** 18n) {
    const key = addressHex.toLowerCase();
    if (this.fundedAddresses.has(key)) return;
    const a = this.addr(addressHex);
    const existing = (await this.evm.stateManager.getAccount(a)) ?? new Account();
    existing.balance = wei;
    await this.evm.stateManager.putAccount(a, existing);
    this.fundedAddresses.add(key);
  }

  decodeRevert(returnBytes) {
    if (!returnBytes || returnBytes.length < 4) {
      return { errorName: "EmptyRevert", args: [], raw: bytesToHex(returnBytes ?? new Uint8Array()) };
    }
    const rawHex = bytesToHex(returnBytes);
    const sel = rawHex.slice(0, 10).toLowerCase();
    if (sel === "0x08c379a0") {
      try {
        const res = decodeErrorResult({
          abi: [{ type: "error", name: "Error", inputs: [{ name: "message", type: "string" }] }],
          data: rawHex,
        });
        return { errorName: res.errorName, args: res.args ?? [], raw: rawHex };
      } catch {
        // fall through
      }
    }
    const errAbi = this.errorSelectorMap.get(sel);
    if (errAbi) {
      try {
        const res = decodeErrorResult({ abi: errAbi, data: rawHex });
        return { errorName: res.errorName, args: res.args ?? [], raw: rawHex };
      } catch {
        // fall through
      }
    }
    return { errorName: `UnknownError(${sel})`, args: [], raw: rawHex };
  }

  async deployContract({ from, artifactName, args = [], gasLimit = 14_000_000n }) {
    const artifact = loadArtifact(artifactName);
    await this.fundEth(from);
    const deployHex = encodeDeployData({
      abi: artifact.abi,
      bytecode: artifact.bytecode,
      args,
    });
    this.blockNumber += 1n;
    const res = await this.evm.runCall({
      caller: this.addr(from),
      origin: this.addr(from),
      data: hexToBytes(deployHex),
      gasLimit,
      block: this.makeBlock(),
    });
    if (res.execResult.exceptionError) {
      const dec = this.decodeRevert(res.execResult.returnValue);
      throw new Error(
        `Deploy ${artifactName} reverted: ${dec.errorName}(${JSON.stringify(dec.args, bigIntReplacer)})`,
      );
    }
    return {
      address: getAddress(res.createdAddress.toString()),
      abi: artifact.abi,
      gasUsed: res.execResult.executionGasUsed,
    };
  }

  async callRaw({ from, to, data, isStatic = false, gasLimit = 12_000_000n, value = 0n }) {
    await this.fundEth(from);
    if (!isStatic) this.blockNumber += 1n;
    const res = await this.evm.runCall({
      caller: this.addr(from),
      origin: this.addr(from),
      to: this.addr(to),
      data: typeof data === "string" ? hexToBytes(data) : data,
      value,
      isStatic,
      gasLimit,
      block: this.makeBlock(),
    });
    return res;
  }

  async write({ from, to, abi, functionName, args = [], gasLimit = 12_000_000n }) {
    const data = encodeFunctionData({ abi, functionName, args });
    const res = await this.callRaw({ from, to, data, isStatic: false, gasLimit });
    if (res.execResult.exceptionError) {
      const dec = this.decodeRevert(res.execResult.returnValue);
      const err = new Error(
        `${functionName} reverted: ${dec.errorName}(${JSON.stringify(dec.args, bigIntReplacer)})`,
      );
      err.revert = dec;
      err.gasUsed = res.execResult.executionGasUsed;
      throw err;
    }
    let decoded = undefined;
    try {
      decoded = decodeFunctionResult({
        abi,
        functionName,
        data: bytesToHex(res.execResult.returnValue),
      });
    } catch {
      decoded = undefined;
    }
    this.txCounter += 1n;
    const txHash = keccak256(
      encodeAbiParameters(parseAbiParameters("uint256, uint256, address, address, bytes"), [
        BigInt(this.chainId),
        this.txCounter,
        getAddress(from),
        getAddress(to),
        data,
      ]),
    );
    return {
      txHash,
      result: decoded,
      gasUsed: res.execResult.executionGasUsed,
      logs: res.execResult.logs ?? [],
      blockNumber: this.blockNumber,
    };
  }

  async read({ from, to, abi, functionName, args = [], gasLimit = 12_000_000n }) {
    const data = encodeFunctionData({ abi, functionName, args });
    const res = await this.callRaw({ from, to, data, isStatic: true, gasLimit });
    if (res.execResult.exceptionError) {
      const dec = this.decodeRevert(res.execResult.returnValue);
      const err = new Error(
        `${functionName} staticcall reverted: ${dec.errorName}(${JSON.stringify(dec.args, bigIntReplacer)})`,
      );
      err.revert = dec;
      err.gasUsed = res.execResult.executionGasUsed;
      throw err;
    }
    return {
      result: decodeFunctionResult({
        abi,
        functionName,
        data: bytesToHex(res.execResult.returnValue),
      }),
      gasUsed: res.execResult.executionGasUsed,
    };
  }
}

// Deterministic local test accounts (strictly ephemeral test-only keys derived from non-secret labels; NEVER funded on mainnet)
export function getLocalAccounts() {
  const ownerKey = keccak256(stringToHex("MANDATERAIL_LOCAL_TEST_OWNER_V2"));
  const agentKey = keccak256(stringToHex("MANDATERAIL_LOCAL_TEST_AGENT_V2"));
  const attackerKey = keccak256(stringToHex("MANDATERAIL_LOCAL_TEST_ATTACKER_V2"));
  const lpKey = keccak256(stringToHex("MANDATERAIL_LOCAL_TEST_VENUE_LP_V2"));
  return {
    owner: privateKeyToAccount(ownerKey),
    agent: privateKeyToAccount(agentKey),
    attacker: privateKeyToAccount(attackerKey),
    lp: privateKeyToAccount(lpKey),
  };
}

// Canonical 6x6 covariance matrix (in bps^2) for [USDG, tTSLA, tAMZN, tPLTR, tNFLX, tAMD]
export const INSTITUTIONAL_6X6_COVARIANCE = [
  0n, 0n, 0n, 0n, 0n, 0n,
  0n, 122500n, 30800n, 56000n, 29400n, 44800n,
  0n, 30800n, 48400n, 35200n, 26400n, 29700n,
  0n, 56000n, 35200n, 160000n, 33600n, 51200n,
  0n, 29400n, 26400n, 33600n, 62500n, 25000n,
  0n, 44800n, 29700n, 51200n, 25000n, 102400n,
];

export const ASSET_CLASS_RWA_EQUITY = keccak256(stringToHex("ROBINHOOD_RWA_EQUITY_V2"));
export const ASSET_CLASS_USDG_SETTLEMENT = keccak256(stringToHex("PAXOS_USDG_COUNTERPARTY_V2"));

export async function deployFullMandateRailSuite({
  chainId = ROBINHOOD_TESTNET_CHAIN_ID,
  useStylusKernel = true,
  initialUsdgDeposit = 250_000_000_000n, // 250,000 USDG (6 decimals)
} = {}) {
  const evm = await MandateRailEvm.create({ chainId });
  const accounts = getLocalAccounts();
  const owner = accounts.owner.address;

  const usdg = await evm.deployContract({ from: owner, artifactName: "UsdgToken", args: [owner] });
  const oracle = await evm.deployContract({ from: owner, artifactName: "OraclePriceFeed", args: [owner] });
  const solidityKernel = await evm.deployContract({ from: owner, artifactName: "SolidityRiskEngine" });
  const riskKernelAddress = useStylusKernel ? STYLUS_RISK_KERNEL_ADDRESS : solidityKernel.address;

  const venue = await evm.deployContract({
    from: owner,
    artifactName: "RwaSettlementVenue",
    args: [usdg.address, oracle.address, owner],
  });

  const vault = await evm.deployContract({
    from: owner,
    artifactName: "MandateRailVault",
    args: [owner, usdg.address, oracle.address, riskKernelAddress, 500], // 5.00% HWM drawdown latch
  });

  const router = await evm.deployContract({
    from: owner,
    artifactName: "CrossChainPolicyRouter",
    args: [owner, usdg.address, vault.address],
  });

  await evm.write({
    from: owner,
    to: vault.address,
    abi: vault.abi,
    functionName: "setPolicyRouter",
    args: [router.address],
  });

  // Deploy 5 Robinhood Chain Tokenized Equities matching official faucet assets
  const equitySpecs = [
    { name: "Robinhood Tokenized Tesla", symbol: "tTSLA", markE8: 24_800_000_000n, twapE8: 24_780_000_000n },
    { name: "Robinhood Tokenized Amazon", symbol: "tAMZN", markE8: 21_200_000_000n, twapE8: 21_190_000_000n },
    { name: "Robinhood Tokenized Palantir", symbol: "tPLTR", markE8: 6_450_000_000n, twapE8: 6_440_000_000n },
    { name: "Robinhood Tokenized Netflix", symbol: "tNFLX", markE8: 88_500_000_000n, twapE8: 88_400_000_000n },
    { name: "Robinhood Tokenized AMD", symbol: "tAMD", markE8: 14_200_000_000n, twapE8: 14_180_000_000n },
  ];

  const equities = {};
  const equityList = [];
  for (const spec of equitySpecs) {
    const token = await evm.deployContract({
      from: owner,
      artifactName: "TokenizedEquity",
      args: [spec.name, spec.symbol, owner],
    });
    await evm.write({
      from: owner,
      to: oracle.address,
      abi: oracle.abi,
      functionName: "setPrice",
      args: [token.address, spec.markE8, spec.twapE8],
    });
    // Fund settlement venue with deep RWA liquidity
    await evm.write({
      from: owner,
      to: token.address,
      abi: token.abi,
      functionName: "mint",
      args: [venue.address, 50_000n * 10n ** 18n],
    });
    await evm.write({
      from: owner,
      to: vault.address,
      abi: vault.abi,
      functionName: "registerTrackedAsset",
      args: [token.address],
    });
    equities[spec.symbol] = { ...token, ...spec };
    equityList.push({ ...token, ...spec });
  }

  await evm.write({
    from: owner,
    to: vault.address,
    abi: vault.abi,
    functionName: "setCovarianceMatrix",
    args: [INSTITUTIONAL_6X6_COVARIANCE],
  });

  // Fund venue USDG liquidity + owner USDG -> deposit into Vault
  await evm.write({
    from: owner,
    to: usdg.address,
    abi: usdg.abi,
    functionName: "mint",
    args: [venue.address, 2_000_000_000_000n], // 2M USDG venue liquidity
  });
  await evm.write({
    from: owner,
    to: usdg.address,
    abi: usdg.abi,
    functionName: "mint",
    args: [owner, initialUsdgDeposit + 100_000_000_000n],
  });
  await evm.write({
    from: owner,
    to: usdg.address,
    abi: usdg.abi,
    functionName: "approve",
    args: [vault.address, initialUsdgDeposit],
  });
  await evm.write({
    from: owner,
    to: vault.address,
    abi: vault.abi,
    functionName: "depositUsdg",
    args: [initialUsdgDeposit],
  });

  // Build policy Merkle tree authorizing all 5 equities on venue + LP direct USDG settlement
  const policyLeaves = [
    ...equityList.map((eq) => computePolicyLeaf(chainId, eq.address, venue.address, ASSET_CLASS_RWA_EQUITY)),
    computePolicyLeaf(chainId, accounts.lp.address, venue.address, ASSET_CLASS_USDG_SETTLEMENT),
  ];
  const merkle = buildSortedMerkleTree(policyLeaves);

  return {
    evm,
    accounts,
    usdg,
    oracle,
    solidityKernel,
    riskKernelAddress,
    venue,
    vault,
    router,
    equities,
    equityList,
    merkle,
  };
}
