import { scanLeetCodeHistory, fetchLeetCodeDetails } from "./leetcode_history.js";
import { scanCodeforcesHistory, fetchCodeforcesDetails } from "./codeforces_history.js";
import {
  scanCsesHistory, fetchCsesDetails, scanCodeChefHistory, fetchCodeChefDetails, scanHackerRankHistory, fetchHackerRankDetails
} from "./cses_codechef_hr_history.js";
import { scanGfgHistory, fetchGfgDetails } from "./gfg_history.js";
import { call } from "../lib/api.js";
import { refreshMe } from "../lib/account.js";
import { refreshRepo, refreshAll } from "../lib/repo.js";
import { problemKeys, solvedMatcher } from "../lib/problem-keys.js";
import { isContestItem, logEntry, notify } from "../lib/sync.js";
import { PLATFORMS, NEEDS_HANDLE } from "../lib/platforms.js";
import { getSettings, addLog, updatePlatformStats } from "../lib/storage.js";
import { sleep } from "../lib/utils.js";

const IMPORTERS = {
  gfg: { scan: scanGfgHistory, fetch: fetchGfgDetails },
  leetcode: { scan: scanLeetCodeHistory, fetch: fetchLeetCodeDetails },
  codeforces: { scan: scanCodeforcesHistory, fetch: fetchCodeforcesDetails },
  codechef: { scan: scanCodeChefHistory, fetch: fetchCodeChefDetails },
  hackerrank: { scan: scanHackerRankHistory, fetch: fetchHackerRankDetails },
  cses: { scan: scanCsesHistory, fetch: fetchCsesDetails }
};
const ALARM = "import-watchdog";
const ACTIVE = ["scanning", "running", "waiting"];
const GFG_BATCH = 25;
const UPLOAD = 20; // solutions the server puts into one commit
const UPLOAD_BYTES = 4_000_000;
const TEMPORARY = ["OFFLINE", "UNAVAILABLE", "INTERNAL", "RATE_LIMITED"];
const LOCKED = ["PLAN_REQUIRED", "IMPORT_USED"];
const idOf = (item) => problemKeys(item)[0];

/*
 * importJob, importQueue, importFailed and terminal live in chrome.storage.local, so a job
 * survives Chrome stopping the service worker; the watchdog alarm picks it up at `cursor`.
 */
let job = null;
let terminal = [];
let looping = false;
let control = null; // null | "pause" | "cancel"

const set = (o) => chrome.storage.local.set(o);
const save = (patch) => {
  Object.assign(job, patch);
  return set({ importJob: job });
};

function log(tag, text, type = "info") {
  terminal.push({ t: Date.now(), tag, text, type });
  terminal = terminal.slice(-400);
  return set({ terminal });
}
const tagOf = (platform) => (platform === "gfg" ? "gfg-v4" : "history-v3");

async function load() {
  if (job) return;
  const s = await chrome.storage.local.get(["importJob", "terminal"]);
  if (job) return;
  job = s.importJob || { status: "idle" };
  terminal = s.terminal || [];
}

export async function clearTerminal() {
  await load();
  terminal = [];
  await set({ terminal });
}

export async function startImport({ platforms = [], scanOnly = false }) {
  await load();
  if (looping || ACTIVE.includes(job.status) || job.status === "paused") {
    return { ok: false, error: job.status === "paused" ? "A paused import exists. Resume or stop it first." : "An import is already running." };
  }
  const list = platforms.filter((p) => IMPORTERS[p]);
  if (!list.length) return { ok: false, error: "Select at least one platform." };
  const me = await refreshMe();
  if (!me) return { ok: false, error: "Log in first." };
  if (!me.repo) return { ok: false, error: "Connect GitHub and choose a repository in Settings." };

  control = null;
  job = {
    status: "scanning", scanOnly, platforms: list, toScan: [...list],
    scanned: 0, uploaded: 0, skipped: 0, errors: 0, total: 0, cursor: 0,
    current: "", phase: "Starting…", error: "", startedAt: Date.now(), resumeAt: 0, imports: {}, locked: []
  };
  await set({ importJob: job, importQueue: [], importFailed: [] });
  await log("System", `${scanOnly ? "Scan" : "Import"} started: ${list.map((p) => PLATFORMS[p].label).join(", ")}.`);
  run();
  return { ok: true };
}

