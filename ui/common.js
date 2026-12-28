import { PLATFORMS } from "../lib/platforms.js";

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Element builder. Text always goes through text nodes, so scraped titles can never inject markup. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(9).filter((c) => c != null && c !== false));
  return el;
}

const PATHS = {
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z",
  link: "M9 15l6-6M10.5 6.5l1.8-1.8a4.6 4.6 0 0 1 6.5 6.5L17 13M13.5 17.5l-1.8 1.8a4.6 4.6 0 0 1-6.5-6.5L7 11",
  upload: "M12 16V4M7 9l5-5 5 5M4 16v4h16v-4",
  download: "M12 4v12M7 11l5 5 5-5M4 20h16",
  file: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  list: "M9 6h11M9 12h11M9 18h11M4 6l1 1 1.6-2M4 12l1 1 1.6-2M4 18l1 1 1.6-2",
  star: "m12 4 2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z",
  play: "M4 5h16v14H4zM10 9l5 3-5 3z",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4",
  mail: "M3 6h18v12H3zM3.5 7l8.5 6 8.5-6",
  gear: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  sync: "M20 5v5h-5M4 19v-5h5M19 10a7.5 7.5 0 0 0-13-3M5 14a7.5 7.5 0 0 0 13 3",
  check: "m5 12.5 4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5",
  filter: "M4 5h16l-6 7.5V19l-4-2v-4.5z",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  terminal: "M3 5h18v14H3zM7 9.5l3 2.5-3 2.5M12.5 15H16",
  branch: "M7 4v16M7 15c0-4 10-3 10-8M17 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2",
  out: "M8 16 17 7M9 7h8v8",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  repo: "M6 3h13v18H7a2 2 0 0 1-2-2V4.5M5 18a2 2 0 0 1 2-2h12"
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "i");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}
export const fillIcons = (root = document) => $$("[data-i]", root).forEach((el) => {
  el.prepend(icon(el.dataset.i));
  delete el.dataset.i;
});

/** The same bundled logo everywhere; CSES has no public icon, so it gets its wordmark as text. */
export function logo(id, big = false) {
  const cls = `logo${big ? " big" : ""}`;
  if (id in PLATFORMS && id !== "cses") return h("span", { class: cls }, h("img", { src: chrome.runtime.getURL(`icons/platforms/${id}.svg`), alt: "" }));
  return h("span", { class: `${cls} text ${id}`, "aria-hidden": "true" }, id === "cses" ? "CS" : "</>");
}

export async function send(type, data = {}) {
  const res = await chrome.runtime.sendMessage({ type, ...data });
  if (!res) throw new Error("The extension did not answer. Reload it from chrome://extensions.");
  if (!res.ok) throw Object.assign(new Error(res.error || "Something went wrong."), { code: res.code });
  return res;
}

let toastTimer;
export function toast(text, isError = false) {
  $(".toast")?.remove();
  document.body.append(h("div", { class: `toast${isError ? " err" : ""}`, role: isError ? "alert" : "status" }, text));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $(".toast")?.remove(), isError ? 7000 : 3500);
}

/** Disables the button while its action runs and reports errors. */
export async function busy(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    return await fn();
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

export function ago(t) {
  if (!t) return "never";
  const s = Math.max(0, (Date.now() - new Date(t)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 172800) return "yesterday";
  if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
export const num = (n) => Number(n || 0).toLocaleString("en-US");
export const plural = (n, word) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;

const KEYS = ["session", "me", "sessionEnded", "update", "oldTokenRemoved", "codesync_settings", "codesync_token", "repoData", "repoSummary", "repoSolved", "sheetMarks", "sheetBackup", "pendingUpdates", "streak", "platformStats", "leetcodeRank", "syncLogs", "retryQueue", "importJob", "importFailed", "terminal"];
export async function readState() {
  const s = await chrome.storage.local.get(KEYS);
  const { getSettings } = await import("../lib/storage.js");
  const settings = await getSettings();
  const me = s.me || null;
  const [owner = "", repo = ""] = (me?.repo?.fullName || "").split("/");
  Object.assign(settings, { owner, repo, branch: me?.repo?.branch || "main" });
  const summary = s.repoSummary || null;
  const platforms = {};
  for (const id of Object.keys(PLATFORMS)) {
    const st = s.platformStats?.[id] || {};
    const synced = summary?.byPlatform[id] || 0;
    const queued = (s.retryQueue || []).filter((q) => String(q.payload?.platform).toLowerCase() === id).length;
    platforms[id] = {
      ...st, synced,
      solved: st.scannedAt ? Math.max(st.solved, synced) : null,
      pending: (st.pending || 0) + queued
    };
  }
  return {
    settings, platforms, summary, me,
    loggedIn: Boolean(s.session && me),
    ended: s.sessionEnded || "",
    fromV5: Boolean(s.codesync_token),
    oldTokenRemoved: Boolean(s.oldTokenRemoved),
    update: s.update || null,
    account: me?.github || null,
    repo: s.repoData || null,
    streak: liveStreak(s.streak),
    solvedDirs: s.repoSolved || null,
    marks: s.sheetMarks || {},
    backup: s.sheetBackup || {},
    updates: s.pendingUpdates || [],
    rank: s.leetcodeRank || null,
    logs: s.syncLogs || [],
    queue: s.retryQueue || [],
    job: s.importJob || { status: "idle" },
    failedCount: (s.importFailed || []).length,
    terminal: s.terminal || [],
    configured: Boolean(s.session && me?.repo)
  };
}

function liveStreak(s) {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const ok = s?.lastSyncDate && [new Date(), y].some((d) => d.toLocaleDateString("en-CA") === s.lastSyncDate);
  return { current: ok ? s.current : 0, max: s?.max || 0 };
}

/** Re-renders on storage changes, at most once per frame. */
export function onState(render) {
  let queued = false;
  const run = () => {
    if (queued) return;
    queued = true;
    setTimeout(async () => { queued = false; render(await readState()); }, 30);
  };
  chrome.storage.onChanged.addListener((c, area) => area === "local" && KEYS.some((k) => k in c) && run());
  run();
}

export function avatar(account, size) {
  const el = h("span", { class: "avatar", style: `width:${size}px;height:${size}px;font-size:${size * 0.36}px` });
  if (account?.avatarUrl) el.append(h("img", { src: account.avatarUrl, alt: "" }));
  else el.append((account?.login || "?").slice(0, 2).toUpperCase());
  return el;
}

export const autoSync = (s) => (!s.configured ? ["SETUP NEEDED", "amber"] : s.settings.rules.autoPush ? ["ACTIVE", "green"] : ["PAUSED", "amber"]);
export const isActive = (job) => ["scanning", "running", "waiting"].includes(job.status);
export const progress = (job) => (job.status === "completed" ? 100 : job.total ? Math.round((job.cursor / job.total) * 100) : 0);
