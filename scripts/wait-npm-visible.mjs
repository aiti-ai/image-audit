#!/usr/bin/env node
// wait-npm-visible.mjs - block until a published npm version is actually readable.
//
// `npm publish` succeeding only means the upload was accepted: the version can
// stay 404 for minutes while the registry processes it. Anything that installs
// the version right after publishing must wait for the real condition instead
// of sleeping a fixed time.
//
// Usage:
//   node scripts/wait-npm-visible.mjs --spec @aiti-ai/image-audit@0.1.0
//   node scripts/wait-npm-visible.mjs --package package.json --timeout 600
//   node scripts/wait-npm-visible.mjs --spec @aiti-ai/image-audit --registry https://registry.npmmirror.com --once
//
// Exit codes: 0 = visible, 1 = timed out / not visible (--once), 2 = usage.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const DEFAULT_REGISTRY = "https://registry.npmjs.org";
export const DEFAULT_TIMEOUT_SEC = 1800;
// Backoff in seconds; the last value repeats. Short first so a fast publish
// moves on in seconds, wide later so a slow one does not hammer the registry.
const BACKOFF_SECONDS = [5, 10, 15, 30, 30, 60, 120, 180];

/** "@scope/name@1.2.3" -> { name, version }; a bare name leaves version "". */
export function parseSpec(raw) {
  const s = String(raw ?? "").trim();
  if (!s) throw new Error("empty spec");
  const at = s.lastIndexOf("@");
  if (at > 0) return { raw: s, name: s.slice(0, at), version: s.slice(at + 1) };
  return { raw: s, name: s, version: "" };
}

/** Registry path segment: keep "@", encode the slash. */
export function packagePath(name) {
  return name.replace(/\//g, "%2f");
}

export function registryUrl(registry, name) {
  return `${registry.replace(/\/+$/, "")}/${packagePath(name)}`;
}

export function nextDelayMs(attempt) {
  return BACKOFF_SECONDS[Math.min(attempt, BACKOFF_SECONDS.length - 1)] * 1000;
}

/** Read name+version from a package.json and return one spec string. */
export function specFromPackage(file) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  if (!pkg.name || !pkg.version) throw new Error(`${file} needs name and version`);
  return `${pkg.name}@${pkg.version}`;
}

function guessTarballUrl(registry, name, version) {
  const base = name.includes("/") ? name.slice(name.indexOf("/") + 1) : name;
  return `${registry.replace(/\/+$/, "")}/${packagePath(name)}/-/${base}-${version}.tgz`;
}

async function getJson(fetchImpl, url) {
  const res = await fetchImpl(url, { headers: { accept: "application/json" }, cache: "no-store" });
  if (res.status === 404) return { state: "missing" };
  if (res.status === 401 || res.status === 403) return { state: "denied", status: res.status };
  if (!res.ok) return { state: "error", status: res.status };
  try {
    return { state: "ok", body: await res.json() };
  } catch {
    return { state: "error", detail: "invalid JSON" };
  }
}

async function headOk(fetchImpl, url) {
  const res = await fetchImpl(url, { method: "HEAD", cache: "no-store" });
  if (res.status === 200 || res.status === 206) return { state: "ok" };
  if (res.status === 404) return { state: "missing" };
  if (res.status === 401 || res.status === 403) return { state: "denied", status: res.status };
  return { state: "error", status: res.status };
}

/**
 * Probe one spec: the version document must exist and its tarball must be
 * fetchable. A spec without a version is resolved through dist-tags.
 */
export async function probeSpec(fetchImpl, registry, spec) {
  let version = spec.version;
  if (!version || version === "latest" || version === "next") {
    const tags = await getJson(fetchImpl, `${registry.replace(/\/+$/, "")}/-/package/${packagePath(spec.name)}/dist-tags`);
    if (tags.state !== "ok") return { spec, ok: false, reason: `dist-tags ${tags.state}${tags.status ? ` ${tags.status}` : ""}` };
    version = tags.body?.[spec.version || "latest"];
    if (!version) return { spec, ok: false, reason: `no ${spec.version || "latest"} dist-tag` };
  }

  const doc = await getJson(fetchImpl, `${registryUrl(registry, spec.name)}/${encodeURIComponent(version)}`);
  if (doc.state !== "ok") return { spec, ok: false, reason: `version document ${doc.state}${doc.status ? ` ${doc.status}` : ""}` };
  if (doc.body?.version !== version) {
    return { spec, ok: false, reason: `version mismatch (${doc.body?.version ?? "none"} != ${version})` };
  }

  const tarball = typeof doc.body?.dist?.tarball === "string" && doc.body.dist.tarball
    ? doc.body.dist.tarball
    : guessTarballUrl(registry, spec.name, version);
  const tar = await headOk(fetchImpl, tarball);
  if (tar.state !== "ok") return { spec, ok: false, reason: `tarball ${tar.state}${tar.status ? ` ${tar.status}` : ""}` };
  return { spec, ok: true, resolvedVersion: version };
}

