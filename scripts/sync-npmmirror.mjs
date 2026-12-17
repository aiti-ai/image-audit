#!/usr/bin/env node
// sync-npmmirror.mjs - ask npmmirror to mirror a package version, then wait for it.
//
// npmmirror (cnpmcore) mirrors npmjs on demand: PUT the sync endpoint, then the
// CDN starts serving the version once it has pulled it. The endpoint is
// fire-and-forget, so this script also verifies the version actually appears.
//
// Usage:
//   node scripts/sync-npmmirror.mjs                          # name+version from package.json
//   node scripts/sync-npmmirror.mjs --pkg @aiti-ai/image-audit --version 0.1.0
//   node scripts/sync-npmmirror.mjs --registry https://registry.npmmirror.com --timeout 600 --json
//
// Exit codes: 0 = mirrored, 1 = timeout, 2 = usage.

import { readFileSync } from "node:fs";

export const SYNC_HOST = "https://registry-direct.npmmirror.com";
export const DEFAULT_REGISTRY = "https://registry.npmmirror.com";
export const DEFAULT_TIMEOUT_SEC = 600;
export const DEFAULT_INTERVAL_SEC = 15;

/** Registry path segment: keep "@", encode the slash. */
export function packagePath(name) {
  return name.replace(/\//g, "%2f");
}

export function packumentUrl(registry, name) {
  return `${registry.replace(/\/+$/, "")}/${packagePath(name)}`;
}

/** The cnpmcore on-demand sync endpoint (PUT, empty JSON body). */
export function syncUrl(name) {
  return `${SYNC_HOST}/${name}/sync?publish=false&nodeps=true`;
}

/** Fire the sync request once. Throws when the mirror refuses it. */
export async function triggerSync(fetchImpl, name) {
  const res = await fetchImpl(syncUrl(name), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (!res.ok) throw new Error(`sync request failed: HTTP ${res.status}`);
  return { url: syncUrl(name) };
}

/** True when the mirror's packument already carries this exact version. */
export async function mirrorHasVersion(fetchImpl, registry, name, version) {
  const res = await fetchImpl(packumentUrl(registry, name), { headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) return false;
  try {
    const body = await res.json();
    return Boolean(body?.versions?.[version]);
  } catch {
    return false;
  }
}

/**
 * Trigger one sync and wait until the mirror serves the version.
 * Injectable fetch/sleep/now keep the tests off the network and the clock.
 */
export async function syncAndWait(options) {
  const {
    name,
    version,
    registry = DEFAULT_REGISTRY,
    timeoutSec = DEFAULT_TIMEOUT_SEC,
    intervalSec = DEFAULT_INTERVAL_SEC,
    fetchImpl = globalThis.fetch,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    now = () => Date.now(),
    log = () => {},
  } = options;
  if (!name || !version) throw new Error("name and version are required");
  if (!fetchImpl) throw new Error("no fetch implementation available (Node 18+ required)");

  await triggerSync(fetchImpl, name);
  log(`[sync-npmmirror] sync triggered: ${name}@${version}`);

  const start = now();
  for (let attempt = 1; ; attempt += 1) {
    if (await mirrorHasVersion(fetchImpl, registry, name, version)) {
      log(`[sync-npmmirror] ${name}@${version} is on ${registry} (attempt ${attempt})`);
      return { ok: true, attempts: attempt, elapsedMs: now() - start };
    }
    if (now() - start >= timeoutSec * 1000) {
      log(`[sync-npmmirror] ${name}@${version} not on ${registry} after ${timeoutSec}s`);
      return { ok: false, timedOut: true, attempts: attempt, elapsedMs: now() - start };
    }
    log(`[sync-npmmirror] not mirrored yet (attempt ${attempt}) - retry in ${intervalSec}s`);
    await sleep(intervalSec * 1000);
  }
}

/** name+version from a package.json. */
export function fromPackage(file) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  if (!pkg.name || !pkg.version) throw new Error(`${file} needs name and version`);
  return { name: pkg.name, version: pkg.version };
}

// ---- CLI ----

export function parseArgs(argv) {
  const opts = { packageFile: "package.json", pkg: undefined, version: undefined, registry: DEFAULT_REGISTRY, timeoutSec: DEFAULT_TIMEOUT_SEC, intervalSec: DEFAULT_INTERVAL_SEC, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const value = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      i += 1;
      return v;
    };
    if (a === "--package") opts.packageFile = value();
    else if (a === "--pkg") opts.pkg = value();
    else if (a === "--version") opts.version = value();
    else if (a === "--registry") opts.registry = value();
    else if (a === "--timeout") opts.timeoutSec = Number(value());
    else if (a === "--interval") opts.intervalSec = Number(value());
    else if (a === "--json") opts.json = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  for (const key of ["timeoutSec", "intervalSec"]) {
    if (!Number.isFinite(opts[key]) || opts[key] <= 0) throw new Error(`--${key === "timeoutSec" ? "timeout" : "interval"} must be a positive number`);
  }
  return opts;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMain) {
  let opts;
  let target;
  try {
    opts = parseArgs(process.argv.slice(2));
    target = { name: opts.pkg, version: opts.version };
    if (!target.name || !target.version) {
      const pkg = fromPackage(opts.packageFile);
      target = { name: target.name ?? pkg.name, version: target.version ?? pkg.version };
    }
  } catch (e) {
    console.error(`[sync-npmmirror] ${e.message}`);
    process.exit(2);
  }
  if (opts.help) {
    console.log("usage: sync-npmmirror.mjs [--package package.json] [--pkg NAME] [--version V] [--registry URL] [--timeout SECONDS] [--interval SECONDS] [--json]");
    process.exit(0);
  }
  const log = opts.json ? () => {} : (line) => console.log(line);
  const result = await syncAndWait({ ...target, registry: opts.registry, timeoutSec: opts.timeoutSec, intervalSec: opts.intervalSec, log })
    .catch((e) => ({ ok: false, error: e.message }));
  if (opts.json) console.log(JSON.stringify({ ...target, registry: opts.registry, ...result }, null, 2));
  if (!result.ok) {
    if (!opts.json) console.error(`[sync-npmmirror] failed: ${result.error ?? (result.timedOut ? "timed out" : "unknown")}`);
    process.exit(1);
  }
  process.exit(0);
}
