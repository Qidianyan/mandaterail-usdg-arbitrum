import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bytesToHex, encodeAbiParameters, getAddress, hexToBytes, keccak256, parseAbiParameters, stringToHex, toHex } from "viem";
import {
  ARBITRUM_SEPOLIA_CHAIN_ID,
  ARTIFACTS_DIR,
  ASSET_CLASS_RWA_EQUITY,
  ASSET_CLASS_USDG_SETTLEMENT,
  ROBINHOOD_TESTNET_CHAIN_ID,
  STYLUS_RISK_KERNEL_ADDRESS,
  computePolicyLeaf,
  deployFullMandateRailSuite,
  ensureStylusWasmBinary,
  signCrossChainRevocation,
  signTreasuryMandate,
} from "../test/evm_stylus_harness.mjs";

const ZERO_BYTES32 = "0x0000000000000000000000000000000000000000000000000000000000000000";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_STATIC_DIR = path.resolve(__dirname, "..", "frontend", "dist");
const MAX_RPC_BODY_BYTES = 1_048_576;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

function toBigIntJson(obj) {
  return JSON.stringify(obj, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
}

function resolveStaticDir(explicitDir) {
  const candidate = explicitDir !== undefined ? explicitDir : process.env.MANDATERAIL_STATIC_DIR || DEFAULT_STATIC_DIR;
  if (!candidate) return null;
  const resolved = path.resolve(candidate);
  return fs.existsSync(path.join(resolved, "index.html")) ? resolved : null;
}

export async function startLocalMandateRailNode({
  port = Number(process.env.PORT || 8545),
  host = process.env.HOST || "127.0.0.1",
  staticDir,
  quiet = false,
} = {}) {
  const suite = await deployFullMandateRailSuite({
    chainId: ROBINHOOD_TESTNET_CHAIN_ID,
    useStylusKernel: true,
    initialUsdgDeposit: 250_000_000_000n,
  });

  const { evm, accounts, usdg, oracle, solidityKernel, venue, vault, router, equities, equityList, merkle } = suite;
  const owner = accounts.owner.address;

  // Configure Arbitrum Sepolia peer router for live cross-chain kill-switch demonstration
  const simulatedArbRouter = getAddress("0x0000000000000000000000000000000000a4b102");
  await evm.write({
    from: owner,
    to: router.address,
    abi: router.abi,
    functionName: "configurePeerChain",
    args: [BigInt(ARBITRUM_SEPOLIA_CHAIN_ID), simulatedArbRouter, 100_000_000_000n, true],
  });

  // Seed initial diversified institutional treasury position: 25,000 USDG into tAMZN (10% weight)
  const nowTs = evm.timestamp;
  const mandate = {
    mandateId: keccak256(stringToHex("MANDATERAIL_SAO_PAULO_LIVE_DESK_V2")),
    agent: accounts.agent.address,
    maxSingleTradeUsdg: 80_000_000_000n,
    maxEpochSpendUsdg: 160_000_000_000n,
    epochDurationSeconds: 86_400n,
    validAfter: nowTs - 300n,
    deadline: nowTs + 30n * 86_400n,
    maxVarBps: 450,          // 4.50% 99% 1-day VaR cap
    maxDrawdownBps: 400,     // 4.00% HWM Drawdown cap
    maxSlippageBps: 50,      // 0.50% TWAP & Execution slippage cap
    maxAssetWeightBps: 3500, // 35.00% single tokenized equity cap
    policyMerkleRoot: merkle.root,
    requireEnclaveCosign: false,
  };
  const ownerSignature = await signTreasuryMandate(
    accounts.owner,
    ROBINHOOD_TESTNET_CHAIN_ID,
    vault.address,
    mandate,
  );

  // Execute 1 real seed rebalance so the desk opens with live multi-asset RWA holdings on-chain
  const amznLeaf = computePolicyLeaf(
    ROBINHOOD_TESTNET_CHAIN_ID,
    equities.tAMZN.address,
    venue.address,
    ASSET_CLASS_RWA_EQUITY,
  );
  const seedTx = await evm.write({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "executeRebalance",
    args: [
      mandate,
      ownerSignature,
      {
        intentNonce: keccak256(stringToHex("SEED_REBALANCE_AMZN_001")),
        targetAsset: equities.tAMZN.address,
        venue: venue.address,
        assetClassTag: ASSET_CLASS_RWA_EQUITY,
        isBuy: true,
        amountIn: 25_000_000_000n,
        minAmountOut: 100n * 10n ** 18n,
        merkleProof: merkle.getProof(amznLeaf),
        enclaveSignature: "0x",
        enclavePubkey: ZERO_BYTES32,
      },
    ],
  });

  // Pre-sign an Arbitrum -> Robinhood cross-chain revocation packet for 1-click live relay demo
  const crossChainRevokeNonce = keccak256(stringToHex("ARB_TO_RH_KILLSWITCH_PKT_001"));
  const crossChainRevokeDeadline = evm.timestamp + 30n * 86_400n;
  const crossChainRevokeSig = await signCrossChainRevocation(
    accounts.owner,
    ROBINHOOD_TESTNET_CHAIN_ID,
    router.address,
    {
      srcChainId: ARBITRUM_SEPOLIA_CHAIN_ID,
      mandateId: mandate.mandateId,
      packetNonce: crossChainRevokeNonce,
      deadline: crossChainRevokeDeadline,
    },
  );

  // Load real gas benchmark artifact if present
  let gasBenchmark = null;
  const benchPath = path.join(ARTIFACTS_DIR, "gas_benchmark.json");
  if (fs.existsSync(benchPath)) {
    gasBenchmark = JSON.parse(fs.readFileSync(benchPath, "utf8"));
  }
  const wasmInfo = ensureStylusWasmBinary();

  const nonces = new Map();
  const receipts = new Map();
  const txs = new Map();

  function nextNonce(addr) {
    const key = addr.toLowerCase();
    const cur = nonces.get(key) ?? 0n;
    nonces.set(key, cur + 1n);
    return cur;
  }

  function buildBlockObject(num) {
    const hash = keccak256(stringToHex(`MANDATERAIL_BLOCK_${num}`));
    return {
      number: toHex(num),
      hash,
      parentHash: keccak256(stringToHex(`MANDATERAIL_BLOCK_${num > 0n ? num - 1n : 0n}`)),
      nonce: "0x0000000000000000",
      sha3Uncles: ZERO_BYTES32,
      logsBloom: `0x${"00".repeat(256)}`,
      transactionsRoot: ZERO_BYTES32,
      stateRoot: ZERO_BYTES32,
      receiptsRoot: ZERO_BYTES32,
      miner: "0x0000000000000000000000000000000000000000",
      difficulty: "0x0",
      totalDifficulty: "0x0",
      extraData: "0x",
      size: "0x400",
      gasLimit: toHex(32_000_000n),
      gasUsed: "0x0",
      timestamp: toHex(evm.timestamp),
      baseFeePerGas: toHex(10_000_000n),
      transactions: [],
      uncles: [],
    };
  }

  const bootstrapPayload = () => {
    const merkleProofs = {};
    for (const eq of equityList) {
      const leaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, eq.address, venue.address, ASSET_CLASS_RWA_EQUITY);
      merkleProofs[eq.symbol] = merkle.getProof(leaf);
    }
    const lpLeaf = computePolicyLeaf(
      ROBINHOOD_TESTNET_CHAIN_ID,
      accounts.lp.address,
      venue.address,
      ASSET_CLASS_USDG_SETTLEMENT,
    );
    merkleProofs.LP_USDG = merkle.getProof(lpLeaf);

    return {
      chainId: ROBINHOOD_TESTNET_CHAIN_ID,
      networkName: "Robinhood Chain Testnet (Local Stylus-EVM Node)",
      stylusKernelAddress: STYLUS_RISK_KERNEL_ADDRESS,
      stylusCallCount: evm.stylusCallCount,
      blockNumber: evm.blockNumber.toString(),
      timestamp: evm.timestamp.toString(),
      seedTxHash: seedTx.txHash,
      accounts: {
        owner: accounts.owner.address,
        agent: accounts.agent.address,
        attacker: accounts.attacker.address,
        lp: accounts.lp.address,
      },
      contracts: {
        usdg: usdg.address,
        oracle: oracle.address,
        solidityKernel: solidityKernel.address,
        stylusKernel: STYLUS_RISK_KERNEL_ADDRESS,
        venue: venue.address,
        vault: vault.address,
        router: router.address,
        arbitrumPeerRouter: simulatedArbRouter,
      },
      equities: equityList.map((eq) => ({
        symbol: eq.symbol,
        name: eq.name,
        address: eq.address,
        initialMarkE8: eq.markE8.toString(),
        initialTwapE8: eq.twapE8.toString(),
      })),
      assetClassTags: {
        rwaEquity: ASSET_CLASS_RWA_EQUITY,
        usdgSettlement: ASSET_CLASS_USDG_SETTLEMENT,
      },
      mandate,
      ownerSignature,
      merkleProofs,
      crossChainRevocationPacket: {
        srcChainId: ARBITRUM_SEPOLIA_CHAIN_ID,
        srcRouter: simulatedArbRouter,
        mandateId: mandate.mandateId,
        packetNonce: crossChainRevokeNonce,
        deadline: crossChainRevokeDeadline.toString(),
        ownerSignature: crossChainRevokeSig,
      },
      stylusBinary: {
        rawBytes: wasmInfo.rawBytes,
        brotliBytes: wasmInfo.brotliBytes,
        gzipBytes: wasmInfo.gzipBytes,
        arbWasmLimitBytes: 24_576,
      },
      gasBenchmark,
    };
  };

  async function handleRpc(reqObj) {
    const { id, method, params = [] } = reqObj;
    const ok = (result) => ({ jsonrpc: "2.0", id, result });
    const fail = (code, message, data) => ({
      jsonrpc: "2.0",
      id,
      error: data !== undefined ? { code, message, data } : { code, message },
    });

    try {
      switch (method) {
        case "eth_chainId":
          return ok(toHex(BigInt(evm.chainId)));
        case "net_version":
          return ok(String(evm.chainId));
        case "web3_clientVersion":
          return ok("MandateRail-Stylus-EVM/2.0.0/wasm32-unknown-unknown");
        case "eth_blockNumber":
          return ok(toHex(evm.blockNumber));
        case "eth_accounts":
          return ok([accounts.owner.address, accounts.agent.address, accounts.attacker.address, accounts.lp.address]);
        case "eth_gasPrice":
        case "eth_maxPriorityFeePerGas":
          return ok(toHex(10_000_000n));
        case "eth_getBalance": {
          const target = evm.addr(params[0]);
          const acc = await evm.evm.stateManager.getAccount(target);
          return ok(toHex(acc?.balance ?? 0n));
        }
        case "eth_getTransactionCount": {
          const key = params[0].toLowerCase();
          return ok(toHex(nonces.get(key) ?? 0n));
        }
        case "eth_getCode": {
          const targetHex = getAddress(params[0]);
          if (targetHex.toLowerCase() === STYLUS_RISK_KERNEL_ADDRESS.toLowerCase()) {
            return ok("0x60016000"); // Stylus WASM program marker
          }
          const code = await evm.evm.stateManager.getCode(evm.addr(targetHex));
          return ok(bytesToHex(code));
        }
        case "eth_getBlockByNumber":
          return ok(buildBlockObject(evm.blockNumber));
        case "eth_call": {
          const tx = params[0] || {};
          const from = tx.from ? getAddress(tx.from) : accounts.owner.address;
          const to = getAddress(tx.to);
          const data = tx.data || tx.input || "0x";
          const res = await evm.callRaw({ from, to, data, isStatic: true, gasLimit: 12_000_000n });
          if (res.execResult.exceptionError) {
            const dec = evm.decodeRevert(res.execResult.returnValue);
            return fail(-32000, `execution reverted: ${dec.errorName}`, dec.raw);
          }
          return ok(bytesToHex(res.execResult.returnValue));
        }
        case "eth_estimateGas": {
          const tx = params[0] || {};
          const from = tx.from ? getAddress(tx.from) : accounts.owner.address;
          const to = getAddress(tx.to);
          const data = tx.data || tx.input || "0x";
          // Snapshot-safe static estimation (or dry run via checkpoint)
          await evm.evm.stateManager.checkpoint();
          const res = await evm.callRaw({ from, to, data, isStatic: false, gasLimit: 12_000_000n });
          await evm.evm.stateManager.revert();
          if (res.execResult.exceptionError) {
            const dec = evm.decodeRevert(res.execResult.returnValue);
            return fail(-32000, `execution reverted: ${dec.errorName}`, dec.raw);
          }
          return ok(toHex(res.execResult.executionGasUsed + 35_000n));
        }
        case "eth_sendTransaction": {
          const tx = params[0] || {};
          const from = tx.from ? getAddress(tx.from) : accounts.owner.address;
          const to = getAddress(tx.to);
          const data = tx.data || tx.input || "0x";
          const nonce = nextNonce(from);

          const res = await evm.callRaw({ from, to, data, isStatic: false, gasLimit: 12_000_000n });
          const txHash = keccak256(
            encodeAbiParameters(parseAbiParameters("uint256, uint256, address, address, bytes"), [
              BigInt(evm.chainId),
              nonce + 1000n + evm.blockNumber,
              from,
              to,
              data,
            ]),
          );

          if (res.execResult.exceptionError) {
            const dec = evm.decodeRevert(res.execResult.returnValue);
            return fail(-32000, `execution reverted: ${dec.errorName}`, dec.raw);
          }

          const blockHash = keccak256(stringToHex(`MANDATERAIL_BLOCK_${evm.blockNumber}`));
          const formattedLogs = (res.execResult.logs ?? []).map((log, idx) => ({
            address: getAddress(bytesToHex(log[0])),
            topics: log[1].map((t) => bytesToHex(t)),
            data: bytesToHex(log[2]),
            blockNumber: toHex(evm.blockNumber),
            transactionHash: txHash,
            transactionIndex: "0x0",
            blockHash,
            logIndex: toHex(BigInt(idx)),
            removed: false,
          }));

          const receipt = {
            transactionHash: txHash,
            transactionIndex: "0x0",
            blockHash,
            blockNumber: toHex(evm.blockNumber),
            from,
            to,
            cumulativeGasUsed: toHex(res.execResult.executionGasUsed),
            effectiveGasPrice: toHex(10_000_000n),
            gasUsed: toHex(res.execResult.executionGasUsed),
            contractAddress: null,
            logs: formattedLogs,
            logsBloom: `0x${"00".repeat(256)}`,
            status: "0x1",
            type: "0x2",
          };
          receipts.set(txHash.toLowerCase(), receipt);
          txs.set(txHash.toLowerCase(), {
            hash: txHash,
            nonce: toHex(nonce),
            blockHash,
            blockNumber: toHex(evm.blockNumber),
            transactionIndex: "0x0",
            from,
            to,
            value: "0x0",
            gas: toHex(12_000_000n),
            gasPrice: toHex(10_000_000n),
            input: data,
          });
          return ok(txHash);
        }
        case "eth_getTransactionReceipt":
          return ok(receipts.get((params[0] || "").toLowerCase()) ?? null);
        case "eth_getTransactionByHash":
          return ok(txs.get((params[0] || "").toLowerCase()) ?? null);
        case "evm_increaseTime": {
          const secs = Number(params[0] ?? 0);
          evm.advanceTime(secs);
          return ok(toHex(evm.timestamp));
        }
        case "evm_mine": {
          evm.advanceTime(1);
          return ok("0x0");
        }
        default:
          return fail(-32601, `Method not supported: ${method}`);
      }
    } catch (err) {
      return fail(-32000, err?.message || "Internal EVM error");
    }
  }

  const resolvedStaticDir = resolveStaticDir(staticDir);

  function setSecurityHeaders(res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "no-referrer");
  }

  function serveStatic(req, res, pathname) {
    if (!resolvedStaticDir) return false;
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return true;
    }
    if (decoded.includes("\0") || decoded.includes("..")) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return true;
    }

    const relPath = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
    const candidate = path.resolve(resolvedStaticDir, relPath);
    if (candidate !== resolvedStaticDir && !candidate.startsWith(`${resolvedStaticDir}${path.sep}`)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return true;
    }

    let targetFile = candidate;
    let isFallback = false;
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      const ext = path.extname(relPath);
      if (ext || relPath.startsWith("mandaterail/") || relPath.startsWith("rpc")) {
        return false;
      }
      targetFile = path.join(resolvedStaticDir, "index.html");
      isFallback = true;
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const cacheControl =
      !isFallback && relPath.startsWith("assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache";
    const payload = fs.readFileSync(targetFile);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": payload.length,
      "Cache-Control": cacheControl,
    });
    if (req.method === "HEAD") {
      res.end();
    } else {
      res.end(payload);
    }
    return true;
  }

  const server = http.createServer((req, res) => {
    setSecurityHeaders(res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const rawUrl = req.url || "/";
    let pathname = "/";
    try {
      pathname = new URL(rawUrl, "http://127.0.0.1").pathname;
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid request URL" }));
      return;
    }

    if ((req.method === "GET" || req.method === "HEAD") && (pathname === "/healthz" || pathname === "/health")) {
      const payload = JSON.stringify({
        status: "ok",
        service: "mandaterail-usdg",
        chainId: evm.chainId,
        stylusKernel: STYLUS_RISK_KERNEL_ADDRESS,
        stylusWasmBrotliBytes: wasmInfo.brotliBytes,
        stylusCalls: evm.stylusCallCount,
        staticReady: Boolean(resolvedStaticDir),
      });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(payload),
        "Cache-Control": "no-store",
      });
      if (req.method === "HEAD") {
        res.end();
      } else {
        res.end(payload);
      }
      return;
    }

    if (req.method === "GET" && pathname === "/mandaterail/bootstrap") {
      const payload = toBigIntJson(bootstrapPayload());
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(payload);
      return;
    }

    if (req.method === "POST" && (pathname === "/" || pathname === "/rpc")) {
      let body = "";
      let bodyBytes = 0;
      let aborted = false;
      req.on("data", (chunk) => {
        bodyBytes += chunk.length;
        if (bodyBytes > MAX_RPC_BODY_BYTES) {
          aborted = true;
          res.writeHead(413, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Payload too large" } }));
          req.destroy();
          return;
        }
        body += chunk;
      });
      req.on("end", async () => {
        if (aborted) return;
        try {
          const parsed = JSON.parse(body);
          const response = Array.isArray(parsed)
            ? await Promise.all(parsed.map((item) => handleRpc(item)))
            : await handleRpc(parsed);
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify(response));
        } catch (err) {
          res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } }));
        }
      });
      return;
    }

    if ((req.method === "GET" || req.method === "HEAD") && rawUrl.includes("..")) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    if ((req.method === "GET" || req.method === "HEAD") && serveStatic(req, res, pathname)) {
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  });

  await new Promise((resolve) => server.listen(port, host, resolve));
  const actualPort = server.address().port;
  const rpcUrl = `http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${actualPort}`;
  if (!quiet) {
    console.log(`[MandateRail Stylus-EVM Clearing Node] Listening on http://${host}:${actualPort} (Chain ID ${ROBINHOOD_TESTNET_CHAIN_ID})`);
    console.log(`  Vault:         ${vault.address}`);
    console.log(`  Stylus Kernel: ${STYLUS_RISK_KERNEL_ADDRESS} (${wasmInfo.rawBytes} B raw / ${wasmInfo.brotliBytes} B brotli)`);
    console.log(`  Policy Router: ${router.address}`);
    console.log(`  Health Probe:  ${rpcUrl}/healthz`);
    console.log(`  Bootstrap API: ${rpcUrl}/mandaterail/bootstrap`);
    console.log(`  JSON-RPC:      ${rpcUrl}/rpc`);
    console.log(`  Static UI:     ${resolvedStaticDir ? resolvedStaticDir : "disabled (build frontend first)"}`);
  }

  return {
    server,
    port: actualPort,
    rpcUrl,
    staticDir: resolvedStaticDir,
    bootstrapPayload,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

if (path.resolve(process.argv[1] || "") === __filename) {
  const port = Number(process.env.PORT || 8545);
  const host = process.env.HOST || "127.0.0.1";
  await startLocalMandateRailNode({ port, host });
}