export async function pauseImport() {
  await load();
  if (job.status === "waiting" && !looping) await save({ status: "paused", phase: "Paused.", resumeAt: 0 });
  else if (ACTIVE.includes(job.status)) control = "pause";
  return { ok: true };
}

export async function cancelImport() {
  await load();
  if (looping) control = "cancel";
  else if (job.status !== "idle") await stop();
  return { ok: true };
}

export async function resumeImport() {
  await load();
  if (job.status !== "paused") return { ok: false, error: "Nothing to resume." };
  control = null;
  await save({ status: "running", phase: "Resuming…", error: "", resumeAt: 0 });
  run();
  return { ok: true };
}

export async function retryFailed() {
  await load();
  const { importFailed = [] } = await chrome.storage.local.get("importFailed");
  if (looping || ACTIVE.includes(job.status) || !importFailed.length) return { ok: false, error: "Nothing to retry." };
  control = null;
  Object.assign(job, { status: "running", toScan: [], cursor: 0, total: importFailed.length, errors: 0, uploaded: 0, skipped: 0, scanned: importFailed.length, scanOnly: false, error: "", resumeAt: 0 });
  await set({ importQueue: importFailed, importFailed: [], importJob: job });
  await log("System", `Retrying ${importFailed.length} failed item(s).`);
  for (const p of new Set(importFailed.map((i) => i.platform))) {
    const items = importFailed.filter((i) => i.platform === p);
    job.imports[p] = (await openImport(p, items, items.some((i) => i.exists))).id;
  }
  await save({ imports: job.imports });
  run();
  return { ok: true };
}

/** Called on worker start and by the watchdog alarm. */
export async function resumeIfNeeded() {
  await load();
  if (!ACTIVE.includes(job.status)) return void chrome.alarms.clear(ALARM);
  if (!looping && job.resumeAt <= Date.now()) run();
}

async function stop() {
  await save({ status: "idle", phase: "Import stopped.", current: "" });
  await log("System", "Import stopped by user.", "warn");
}

async function run() {
  if (looping) return;
  looping = true;
  chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  // An extension API call every 20 s keeps the worker alive while a job is active
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20_000);
  try {
    if (job.toScan.length) await refreshRepo();
    let finished = await scanAll();
    if (finished && !job.scanOnly) finished = await importAll();
    if (job.status === "waiting") return;

    if (!finished) {
      if (control === "cancel") await stop();
      else {
        await save({ status: "paused", phase: `Paused (${job.cursor}/${job.total} processed).`, current: "" });
        await log("System", "Import paused.", "warn");
      }
      return;
    }
    const text = job.scanOnly
      ? `Scan complete: ${job.scanned} solved, ${job.scanned - job.skipped} pending.`
      : `Done. Uploaded ${job.uploaded}, skipped ${job.skipped}, errors ${job.errors}.`;
    if (!job.scanOnly) {
      // A free import with failed items stays open, so they can be retried
      if (!job.errors) await Promise.all(Object.values(job.imports).filter(Boolean).map((id) => call(`/v1/imports/${id}`, { method: "PATCH", body: { status: "done" } }).catch(() => {})));
      await refreshAll().catch((err) => log("System", `Dashboard not refreshed: ${err.message}`, "warn"));
    }
    await save({ status: "completed", phase: text, current: "" });
    await log("System", text, "ok");
    if (!job.scanOnly) notify(`import-${job.startedAt}`, "CodeSync Pro import", text);
  } catch (err) {
    if (err.code === "RATE_LIMIT") return void (await wait(err));
    if (TEMPORARY.includes(err.code) && (job.waits = (job.waits || 0) + 1) <= 10) return void (await wait({ message: err.message, waitMs: 60_000 }));
    // Kept resumable: solving the problem and pressing Resume continues where it stopped
    await save({ status: "paused", phase: err.message, error: err.message, current: "" });
    await log("System", err.message, "err");
  } finally {
    clearInterval(keepAlive);
    looping = false;
    control = null;
    if (!ACTIVE.includes(job.status)) chrome.alarms.clear(ALARM);
  }
}

async function wait(err) {
  const resumeAt = Date.now() + (err.waitMs || 60_000);
  await save({ status: "waiting", resumeAt, phase: `${err.message.split(".")[0]}. Resumes at ${new Date(resumeAt).toLocaleTimeString()}.` });
  await log("System", err.message, "warn");
  chrome.alarms.create("import-resume", { when: resumeAt + 500 });
}

