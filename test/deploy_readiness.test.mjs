import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createPublicClient, defineChain, http as viemHttp } from "viem";
import { startLocalMandateRailNode } from "../scripts/local_evm_node.mjs";
import { loadArtifact } from "./evm_stylus_harness.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CODE_ROOT = path.resolve(__dirname, "..");

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function rawHttpStatus(port, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: reqPath, method: "GET" }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => {
        body += c;
      });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("DEPLOY READINESS 1: GET & HEAD /healthz + security headers + /rpc + SPA static serving", async () => {
  const node = await startLocalMandateRailNode({ port: 0, quiet: true });
  try {
    // 1. GET /healthz
    const getHealth = await fetch(`${node.rpcUrl}/healthz`);
    assert.equal(getHealth.status, 200);
    assert.equal(getHealth.headers.get("x-content-type-options"), "nosniff");
    assert.equal(getHealth.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(getHealth.headers.get("referrer-policy"), "no-referrer");
    const healthJson = await getHealth.json();
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.service, "mandaterail-usdg");
    assert.equal(healthJson.chainId, 46630);
    assert.ok(healthJson.stylusWasmBrotliBytes > 0 && healthJson.stylusWasmBrotliBytes <= 24_576);
    assert.equal(healthJson.staticReady, true);

    // 2. HEAD /healthz (Render health probe compatibility)
    const headHealth = await fetch(`${node.rpcUrl}/healthz`, { method: "HEAD" });
    assert.equal(headHealth.status, 200);
    assert.ok(Number(headHealth.headers.get("content-length")) > 0);
    assert.equal(await headHealth.text(), "");

    // 3. Static SPA index + deep-link fallback
    const indexRes = await fetch(`${node.rpcUrl}/`);
    assert.equal(indexRes.status, 200);
    assert.match(indexRes.headers.get("content-type") || "", /text\/html/i);
    const indexHtml = await indexRes.text();
    assert.match(indexHtml, /MandateRail USDG/i);

    const spaFallback = await fetch(`${node.rpcUrl}/desk/audit`);
    assert.equal(spaFallback.status, 200);
    assert.match(await spaFallback.text(), /<div id="root">/);

    // 4. Path traversal defense (both raw and URL-encoded)
    const rawTraversal = await rawHttpStatus(node.port, "/../../package.json");
    assert.ok([400, 403, 404].includes(rawTraversal.status), `unexpected status ${rawTraversal.status}`);
    assert.doesNotMatch(rawTraversal.body, /@mandaterail\/usdg-protocol/);

    const encodedTraversal = await rawHttpStatus(node.port, "/%2e%2e/%2e%2e/package.json");
    assert.ok([400, 403, 404].includes(encodedTraversal.status), `unexpected status ${encodedTraversal.status}`);
    assert.doesNotMatch(encodedTraversal.body, /@mandaterail\/usdg-protocol/);

    // 5. Same-origin /rpc endpoint drives compiled Rust Stylus WASM via viem
    const boot = await (await fetch(`${node.rpcUrl}/mandaterail/bootstrap`)).json();
    const chain = defineChain({
      id: boot.chainId,
      name: "MandateRail Public-Origin Node",
      nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [`${node.rpcUrl}/rpc`] } },
    });
    const client = createPublicClient({ chain, transport: viemHttp(`${node.rpcUrl}/rpc`) });
    const ver = await client.readContract({
      address: boot.contracts.stylusKernel,
      abi: loadArtifact("IRiskKernel").abi,
      functionName: "kernelVersion",
    });
    assert.equal(ver, "STYLUS-MANDATERAIL-RISK-V2");
  } finally {
    await node.close();
  }
});

test("DEPLOY READINESS 2: Zero hardcoded localhost or 127.0.0.1 in frontend source and built bundle", () => {
  const forbidden = /(?:https?:\/\/)?(?:localhost|127\.0\.0\.1)(?::\d+)?/i;

  const srcFiles = walkFiles(path.join(CODE_ROOT, "frontend", "src")).filter((f) => /\.(ts|tsx|js|jsx|css)$/.test(f));
  assert.ok(srcFiles.length > 0, "expected frontend/src files");
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(content, forbidden, `Hardcoded localhost/127.0.0.1 found in ${path.relative(CODE_ROOT, file)}`);
  }

  const distDir = path.join(CODE_ROOT, "frontend", "dist");
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), "frontend/dist must be built before deploy readiness check");
  const distFiles = walkFiles(distDir).filter((f) => /\.(html|js|css)$/.test(f));
  for (const file of distFiles) {
    const content = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(content, forbidden, `Hardcoded localhost/127.0.0.1 found in built bundle ${path.relative(CODE_ROOT, file)}`);
  }
});

test("DEPLOY READINESS 3: Production multi-stage non-root Dockerfile, .dockerignore, and Singapore render.yaml", () => {
  const dockerfile = fs.readFileSync(path.join(CODE_ROOT, "Dockerfile"), "utf8");
  assert.match(dockerfile, /AS stylus-builder/);
  assert.match(dockerfile, /AS contracts-builder/);
  assert.match(dockerfile, /AS frontend-builder/);
  assert.match(dockerfile, /AS runtime/);
  assert.match(dockerfile, /npm ci --omit=dev/);
  assert.match(dockerfile, /USER mandaterail/);
  assert.match(dockerfile, /HEALTHCHECK[\s\S]*\/healthz/);
  assert.match(dockerfile, /HOST=0\.0\.0\.0/);

  // Deterministic lockfiles & zero "latest" dependency pins
  assert.ok(fs.existsSync(path.join(CODE_ROOT, "package-lock.json")), "package-lock.json must exist");
  assert.ok(
    fs.existsSync(path.join(CODE_ROOT, "frontend", "package-lock.json")),
    "frontend/package-lock.json must exist",
  );
  const pkg = JSON.parse(fs.readFileSync(path.join(CODE_ROOT, "package.json"), "utf8"));
  for (const section of [pkg.dependencies || {}, pkg.devDependencies || {}]) {
    for (const [dep, ver] of Object.entries(section)) {
      assert.notEqual(ver, "latest", `Unpinned "latest" dependency forbidden: ${dep}`);
    }
  }

  const dockerignore = fs.readFileSync(path.join(CODE_ROOT, ".dockerignore"), "utf8");
  assert.match(dockerignore, /^\.env$/m);
  assert.match(dockerignore, /^node_modules$/m);
  assert.match(dockerignore, /^\*\.mp4$/m);

  const renderYaml = fs.readFileSync(path.join(CODE_ROOT, "render.yaml"), "utf8");
  assert.match(renderYaml, /runtime:\s*docker/);
  assert.match(renderYaml, /branch:\s*main/);
  assert.match(renderYaml, /plan:\s*free/);
  assert.match(renderYaml, /region:\s*singapore/);
  assert.match(renderYaml, /healthCheckPath:\s*\/healthz/);
  assert.match(renderYaml, /key:\s*HOST[\s\S]*value:\s*0\.0\.0\.0/);
});
