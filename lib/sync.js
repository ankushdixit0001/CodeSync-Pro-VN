import { resolveLeetCodeSubmission } from "../adapters/leetcode.js";
import { resolveCodeforcesSubmission } from "../adapters/codeforces.js";
import { resolveGfgSubmission, resolveHackerRankSubmission, resolveCsesSubmission } from "../adapters/gfg_hackerrank_cses.js";
import { resolveCodeChefSubmission } from "../adapters/codechef.js";
import { call } from "./api.js";
import { dropOldToken, refreshMe } from "./account.js";
import { refreshRepo } from "./repo.js";
import { PLATFORMS, RANKS, platformId } from "./platforms.js";
import { extFromLanguage, displayLanguage, sanitizeSegment } from "./utils.js";
import * as store from "./storage.js";

const RESOLVERS = {
  leetcode: resolveLeetCodeSubmission,
  codeforces: resolveCodeforcesSubmission,
  gfg: resolveGfgSubmission,
  hackerrank: resolveHackerRankSubmission,
  cses: resolveCsesSubmission,
  codechef: resolveCodeChefSubmission
};
const MAX_ATTEMPTS = 8;
const CONTEST_TYPES = ["CONTESTANT", "OUT_OF_COMPETITION", "VIRTUAL"];
const MIN = 60_000;

export function isContestItem(sub) {
  if (sub.platform === "codeforces") return CONTEST_TYPES.includes(String(sub.participantType).toUpperCase());
  if (sub.platform === "codechef") return Boolean(sub.contestCode) && String(sub.contestCode).toLowerCase() !== "practice";
  return false;
}

export const logEntry = (sub, job, source) => ({
  platform: sub.platform, platformLabel: sub.platformLabel, title: sub.title, url: sub.url || "",
  difficulty: job.meta?.difficulty || "", language: job.meta?.language || sub.languageDisplay || "", complexity: job.meta?.complexity || "",
  status: "synced", source, sha: job.sha || "", commitUrl: job.url || ""
});

export function notify(id, title, message) {
  chrome.notifications.create(id, { type: "basic", iconUrl: chrome.runtime.getURL("icons/icon128.png"), title, message });
}

export function badge(ok) {
  chrome.action.setBadgeText({ text: ok ? "✓" : "!" });
  chrome.action.setBadgeBackgroundColor({ color: ok ? "#16a34a" : "#dc2626" });
  if (ok) setTimeout(() => chrome.action.setBadgeText({ text: "" }), 4000);
}

async function resolveRaw(payload, settings, at) {
  const id = platformId(payload.platform);
  if (!id) throw Object.assign(new Error(`Unsupported platform: ${payload.platform || "unknown"}`), { permanent: true });
  // The Codeforces page does not know the handle; with it the adapter can read rating, tags and verdict
  const handle = payload.handle || settings.handles[id] || undefined;
  const sub = await RESOLVERS[id]({ ...payload, platform: id, handle });
  // These two sites give no submission ID; the time of capture keeps it the same when it is sent again
  if (id === "gfg" || id === "hackerrank") sub.submissionId = `${sub.slug}-${at}`;
  return sub;
}

/** Old manual entry (offline practice or a site without an adapter). */
function resolveManual(p, itemId) {
  const label = String(p.platform || "Manual").trim();
  const id = platformId(label);
  const ext = String(p.ext || extFromLanguage(p.language)).replace(/^\./, "");
  const difficulty = ["Easy", "Medium", "Hard"].includes(p.difficulty) ? p.difficulty : "Unrated";
  const folder = id ? PLATFORMS[id].folder : sanitizeSegment(label).toLowerCase();
  return {
    platform: id || "other",
    platformLabel: id ? PLATFORMS[id].label : label,
    submissionId: `manual-${itemId}`,
    title: String(p.title || "").trim(),
    difficulty,
    folderPath: `${folder}/${difficulty.toLowerCase()}/${sanitizeSegment(p.title)}`,
    ext,
    language: p.language,
    languageDisplay: displayLanguage(p.language, ext),
    url: p.url || "",
    tags: p.tags || [],
    descriptionMd: p.description || "",
    code: p.code
  };
}

