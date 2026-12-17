import test from "node:test";
import assert from "node:assert/strict";
import { nextDelayMs, packagePath, parseSpec, probeSpec, waitForVisible } from "../scripts/wait-npm-visible.mjs";
import { mirrorHasVersion, syncAndWait, syncUrl, triggerSync } from "../scripts/sync-npmmirror.mjs";

const REG = "https://registry.npmjs.org";

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

const okHead = { ok: true, status: 200 };

/** Fake clock: sleep advances time instead of waiting. */
function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => { t += ms; } };
}

test("parseSpec keeps the scope and splits the version", () => {
  assert.deepEqual(parseSpec("@aiti-ai/image-audit@0.1.0"), { raw: "@aiti-ai/image-audit@0.1.0", name: "@aiti-ai/image-audit", version: "0.1.0" });
  assert.deepEqual(parseSpec("@aiti-ai/image-audit"), { raw: "@aiti-ai/image-audit", name: "@aiti-ai/image-audit", version: "" });
  assert.deepEqual(parseSpec("git-pullkeep@1.2.3"), { raw: "git-pullkeep@1.2.3", name: "git-pullkeep", version: "1.2.3" });
});

test("packagePath encodes the slash only", () => {
  assert.equal(packagePath("@aiti-ai/image-audit"), "@aiti-ai%2fimage-audit");
  assert.equal(packagePath("git-pullkeep"), "git-pullkeep");
});

test("nextDelayMs grows and then repeats the last value", () => {
  assert.ok(nextDelayMs(1) > nextDelayMs(0));
  assert.equal(nextDelayMs(50), nextDelayMs(7));
});

test("probeSpec resolves a bare spec through dist-tags", async () => {
  const fetchImpl = async (url, init = {}) => {
    if (init.method === "HEAD") return okHead;
    if (url.endsWith("/dist-tags")) return jsonResponse(200, { latest: "0.1.0" });
    if (url.endsWith("/0.1.0")) return jsonResponse(200, { version: "0.1.0", dist: { tarball: "https://example.test/x.tgz" } });
    return jsonResponse(404, {});
  };
  const result = await probeSpec(fetchImpl, REG, parseSpec("@aiti-ai/image-audit"));
  assert.equal(result.ok, true);
  assert.equal(result.resolvedVersion, "0.1.0");
});

test("probeSpec requires both the version document and the tarball", async () => {
  let headCalls = 0;
  const fetchImpl = async (url, init = {}) => {
    if (init.method === "HEAD") {
      headCalls += 1;
      return headCalls >= 2 ? okHead : { ok: false, status: 404 };
    }
    return jsonResponse(200, { version: "0.1.0", dist: { tarball: "https://example.test/x.tgz" } });
  };
  const first = await probeSpec(fetchImpl, REG, parseSpec("p@0.1.0"));
  assert.equal(first.ok, false);
  assert.match(first.reason, /tarball/);
  const second = await probeSpec(fetchImpl, REG, parseSpec("p@0.1.0"));
  assert.equal(second.ok, true);
});

test("waitForVisible retries until the registry serves the version", async () => {
  let docCalls = 0;
  const fetchImpl = async (url, init = {}) => {
    if (init.method === "HEAD") return okHead;
    docCalls += 1;
    return docCalls < 3 ? jsonResponse(404, {}) : jsonResponse(200, { version: "0.1.0", dist: { tarball: "https://example.test/x.tgz" } });
  };
  const c = clock();
  const result = await waitForVisible([parseSpec("p@0.1.0")], { fetchImpl, now: c.now, sleep: c.sleep, timeoutSec: 120 });
  assert.equal(result.ok, true);
  assert.equal(docCalls, 3);
});

test("waitForVisible times out without touching the real clock", async () => {
  const fetchImpl = async () => jsonResponse(404, {});
  const c = clock();
  const result = await waitForVisible([parseSpec("p@0.1.0")], { fetchImpl, now: c.now, sleep: c.sleep, timeoutSec: 60 });
  assert.equal(result.ok, false);
  assert.equal(result.timedOut, true);
  assert.ok(result.elapsedMs >= 60_000);
});

test("syncUrl targets the npmmirror direct host and disables publishing deps", () => {
  assert.match(syncUrl("@aiti-ai/image-audit"), /^https:\/\/registry-direct\.npmmirror\.com\/@aiti-ai\/image-audit\/sync\?publish=false&nodeps=true$/);
});

test("triggerSync sends one PUT with an empty JSON body", async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200 };
  };
  await triggerSync(fetchImpl, "@aiti-ai/image-audit");
  assert.equal(seen.init.method, "PUT");
  assert.equal(seen.init.body, "{}");
  assert.match(seen.url, /registry-direct\.npmmirror\.com/);
});

test("mirrorHasVersion reads the packument", async () => {
  const has = async () => jsonResponse(200, { versions: { "0.1.0": {} } });
  assert.equal(await mirrorHasVersion(has, "https://mirror.test", "p", "0.1.0"), true);
  assert.equal(await mirrorHasVersion(has, "https://mirror.test", "p", "0.2.0"), false);
  const missing = async () => jsonResponse(404, {});
  assert.equal(await mirrorHasVersion(missing, "https://mirror.test", "p", "0.1.0"), false);
});

test("syncAndWait triggers once and waits for the mirrored version", async () => {
  let packumentCalls = 0;
  const fetchImpl = async (url, init = {}) => {
    if (init.method === "PUT") return { ok: true, status: 200 };
    packumentCalls += 1;
    return packumentCalls < 3 ? jsonResponse(200, { versions: {} }) : jsonResponse(200, { versions: { "0.1.0": {} } });
  };
  const c = clock();
  const result = await syncAndWait({ name: "@aiti-ai/image-audit", version: "0.1.0", fetchImpl, now: c.now, sleep: c.sleep, timeoutSec: 300 });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 3);
  assert.equal(packumentCalls, 3);
});

test("syncAndWait reports a timeout", async () => {
  const fetchImpl = async (url, init = {}) => (init.method === "PUT" ? { ok: true, status: 200 } : jsonResponse(200, { versions: {} }));
  const c = clock();
  const result = await syncAndWait({ name: "p", version: "0.1.0", fetchImpl, now: c.now, sleep: c.sleep, timeoutSec: 60, intervalSec: 15 });
  assert.equal(result.ok, false);
  assert.equal(result.timedOut, true);
});