/** Asks the server which of these solutions it wants. On the free plan it fixes the list itself. */
const openImport = (platform, items, overwrite = false) => call("/v1/imports", {
  method: "POST",
  body: { platform, overwrite, items: items.map((i) => ({ id: idOf(i), slug: i.slug, title: i.title, problemCode: i.problemCode, taskId: i.taskId })) }
});

async function lock(p, message) {
  await log(tagOf(p), `${PLATFORMS[p].label} skipped: ${message}`, "warn");
  await save({ locked: [...job.locked, p] });
}

async function scanAll() {
  const settings = await getSettings();
  const { repoSolved, me } = await chrome.storage.local.get(["repoSolved", "me"]);
  const inRepo = solvedMatcher(repoSolved);
  while (job.toScan.length) {
    if (control) return false;
    const p = job.toScan[0];
    const { label } = PLATFORMS[p];
    const f = settings.features[p];
    const next = () => save({ toScan: job.toScan.slice(1) });
    if (!job.scanOnly && !Object.hasOwn(me.plan.importLimits, p)) {
      await lock(p, "history import for this platform is part of Premium.");
      await next();
      continue;
    }
    if (NEEDS_HANDLE.includes(p) && !settings.handles[p]) {
      await log(tagOf(p), `${label} skipped: add your ${label} handle in Settings.`, "warn");
      await next();
      continue;
    }
    await save({ status: "scanning", phase: `Scanning ${label}…` });
    await log(tagOf(p), `Scanning ${label} history${settings.handles[p] ? ` for @${settings.handles[p]}` : ""}...`);
    try {
      let shown = 0;
      const limited = !job.scanOnly && me.plan.importLimits[p] != null;
      const all = await IMPORTERS[p].scan({
        handle: settings.handles[p],
        limitMax: limited ? me.plan.importLimits[p] : 0,
        onProgress: (phase) => {
          if (control) throw Object.assign(new Error("Stopped"), { stopped: true });
          if (Date.now() - shown < 400) return;
          shown = Date.now();
          save({ phase });
        }
      });
      const wanted = all.filter((i) => f.contest !== false || !isContestItem(i));
      const missing = wanted.filter((i) => !inRepo(i));
      await updatePlatformStats(p, { ...(limited ? {} : { solved: wanted.length, pending: missing.length, scannedAt: Date.now() }), connection: "connected", detail: "" });
      await log(tagOf(p), limited ? `${label}: checking your latest ${wanted.length} solutions (free plan).` : `${label}: found ${wanted.length} solved, ${wanted.length - missing.length} already in repo, ${missing.length} pending.`);

      const overwrite = p === "gfg" && !f.skipExisting;
      let items = overwrite ? wanted.map((i) => ({ ...i, exists: inRepo(i) })) : limited ? wanted : missing;
      const { gfgDifficulty, limitPerPlatform } = settings.importer;
      if (p === "gfg" && gfgDifficulty !== "ALL") items = items.filter((i) => i.difficulty.toLowerCase() === gfgDifficulty.toLowerCase());
      const limit = p === "gfg" ? (f.limitBatch ? GFG_BATCH : 0) : limitPerPlatform;
      if (limit && items.length > limit) {
        await log(tagOf(p), `${label}: taking ${limit} of ${items.length} this run.`);
        items = items.slice(0, limit);
      }
      if (!job.scanOnly && items.length) {
        const { id, needed } = await openImport(p, items, overwrite);
        const ids = new Set(needed);
        items = items.filter((i) => ids.has(idOf(i)));
        const { importQueue = [] } = await chrome.storage.local.get("importQueue");
        await set({ importQueue: [...importQueue, ...items] });
        await save({ total: job.total + items.length, imports: { ...job.imports, [p]: id } });
      }
      job.scanned += wanted.length;
      job.skipped += overwrite && !job.scanOnly ? 0 : job.scanOnly ? wanted.length - missing.length : wanted.length - items.length;
    } catch (err) {
      if (err.stopped) return false;
      if (LOCKED.includes(err.code)) await lock(p, err.message);
      else if (err.code && err.code !== "RATE_LIMIT") throw err; // the server, not the site
      else {
        job.errors += 1;
        await updatePlatformStats(p, { connection: "error", detail: err.message });
        await log(tagOf(p), `${label} scan failed: ${err.message}`, "err");
      }
    }
    await next();
  }
  return true;
}