/** Returns the reply shape content/shared_witness.js expects. */
export async function handleAccepted(payload, kind = "auto") {
  const settings = await store.getSettings();
  const id = platformId(payload?.platform);

  if (kind === "auto") {
    if (!settings.rules.autoPush) return { ok: false, skipped: true, reason: "Auto-push is off." };
    if (settings.features[id]?.auto === false || settings.features[id]?.solved === false) {
      return { ok: false, skipped: true, reason: "Auto-sync is off for this platform." };
    }
  } else if (!payload?.title?.trim() || !payload?.code?.trim() || !payload?.language?.trim()) {
    return { ok: false, error: "Title, language and code are required." };
  }

  // Written to disk before the push: if the worker is stopped midway, the alarm finishes the job.
  const item = { id: crypto.randomUUID(), kind, payload, attempts: 0, nextRetryAt: Date.now() + 120_000, at: Date.now() };
  await store.updateQueue((q) => [...q, item].slice(-1000));
  return runQueued(item);
}

const inFlight = new Set();
const patchItem = (id, patch) => store.updateQueue((q) => q.map((i) => (i.id === id ? { ...i, ...patch } : i)));
const dropItem = (id) => store.updateQueue((q) => q.filter((i) => i.id !== id));

/** The server has a final answer for this submission. */
async function finish(item, sub, job) {
  if (job.status === "changed") {
    const id = `${sub.platform}|${sub.folderPath}|${sub.ext}`;
    // The solution on GitHub is only replaced when the user says so
    await store.setUpdates((list) => [{ id, sub, at: Date.now() }, ...list.filter((u) => u.id !== id)]);
    await dropItem(item.id);
    return { ok: true, deduplicated: true, updateAvailable: true, title: sub.title };
  }
  await dropItem(item.id);
  if (job.status === "unchanged") return { ok: true, deduplicated: true, title: sub.title };
  await store.addLog(logEntry(sub, job, item.kind));
  await store.updatePlatformStats(sub.platform, { lastSyncedAt: Date.now(), ...(item.kind === "auto" ? { connection: "connected", detail: "" } : {}) });
  badge(true);
  afterPush();
  return { ok: true, title: sub.title, commitUrl: job.url };
}

/** Counts, streak and milestone follow the push; the user does not wait for them. */
async function afterPush() {
  try {
    await dropOldToken();
    const before = (await chrome.storage.local.get("repoSummary")).repoSummary?.total;
    await Promise.all([refreshRepo(), refreshMe()]);
    const after = (await chrome.storage.local.get("repoSummary")).repoSummary?.total || 0;
    const rank = before != null && RANKS.find((r) => r.min > 0 && before < r.min && after >= r.min);
    if (rank) notify(`milestone-${rank.min}`, "CodeSync Pro milestone!", `You crossed ${rank.min} problems. ${rank.emoji} Rank unlocked: ${rank.rank}.`);
  } catch (err) {
    console.warn("[CodeSync Pro] refresh after push:", err.message);
  }
}