/** Wait until every spec is visible or the deadline passes (injectable clock/fetch for tests). */
export async function waitForVisible(specs, options = {}) {
  const registry = options.registry || DEFAULT_REGISTRY;
  const timeoutSec = options.timeoutSec ?? DEFAULT_TIMEOUT_SEC;
  const once = options.once === true;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const sleep = options.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = options.now || (() => Date.now());
  const log = options.log || (() => {});
  if (!fetchImpl) throw new Error("no fetch implementation available (Node 18+ required)");

  const start = now();
  const deadline = start + timeoutSec * 1000;
  for (let attempt = 0; ; attempt += 1) {
    const results = await Promise.all(
      specs.map((s) => probeSpec(fetchImpl, registry, s).catch((e) => ({ spec: s, ok: false, reason: `probe error: ${e.message}` }))),
    );
    const pending = results.filter((r) => !r.ok);
    if (pending.length === 0) {
      log(`[wait-npm-visible] visible after ${Math.round((now() - start) / 1000)}s: ${results.map((r) => `${r.spec.raw} -> ${r.resolvedVersion}`).join(", ")}`);
      return { ok: true, results, elapsedMs: now() - start };
    }
    if (once) return { ok: false, results, elapsedMs: now() - start };
    const elapsed = now() - start;
    if (elapsed >= timeoutSec * 1000) {
      log(`[wait-npm-visible] timed out after ${Math.round(elapsed / 1000)}s: ${pending.map((p) => `${p.spec.raw} (${p.reason})`).join(", ")}`);
      return { ok: false, results, timedOut: true, elapsedMs: elapsed };
    }
    const delay = Math.min(nextDelayMs(attempt), Math.max(0, deadline - now()));
    log(`[wait-npm-visible] t=${Math.round(elapsed / 1000)}s pending: ${pending.map((p) => `${p.spec.raw} (${p.reason})`).join(", ")} - retry in ${Math.round(delay / 1000)}s`);
    if (delay > 0) await sleep(delay);
  }
}

// ---- CLI ----

export function parseArgs(argv) {
  const opts = { specs: [], packages: [], registry: DEFAULT_REGISTRY, timeoutSec: DEFAULT_TIMEOUT_SEC, once: false, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const value = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      i += 1;
      return v;
    };
    if (a === "--spec") opts.specs.push(value());
    else if (a === "--package") opts.packages.push(value());
    else if (a === "--registry") opts.registry = value();
    else if (a === "--timeout") opts.timeoutSec = Number(value());
    else if (a === "--once") opts.once = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!Number.isFinite(opts.timeoutSec) || opts.timeoutSec <= 0) throw new Error("--timeout must be a positive number of seconds");
  return opts;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
    for (const file of opts.packages) opts.specs.push(specFromPackage(file));
  } catch (e) {
    console.error(`[wait-npm-visible] ${e.message}`);
    process.exit(2);
  }
  if (opts.help) {
    console.log("usage: wait-npm-visible.mjs (--spec <name[@version]> | --package package.json)... [--registry URL] [--timeout SECONDS] [--once] [--json]");
    process.exit(0);
  }
  if (!opts.specs.length) {
    console.error("[wait-npm-visible] at least one --spec or --package is required");
    process.exit(2);
  }
  const specs = opts.specs.map(parseSpec);
  const log = opts.json ? () => {} : (line) => console.log(line);
  const result = await waitForVisible(specs, { registry: opts.registry, timeoutSec: opts.timeoutSec, once: opts.once, log })
    .catch((e) => ({ ok: false, error: e.message, results: [] }));
  if (opts.json) {
    console.log(JSON.stringify({
      ok: result.ok,
      timedOut: result.timedOut === true,
      registry: opts.registry,
      elapsedMs: result.elapsedMs ?? 0,
      specs: (result.results || []).map((r) => ({ spec: r.spec?.raw, ok: r.ok, reason: r.reason ?? null, resolvedVersion: r.resolvedVersion ?? null })),
    }, null, 2));
  }
  if (!result.ok) {
    if (!opts.json) for (const r of result.results || []) if (!r.ok) console.error(`[wait-npm-visible] not visible: ${r.spec.raw}: ${r.reason}`);
    process.exit(1);
  }
  process.exit(0);
}