async function markFailed(item, message) {
  const { importFailed = [] } = await chrome.storage.local.get("importFailed");
  await set({ importFailed: [...importFailed, item] });
  job.errors += 1;
  const name = item.title || item.slug || item.problemCode;
  await addLog({ platform: item.platform, platformLabel: item.platformLabel, title: name, status: "failed", source: "import", error: message });
  await log(tagOf(item.platform), `Failed: '${name}': ${message}`, "err");
}

/** Reads the code of up to 20 items of one platform. Returns null when stopped or told to wait by the site. */
async function readBatch(queue) {
  const batch = [];
  const { platform } = queue[job.cursor];
  let bytes = 0;
  let at = job.cursor;
  let throttled = 0;
  while (at < queue.length && queue[at].platform === platform && batch.length < UPLOAD && bytes < UPLOAD_BYTES) {
    if (control) return null;
    const item = queue[at];
    await save({ status: "running", current: item.title || item.slug || item.problemCode, phase: `Reading ${item.platformLabel} ${at + 1} of ${queue.length}…` });
    try {
      const submission = await IMPORTERS[platform].fetch(item);
      bytes += JSON.stringify(submission).length;
      batch.push({ item, id: idOf(item), submission });
      throttled = 0;
    } catch (err) {
      if (err.code === "RATE_LIMIT" && ++throttled <= 6) {
        if ((err.waitMs || 0) > 30_000) {
          await wait(err); // the alarm reads this batch again
          return null;
        }
        await log(tagOf(platform), `${err.message} Waiting ${Math.ceil((err.waitMs || 30_000) / 1000)}s.`, "warn");
        await sleep(err.waitMs || 30_000);
        continue;
      }
      batch.push({ item, error: err.message });
      await sleep(600);
    }
    at++;
  }
  return { batch, end: at };
}

async function importAll() {
  const { importQueue = [] } = await chrome.storage.local.get("importQueue");
  while (job.cursor < importQueue.length) {
    if (control) return false;
    const read = await readBatch(importQueue);
    if (!read) return false;
    const { batch, end } = read;
    const { platform, platformLabel } = importQueue[job.cursor];
    const good = batch.filter((b) => b.submission);
    let jobs = [];
    if (good.length) {
      await save({ phase: `Pushing ${good.length} ${platformLabel} solution${good.length === 1 ? "" : "s"}…` });
      ({ jobs } = await call(`/v1/imports/${job.imports[platform]}/items`, {
        method: "POST", body: { overwrite: good.some((b) => b.item.exists), items: good.map(({ id, submission }) => ({ id, submission })) }
      }));
      // GitHub can be slow or limiting; the server keeps trying
      for (let i = 0; i < 60 && jobs.some((j) => ["queued", "running", "retry"].includes(j.status)); i++) {
        if (control) return false;
        await save({ phase: `Waiting for GitHub: ${jobs.find((j) => j.error)?.error || platformLabel}` });
        await sleep(5000);
        const ids = new Map(jobs.map((j) => [j.id, j.submissionId]));
        const now = await call("/v1/submissions/status", { method: "POST", body: { ids: [...ids.keys()] } });
        jobs = now.jobs.map((j) => ({ ...j, submissionId: ids.get(j.id) }));
      }
    }
    const byId = new Map(jobs.map((j) => [j.submissionId, j]));
    const lost = jobs.find((j) => ["GITHUB_DISCONNECTED", "REPO_NOT_FOUND"].includes(j.errorCode));
    if (lost) throw new Error(lost.error);
    for (const b of batch) {
      const r = byId.get(b.id);
      const title = b.submission?.title || b.item.title;
      if (r?.status === "done") {
        job.uploaded += 1;
        await addLog(logEntry(b.submission, r, "import"));
        await log(tagOf(platform), `Pushed: '${title}'${r.sha ? ` -> sha: ${r.sha.slice(0, 7)}` : ""}`, "ok");
      } else if (r?.status === "unchanged") {
        job.skipped += 1;
        await log(tagOf(platform), `Already in repo: '${title}'`, "skip");
      } else await markFailed(b.item, b.error || r?.error || "The server did not finish this one.");
      if (!b.item.exists) await updatePlatformStats(platform, (s) => ({ lastSyncedAt: Date.now(), pending: Math.max(0, (s.pending || 0) - 1) }));
    }
    await save({ cursor: end, waits: 0 });
  }
  return true;
}