async function runQueued(item) {
  if (inFlight.has(item.id)) return { ok: false, skipped: true };
  inFlight.add(item.id);
  const title = item.payload?.title || item.payload?.problemName || item.payload?.slug || item.payload?.problemCode || item.payload?.name || "submission";
  let sub = item.sub || null;
  try {
    if (!sub) {
      const settings = await store.getSettings();
      sub = item.kind === "manual" ? resolveManual(item.payload, item.id) : await resolveRaw(item.payload, settings, item.at);
      const f = settings.features[sub.platform] || {};
      if (item.kind === "auto" && f.contest === false && isContestItem(sub)) {
        await dropItem(item.id);
        return { ok: false, skipped: true, reason: "Contest submissions are off for this platform." };
      }
      // Kept with the queue item: sending it again must not depend on the site any more
      await patchItem(item.id, { sub });
    }
    const { job } = await call("/v1/submissions", { method: "POST", body: { submission: sub, overwrite: Boolean(item.overwrite) } });
    if (["done", "unchanged", "changed"].includes(job.status)) return await finish(item, sub, job);
    if (job.status === "failed") throw Object.assign(new Error(job.error || "GitHub did not accept the push."), { code: job.errorCode, server: true });
    // Accepted by the server, which is still trying; asking again returns the same job
    await patchItem(item.id, { state: "sent", lastError: job.error || "The server is pushing this.", nextRetryAt: Date.now() + MIN });
    return { ok: false, queued: true, error: job.error || "GitHub is slow" };
  } catch (err) {
    if (err.code === "DAILY_LIMIT") {
      await patchItem(item.id, { state: "limit", lastError: err.message, resetAt: err.resetAt, nextRetryAt: Number.MAX_SAFE_INTEGER });
      refreshMe().catch(() => {});
      return { ok: false, limited: true, queued: true, title: sub.title, error: err.message };
    }
    // The site no longer has the submission, or it was never accepted: nothing to send
    const judging = Boolean(err.retryable) && Date.now() - item.at < 48 * 60 * MIN;
    const external = sub || judging;
    const attempts = item.attempts + (external ? 0 : 1);
    if (err.code === "INVALID" || err.permanent || /verdict is|was not accepted/i.test(err.message) || attempts >= MAX_ATTEMPTS) {
      await dropItem(item.id);
      const id = platformId(item.payload?.platform);
      await store.addLog({ platform: id || "other", platformLabel: PLATFORMS[id]?.label || item.payload?.platform, title: sub?.title || title, status: "failed", source: item.kind, error: err.message });
      badge(false);
      return { ok: false, error: err.message };
    }
    const delay = judging ? 2 * MIN : err.server ? 30 * MIN : external ? 5 * MIN : Math.min(MIN * 2 ** (attempts - 1), 60 * MIN);
    await patchItem(item.id, { attempts, state: "waiting", lastError: err.message, nextRetryAt: Date.now() + delay });
    if (!err.retryable && !item.lastError) {
      badge(false);
      notify("sync-queued", "CodeSync Pro: saved for later", `"${sub?.title || title}": ${err.message}`);
    }
    return { ok: false, queued: true, error: err.message, code: err.code };
  } finally {
    inFlight.delete(item.id);
  }
}

export async function processRetryQueue(force = false) {
  let pushed = 0;
  const full = new Set(); // platforms that hit the daily limit during this run
  for (const item of await store.getQueue()) {
    if ((!force && item.nextRetryAt > Date.now()) || full.has(item.sub?.platform)) continue;
    const r = await runQueued(item);
    if (r.ok) pushed++;
    if (r.limited) full.add(item.sub?.platform);
    if (["OFFLINE", "LOGIN_REQUIRED"].includes(r.code)) break;
  }
  return { pushed, remaining: (await store.getQueue()).length };
}
export async function pushItem({ id }) {
  const item = (await store.getQueue()).find((i) => i.id === id);
  if (!item) throw new Error("This submission is no longer waiting.");
  const r = await runQueued(item);
  if (!r.ok && !r.skipped) throw new Error(r.error);
  return { title: r.title };
}
export const discardItem = ({ id }) => dropItem(id);

/** After an upgrade the submissions held back by the daily limit go out. */
export async function releaseLimited() {
  await store.updateQueue((q) => q.map((i) => (i.state === "limit" ? { ...i, state: "waiting", nextRetryAt: 0 } : i)));
  processRetryQueue();
}

/** Pushes a waiting solution over the one on GitHub. The old code stays in the git history. */
export async function applyUpdate({ id }) {
  const u = (await store.getUpdates()).find((x) => x.id === id);
  if (!u) throw new Error("This update is no longer waiting.");
  const item = { id: crypto.randomUUID(), kind: "update", payload: { platform: u.sub.platform, title: u.sub.title }, sub: u.sub, overwrite: true, attempts: 0, nextRetryAt: Date.now() + 2 * MIN, at: Date.now() };
  await store.updateQueue((q) => [...q, item]);
  await discardUpdate({ id });
  const r = await runQueued(item);
  if (!r.ok) throw new Error(`${r.error} It is saved and waits in the list below.`);
  return { title: u.sub.title };
}
export const discardUpdate = ({ id }) => store.setUpdates((list) => list.filter((u) => u.id !== id));
