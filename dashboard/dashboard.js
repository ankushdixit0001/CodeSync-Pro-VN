import {
  $, $$, h, icon, fillIcons, logo, send, toast, busy, ago, num, plural, readState, onState, avatar, autoSync, isActive, progress
} from "../ui/common.js";
import { PLATFORMS, PLATFORM_IDS, HISTORY_PLATFORMS, NEEDS_HANDLE, rankFor } from "../lib/platforms.js";

import { renderSheets } from "./sheets.js";
import { openCard } from "./card.js";
import { renderLogin, resetLogin } from "./login.js";
import { renderPremium } from "./premium.js";
import { renderAccount, resetAccount } from "./account.js";
import { API_URL } from "../lib/config.js";

const VERSION = `v${chrome.runtime.getManifest().version}`;
const TABS = ["dashboard", "platforms", "importer", "logs", "sheets", "premium", "settings"];
const DIFF = { Easy: "green", Medium: "amber", Hard: "purple", Unrated: "" };
const NAME = (id) => ({ gfg: "GeeksforGeeks", cses: "CSES Problem Set" })[id] || PLATFORMS[id].label;
const FEATURES = {
  leetcode: { auto: "Auto-sync on submission", readme: "Generate problem README", complexity: "Include complexity tags" },
  gfg: { complexity: "Extract time & space complexity", skipExisting: "Skip existing on GitHub" },
  codeforces: { contest: "Sync contest submissions", tags: "Format problem tags", editor: "Code editor on problem pages" },
  codechef: { contest: "Sync practice & contest", difficulty: "Save difficulty tag" },
  hackerrank: { description: "Extract problem description" },
  cses: { solved: "Sync solved problems" }
};
const CONN = {
  connected: ["Connected", "green"], signedout: ["Signed out", "amber"], setup: ["Setup needed", "amber"], error: ["Error", "red"]
};

let S; // latest state
let tab = "dashboard";
let heatDays = 365;
const logView = { platform: "all", filter: "all", q: "", page: 1 };
const PAGE = 10;

const connOf = (id) => {
  const p = S.platforms[id];
  if (NEEDS_HANDLE.includes(id) && !S.settings.handles[id]) return CONN.setup;
  return CONN[p.connection] || ["Not checked", ""];
};
const saveSettings = (patch) => send("SAVE_SETTINGS", { patch }).catch((e) => toast(e.message, true));
const difficulty = (d) => (d ? h("span", { class: `pill ${DIFF[d] ?? ""}` }, d) : "—");
const problemLink = (l) => (l.url ? h("a", { href: l.url, target: "_blank", rel: "noreferrer", style: "color:inherit;text-decoration:none" }, l.title) : l.title);
const status = (l) =>
  l.status === "synced"
    ? h("span", { class: "ok" }, icon("check"), "Synced")
    : h("span", { class: "bad", title: l.error || "" }, "Failed");
const sha = (l) => (l.sha ? h("a", { class: "sha", href: l.commitUrl, target: "_blank", rel: "noreferrer" }, l.sha.slice(0, 7)) : "—");

// ---------- shell ----------

/** The most urgent thing first; the link opens the tab that deals with it. */
function renderLive() {
  const connected = PLATFORM_IDS.filter((id) => connOf(id)[0] === "Connected").length;
  const failed = S.logs.filter((l) => l.status === "failed" && Date.now() - l.at < 864e5).length;
  const [color, text, hash] =
    !S.loggedIn ? ["amber", "Logged out", ""]
    : !S.configured ? ["amber", "GitHub setup needed", "settings"]
    : isActive(S.job) ? ["indigo", S.job.status === "scanning" ? "Scanning platforms" : `Import running: ${progress(S.job)}%`, "importer"]
    : S.queue.length ? ["amber", `${plural(S.queue.length, "submission")} waiting`, "logs"]
    : S.updates.length ? ["indigo", `${plural(S.updates.length, "solution")} waiting for your approval`, "logs"]
    : failed ? ["red", `${num(failed)} push${failed === 1 ? "" : "es"} failed in the last 24 hours`, "logs"]
    : !S.settings.rules.autoPush ? ["amber", "Auto-push is off", "settings"]
    : ["green", "All systems synced", "logs"];
  const live = $("#live");
  live.className = `live ${color}`;
  live.href = `#${hash}`;
  live.replaceChildren(h("span", { class: "dot" }), text, h("span", { class: "muted" }, ` • ${connected} of 6 platforms connected`));
}

/** Above every tab: a new version, and the one-time note about the old GitHub token. */
function renderNotices() {
  const u = S.update;
  const note = (cls, ...kids) => h("div", { class: `notice ${cls}`, role: "status" }, ...kids);
  $("#notices").replaceChildren(...[
    u ? note("new", h("div", { class: "grow" }, h("b", {}, `Version ${u.version} is available. `), u.notes, h("small", {}, "1. Download. 2. Extract the ZIP over your current codesync-pro-v6 folder and replace the files. 3. Press Reload.")),
      h("a", { class: "btn primary small", href: u.url }, "Download ZIP", icon("download")),
      h("button", { class: "btn small", type: "button", onclick: () => (dirty && !confirm("Unsaved settings will be lost. Reload?")) || chrome.runtime.reload() }, "Reload", icon("sync"))) : null,
    S.oldTokenRemoved ? note("", h("div", { class: "grow" }, "The GitHub token of version 5 was removed from this browser. Delete it on GitHub too, because it is no longer needed."),
      h("a", { class: "btn small", href: "https://github.com/settings/tokens", target: "_blank", rel: "noreferrer" }, "Open GitHub Tokens", icon("out")),
      h("button", { class: "btn small", type: "button", onclick: () => chrome.storage.local.remove("oldTokenRemoved") }, "Done")) : null
  ].filter(Boolean));
}

/** Slides the highlight under the active tab. */
function moveSlider(animate = false) {
  const link = $("nav a[aria-current]");
  const bar = $(".slider");
  if (!link || !link.offsetWidth) return;
  const to = `${link.offsetLeft}|${link.offsetWidth}`;
  if (bar.dataset.to === to) return;
  bar.classList.toggle("go", animate);
  bar.dataset.to = to;
  bar.style.width = `${link.offsetWidth}px`;
  bar.style.transform = `translateX(${link.offsetLeft}px)`;
}

function renderShell() {
  const [text, color] = autoSync(S);
  $("#auto").className = `pill ${color}`;
  $("#auto").title = `Auto-Sync: ${text}`;
  $("#auto").replaceChildren(h("span", { class: "dot" }), h("span", { class: "full" }, "Auto-Sync:"), text);
  $("#syncNow").disabled = !S.configured || syncing;
  $("#syncNow").classList.toggle("spin", syncing);
  $("#syncText").textContent = syncing ? "Syncing…" : "Sync Now";
  $("#queueCount").hidden = !S.queue.length || syncing;
  $("#queueCount").textContent = S.queue.length;
  $("#syncNow").title = S.queue.length ? `${plural(S.queue.length, "submission")} waiting to be pushed` : "";

  const active = isActive(S.job);
  $("#jobCount").hidden = $("#jobline").hidden = !active;
  $("#jobCount").textContent = S.job.status === "scanning" ? "Scan" : `${progress(S.job)}%`;
  $("#jobline").classList.toggle("wait", S.job.status === "scanning");
  $("#jobline i").style.width = S.job.status === "scanning" ? "" : `${progress(S.job)}%`;
  $("#setupDot").hidden = S.configured;

  const { account } = S;
  document.body.classList.toggle("out", !S.loggedIn);
  $("#syncNow").hidden = $("#auto").hidden = $("#me").hidden = !S.loggedIn;
  renderNotices();
  $("#me").replaceChildren(avatar(account, 34));
  $("#menuAvatar").replaceChildren(avatar(account, 42));
  $("#menuName").textContent = account ? `@${account.login}` : S.me?.email || "";
  $("#menuRepo").textContent = S.configured ? `${S.settings.owner}/${S.settings.repo} • ${S.settings.branch}` : "Connect GitHub in Settings";
  $("#menuStat").hidden = !S.configured;
  $("#menuStat").textContent = `${plural(S.summary?.total || 0, "solution")} • ${S.streak.current} day streak • pushed ${ago(S.repo?.lastPush)}`;
  $("#menuAuto").checked = S.settings.rules.autoPush;
  $("#menuView").hidden = !S.configured;
  $("#menuView").href = `https://github.com/${encodeURIComponent(S.settings.owner)}/${encodeURIComponent(S.settings.repo)}`;

  renderLive();
  moveSlider();
}

// ---------- dashboard ----------

function renderHero() {
  if (!S.configured) {
    return $("#hero").replaceChildren(
      h("div", { class: "id" },
        h("span", { class: "name" }, S.account ? "Choose a repository" : "Connect GitHub to start syncing"),
        h("p", {}, S.account ? "Your solutions are saved in the repository you pick." : "You choose one repository; accepted solutions are saved there by themselves.")),
      h("a", { class: "btn primary", href: "#settings" }, "Open Settings"));
  }
  const total = S.summary?.total || 0;
  const scanned = PLATFORM_IDS.filter((id) => S.platforms[id].solved != null);
  const all = totalSolved();
  const rank = rankFor(total);
  const r = S.repo;
  $("#hero").replaceChildren(
    h("div", { class: "row", style: "gap:22px" },
      avatar(S.account, 96),
      h("div", { class: "id" },
        h("div", { class: "row" }, h("span", { class: "name" }, `@${S.account.login}`), h("span", { class: "pill" }, rank.rank)),
        h("p", {}, h("b", {}, `${S.streak.current} Day Streak${S.streak.current ? " 🔥" : ""}`), S.streak.max ? ` • best ${S.streak.max}` : ""),
        h("p", {}, scanned.length ? `Total Synced: ${num(total)} / ${num(all)} Solutions (${pct(total, all)}%)` : `Total Synced: ${plural(total, "solution")}`),
        S.rank ? h("p", {}, "LeetCode Global Rank: ", h("b", {}, `#${num(S.rank.ranking)}`), S.rank.top != null ? ` • Contest ${Math.round(S.rank.rating)} (Top ${S.rank.top}%)` : "") : null,
        h("p", {}, rank.next ? `Rank: ${rank.rank} • ${num(rank.next.min - total)} more to ${rank.next.rank}` : `Rank: ${rank.rank}`)),
      h("img", { class: "rank", src: `../ranks/${rank.img}.webp`, alt: `${rank.rank} rank badge` })),
    h("div", { class: "repo" },
      h("div", { class: "row" }, icon("repo"), h("b", {}, `GitHub Repo: ${S.settings.owner}/${S.settings.repo}${r ? (r.private ? " (Private)" : " (Public)") : ""}`)),
      h("div", { class: "row", style: "gap:18px" },
        h("span", { class: "sub" }, icon("branch"), S.settings.branch),
        h("span", { class: "sub" }, icon("clock"), r ? `Last Push: ${r.lastPush ? ago(r.lastPush) : "none"}` : "Not fetched yet")),
      h("div", { class: "row between wrap" },
        h("span", { class: "sub" }, "Auto-Push: ", h("b", { class: S.settings.rules.autoPush ? "ok" : "bad" }, S.settings.rules.autoPush ? "ON" : "OFF")),
        h("a", { class: "btn small", href: `https://github.com/${encodeURIComponent(S.settings.owner)}/${encodeURIComponent(S.settings.repo)}`, target: "_blank", rel: "noreferrer" }, "View Repository", icon("out")),
        S.summary ? h("button", { class: "btn small", type: "button", onclick: () => openCard(S) }, "Share Card", icon("upload")) : null)));
}

const pct = (a, b) => (b ? (Math.floor((a / b) * 1000) / 10).toString() : "0");
// Platforms never scanned count with what is already in the repo
const totalSolved = () => (S.summary?.byPlatform.other || 0) + PLATFORM_IDS.reduce((n, id) => n + (S.platforms[id].solved ?? S.platforms[id].synced), 0);

function renderBreakdown() {
  const s = S.summary;
  const total = s?.total || 0;
  const all = totalSolved();
  const scanned = PLATFORM_IDS.some((id) => S.platforms[id].solved != null);
  const R = 80;
  const C = 2 * Math.PI * R;
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 190 190");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${total} of ${all} solved problems synced`);
  const ring = (color, from, len) => {
    const c = document.createElementNS(NS, "circle");
    for (const [k, v] of Object.entries({ cx: 95, cy: 95, r: R, "stroke-dasharray": `${len} ${C}`, "stroke-dashoffset": -from })) c.setAttribute(k, v);
    c.style.stroke = color;
    svg.append(c);
  };
  ring("var(--track)", 0, C);
  let at = 0;
  for (const [d, color] of [["Easy", "var(--green)"], ["Medium", "var(--amber)"], ["Hard", "var(--purple)"], ["Unrated", "var(--slate)"]]) {
    const len = all ? ((s?.byDifficulty[d] || 0) / all) * C : 0;
    if (len) ring(color, at, Math.max(1, len - 2));
    at += len;
  }
  const langs = Object.entries(s?.byLanguage || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $("#breakdown").replaceChildren(
    h("h2", {}, "Solution Breakdown"),
    h("div", { class: "donut" }, svg, h("div", {},
      scanned ? [h("b", {}, `${pct(total, all)}%`), "Synced", h("br"), `(${num(total)}/${num(all)})`] : [h("b", {}, num(total)), "Synced"])),
    h("div", { class: "pills" }, ["Easy", "Medium", "Hard", ...(s?.byDifficulty.Unrated ? ["Unrated"] : [])].map((d) =>
      h("span", { class: `pill ${DIFF[d]}` }, `${num(s?.byDifficulty[d])} ${d}`))),
    h("p", { class: "langs" }, h("b", {}, "Language Stats: "), langs.length ? langs.map(([l, n]) => `${l} (${num(n)})`).join(" • ") : "no solutions yet"));
}

function renderStatus() {
  $("#status").replaceChildren(...PLATFORM_IDS.map((id) =>
    h("div", { class: "st" }, logo(id),
      h("div", { class: "grow" }, h("b", {}, NAME(id)), h("small", {}, connOf(id)[0] + (connOf(id)[0] === "Connected" && S.settings.rules.autoPush ? " • Active" : ""))),
      h("b", {}, `${num(S.platforms[id].synced)} Synced`))));
}

function renderBars() {
  const locked = isActive(S.job) || S.job.status === "paused";
  const failed = PLATFORM_IDS.filter((id) => connOf(id)[0] === "Error").map((id) => PLATFORMS[id].label);
  $("#scanAll").disabled = locked;
  $("#scanAll").textContent = PLATFORM_IDS.some((id) => S.platforms[id].scannedAt) ? "Scan again" : "Scan now";
  $("#scanNote").textContent = locked ? S.job.phase : failed.length ? `Last check failed: ${failed.join(", ")}` : "";
  $("#bars").replaceChildren(...["leetcode", "codechef", "gfg", "hackerrank", "codeforces", "cses"].map((id) => {
    const p = S.platforms[id];
    const known = p.solved != null;
    const part = known && p.solved ? p.synced / p.solved : 0;
    return h("div", {},
      h("p", {}, h("b", {}, id === "gfg" ? "GeeksforGeeks" : NAME(id)), " ",
        h("span", { class: "sub" }, known ? `(${num(p.synced)}/${num(p.solved)} • ${Math.floor(part * 100)}%)` : `(${num(p.synced)} synced • ${connOf(id)[0] === "Setup needed" ? "add handle in Settings" : "not scanned"})`)),
      h("div", { class: "bar" }, h("i", { style: `width:${part * 100}%;background:var(--p-${id})` })));
  }));
}

function renderHeat() {
  $("#heatTitle").textContent = `${heatDays}-Day Consistency Heatmap`;
  $$("[data-days]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.days) === heatDays)));
  const daily = S.repo?.daily || {};
  const days = Array.from({ length: heatDays }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (heatDays - 1 - i));
    return d;
  });
  const key = (d) => d.toLocaleDateString("en-CA");
  const counts = days.map((d) => daily[key(d)] || 0);
  const max = Math.max(0, ...counts);
  const level = (n) => (n ? Math.min(4, Math.max(1, Math.ceil((n / Math.min(max, 12)) * 4))) : 0);
  const sum = counts.reduce((a, b) => a + b, 0);
  $("#heatSub").textContent = S.repo
    ? `Repository commits • ${plural(counts.filter(Boolean).length, "active day")} • ${num(sum)}${S.repo.truncated ? "+" : ""} commits in range • ${num(S.repo.totalCommits)} total`
    : "Repository commits appear here after the first GitHub fetch.";
  $("#heat").replaceChildren(
    h("div", { class: "heat", role: "img", "aria-label": `${sum} commits in the last ${heatDays} days`, style: heatDays === 182 ? "grid-auto-columns:minmax(0,24px)" : "grid-auto-columns:minmax(0,1fr)" },
      Array.from({ length: days[0].getDay() }, () => h("i", { class: "x" })),
      days.map((d, i) => h("i", { class: `l${level(counts[i])}`, title: `${d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}: ${plural(counts[i], "commit")}` }))),
    h("div", { class: "legend heat-legend" }, "Less", [0, 1, 2, 3, 4].map((l) => h("i", { style: `background:var(--heat-${l})` })), "More"));
}

function renderRecent() {
  const rows = S.logs.slice(0, 5);
  $("#recent").replaceChildren(rows.length
    ? h("div", { class: "boxed" }, h("table", {},
        h("tr", {}, ["Name", "Difficulty", "Platform", "Complexity", "Status"].map((t) => h("th", {}, t))),
        rows.map((l) => h("tr", {}, h("td", { class: "t" }, problemLink(l)), h("td", {}, difficulty(l.difficulty)), h("td", {}, l.platformLabel), h("td", {}, l.complexity || "—"), h("td", { class: "n" }, status(l), h("span", { class: "muted" }, ` ${ago(l.at)}`))))))
    : h("p", { class: "empty" }, "No syncs yet. Solve a problem or run an import."));
}

// ---------- connected platforms ----------

function renderCards() {
  $("#cards").replaceChildren(...PLATFORM_IDS.map((id) => {
    const p = S.platforms[id];
    const [text, color] = connOf(id);
    const handle = S.settings.handles[id] || p.user;
    return h("article", { class: "card plat" },
      h("div", { class: "row" }, logo(id, true),
        h("div", { class: "grow" }, h("h2", {}, NAME(id)), h("p", {}, handle ? `@${handle}` : "No handle set")),
        h("span", { class: `pill ${color}` }, h("span", { class: "dot" }), text)),
      h("div", { class: "nums" },
        h("div", {}, h("b", {}, num(p.synced)), h("span", {}, "Solutions Synced")),
        h("div", {}, h("b", {}, p.scannedAt || p.pending ? num(p.pending) : "—"), h("span", {}, p.scannedAt || p.pending ? "Pending" : "Pending (not scanned)"))),
      h("div", { class: "checks" }, Object.entries(FEATURES[id]).map(([k, label]) => featureBox(id, k, label))),
      S.me.plan.dailyLimits[id] != null ? h("p", { class: "muted" }, `${S.me.usage[id] || 0} of ${S.me.plan.dailyLimits[id]} free pushes used today. `, h("a", { href: "#premium" }, "Remove limit")) : null,
      p.detail && text !== "Connected" ? h("p", { class: "detail" }, p.detail) : null,
      h("div", { class: "row between last" }, h("span", { class: "muted" }, `Last synced: ${ago(p.lastSyncedAt)}`),
        h("button", { class: "btn small", type: "button", onclick: () => editHandle(id) }, handle ? "Edit Credentials" : "Add Credentials")));
  }));
}

function featureBox(id, key, label) {
  return h("label", {}, h("input", {
    type: "checkbox", checked: S.settings.features[id][key],
    onchange: (e) => saveSettings({ features: { [id]: { [key]: e.target.checked } } })
  }), label);
}

function editHandle(id) {
  location.hash = "settings";
  setTimeout(() => $(`#h-${id}`).focus(), 80);
}

// ---------- importer ----------

const statLine = (ids) => {
  const list = ids.map((id) => S.platforms[id]);
  const synced = list.reduce((n, p) => n + p.synced, 0);
  if (!list.some((p) => p.scannedAt)) return `${num(synced)} synced • not scanned yet`;
  return `${num(list.reduce((n, p) => n + (p.solved ?? p.synced), 0))} Total Solved • ${num(synced)} Synced • ${num(list.reduce((n, p) => n + p.pending, 0))} Pending`;
};
const chosen = () => HISTORY_PLATFORMS.filter((id) => S.settings.importer.selected[id]);
const start = (btn, platforms, scanOnly = false) =>
  busy(btn, async () => {
    if (!S.configured) {
      location.hash = "settings";
      throw new Error("Connect GitHub and choose a repository first.");
    }
    await send("START_IMPORT", { platforms, scanOnly });
  });

function renderImporter() {
  const locked = isActive(S.job) || S.job.status === "paused";
  const { importer, features } = S.settings;
  const limits = S.me.plan.importLimits;
  const canImport = (id) => Object.hasOwn(limits, id);
  const open = chosen().filter(canImport);
  const freeUsed = S.me.freeImportsUsed.includes("leetcode") && S.job.status !== "paused";
  $("#importPlan").replaceChildren(...(S.me.plan.code !== "free" ? [] : [icon("lock"), h("span", {}, h("b", {}, "Free plan: "),
    freeUsed ? "your import of 10 LeetCode solutions has been started. " : `your latest ${limits.leetcode} LeetCode solutions, once. `, "Premium imports the full history of all 6 platforms. ", h("a", { href: "#premium" }, "See Premium"))]));
  const scanLink = (ids) => h("button", { class: "btn small", type: "button", disabled: locked, onclick: (e) => start(e.currentTarget, ids(), true) }, "Scan only");

  $("#gfgCard").replaceChildren(h("div", { class: "imp" },
    h("div", {}, h("div", { class: "row between title" }, h("h2", {}, "GeeksforGeeks Importer"), h("span", { class: "pill green" }, "GeeksforGeeks")),
      h("div", { class: "row between sub" }, statLine(["gfg"]), scanLink(() => ["gfg"]))),
    h("div", { class: "checks" },
      featureBox("gfg", "skipExisting", "Skip duplicates already on GitHub"),
      featureBox("gfg", "complexity", "Extract Time & Space Complexity"),
      featureBox("gfg", "folderReadme", "Auto-generate GFG folder README"),
      featureBox("gfg", "limitBatch", "Batch size limit: 25 submissions")),
    h("label", { class: "opts" }, "Difficulty",
      h("select", { onchange: (e) => saveSettings({ importer: { gfgDifficulty: e.target.value } }) },
        ["ALL", "School", "Basic", "Easy", "Medium", "Hard"].map((d) => h("option", { value: d, selected: importer.gfgDifficulty === d }, d === "ALL" ? "All levels" : d)))),
    features.gfg.skipExisting ? null : h("p", { class: "muted" }, "Files already in the repository will be overwritten with your latest accepted code."),
    h("button", { class: "btn green block", type: "button", disabled: locked || !canImport("gfg"), onclick: (e) => start(e.currentTarget, ["gfg"]) }, canImport("gfg") ? "Scan & Import GFG History" : "GFG Import Needs Premium")));

  $("#historyCard").replaceChildren(h("div", { class: "imp" },
    h("div", {}, h("div", { class: "row between title" }, h("h2", {}, "History Importer"), h("span", { class: "pill cyan" }, "5 Platforms")),
      h("div", { class: "row between sub" }, statLine(HISTORY_PLATFORMS), scanLink(chosen))),
    h("div", { class: "hist" }, HISTORY_PLATFORMS.map((id) => h("label", {},
      h("input", { type: "checkbox", checked: importer.selected[id], onchange: (e) => saveSettings({ importer: { selected: { [id]: e.target.checked } } }) }),
      logo(id), h("span", { class: "grow" }, PLATFORMS[id].label), canImport(id) ? null : h("span", { class: "lockmark", title: "Part of Premium" }, icon("lock")), h("span", { class: "pill" }, num(S.platforms[id].solved ?? S.platforms[id].synced))))),
    h("label", { class: "opts" }, "Limit per platform",
      h("input", { type: "number", min: "0", value: String(importer.limitPerPlatform), onchange: (e) => saveSettings({ importer: { limitPerPlatform: Number(e.target.value) } }) }), "0 = all pending"),
    h("button", { class: "btn cyan block", type: "button", disabled: locked || !open.length, onclick: (e) => start(e.currentTarget, open) }, S.me.plan.code === "free" ? `Import Latest ${limits.leetcode} from LeetCode` : "Batch Import Selected History")));

  $("#selectAll").textContent = chosen().length === HISTORY_PLATFORMS.length ? "Deselect All" : "Select All";
  $("#runAll").disabled = locked;
  $("#runAll").hidden = S.me.plan.code === "free";
}

const JOB = {
  idle: ["Idle", ""], scanning: ["Scanning…", "indigo"], running: ["Processing…", "indigo"], waiting: ["Rate limited", "amber"], paused: ["Paused", "amber"], completed: ["Completed", "green"]
};
function renderQueue() {
  const j = S.job;
  const p = progress(j);
  const act = (type, label, cls = "") => h("button", { class: `btn small ${cls}`, type: "button", onclick: (e) => busy(e.currentTarget, () => send(type)) }, label);
  const actions = [
    isActive(j) && act("PAUSE_IMPORT", "Pause"),
    j.status === "paused" && act("RESUME_IMPORT", "Resume", "primary"),
    (isActive(j) || j.status === "paused") && act("CANCEL_IMPORT", "Stop", "danger"),
    !isActive(j) && j.status !== "paused" && S.failedCount > 0 && act("RETRY_FAILED", `Retry failed (${S.failedCount})`)
  ].filter(Boolean);
  const [text, color] = JOB[j.status] || JOB.idle;
  $("#queue").replaceChildren(...[
    h("div", { class: "row between" }, h("b", { style: "font-weight:600" }, "Unified Import Queue"), h("span", { class: `pill ${color}` }, h("span", { class: "dot" }), text)),
    h("div", { class: "counts" }, [["Scanned", j.scanned, ""], ["Uploaded", j.uploaded, "ok"], ["Skipped", j.skipped, "muted"], ["Errors", j.errors, j.errors ? "bad" : ""]].map(([l, n, c]) =>
      h("div", {}, h("span", {}, `${l}:`), h("b", { class: c, style: c === "muted" ? "color:var(--text-3)" : "" }, num(n))))),
    h("div", {}, h("div", { class: "row between" }, h("span", { class: j.error ? "bad" : "" }, j.phase || "Nothing queued."), h("span", { class: "muted" }, `${p}% complete`)),
      h("div", { class: "bar", role: "progressbar", "aria-valuenow": String(p), "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": "Import progress" }, h("i", { style: `width:${p}%` }))),
    actions.length ? h("div", { class: "actions" }, actions) : null
  ].filter(Boolean));
}

const stamp = (t) => new Date(t).toLocaleTimeString("en-GB");
const termText = () => S.terminal.map((l) => `[${stamp(l.t)}] [${l.tag}] ${l.text}`).join("\n");
function renderTerm() {
  const box = $("#term");
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren(...(S.terminal.length
    ? S.terminal.map((l) => h("div", { class: { ok: "ok", err: "bad", warn: "warn" }[l.type] || "" }, h("span", { class: "tm" }, `[${stamp(l.t)}] `), `[${l.tag}] ${l.text}`))
    : [h("p", { class: "muted" }, "Output of the next scan or import appears here.")]));
  if (stick) box.scrollTop = box.scrollHeight;
}

// ---------- logs ----------

function filteredLogs() {
  const q = logView.q.trim().toLowerCase();
  const [kind, value] = logView.filter.split(":");
  return S.logs.filter((l) =>
    (logView.platform === "all" || l.platform === logView.platform) &&
    (logView.filter === "all" || l[kind] === value) &&
    (!q || [l.title, l.sha, l.language, l.platformLabel, l.error].some((v) => String(v || "").toLowerCase().includes(q))));
}

function renderLogs() {
  $("#logsSub").textContent = S.configured ? `Chronological audit trail of all code submissions synced to ${S.settings.owner}/${S.settings.repo}.` : "Chronological audit trail of synced submissions.";
  $("#updates").hidden = !S.updates.length;
  $("#updates").replaceChildren(h("h2", {}, `Different solutions to review (${num(S.updates.length)})`),
    h("p", { class: "muted hint" }, "You solved these again with different code. Updating replaces the file on GitHub; the old version stays in its history."),
    ...S.updates.map(({ id, sub, at }) => h("div", { class: "kv" },
      h("span", {}, h("b", {}, sub.title), ` • ${sub.platformLabel} • ${sub.languageDisplay} • ${ago(at)}`),
      h("div", { class: "row wrap" },
        h("button", { class: "btn small primary", type: "button", onclick: (e) => busy(e.currentTarget, async () => { const r = await send("APPLY_UPDATE", { id }); toast(`Updated "${r.title}" on GitHub.`); }) }, "Update on GitHub"),
        h("button", { class: "btn small", type: "button", onclick: (e) => busy(e.currentTarget, () => send("DISCARD_UPDATE", { id })) }, "Keep Old")),
      h("details", {}, h("summary", {}, "View code"), h("pre", {}, sub.code)))));
  $("#queued").hidden = !S.queue.length;
  const limited = S.queue.some((q) => q.state === "limit");
  $("#queued").replaceChildren(h("h2", {}, `Waiting to be pushed (${num(S.queue.length)})`),
    h("p", { class: "muted hint" }, limited ? ["The daily limit resets at midnight, Indian time. Press Push after that, or ", h("a", { href: "#premium" }, "remove the limit"), ". Nothing is lost."] : "These are sent again on their own. Press Sync Now to try at once."),
    ...S.queue.slice(0, 50).map((q) => h("div", { class: "kv" },
      h("span", {}, h("b", {}, q.sub?.title || q.payload.title || q.payload.problemName || q.payload.slug || q.payload.problemCode || q.payload.name || "Submission"), ` • ${PLATFORMS[q.payload.platform]?.label || q.payload.platform}`,
        h("small", { class: q.lastError ? "warnline" : "muted" }, q.lastError || "Pushing…")),
      h("div", { class: "row" },
        h("button", { class: "btn small", type: "button", onclick: (e) => busy(e.currentTarget, async () => { const r = await send("PUSH_ITEM", { id: q.id }); if (r.title) toast(`"${r.title}" is on GitHub.`); }) }, "Push"),
        h("button", { class: "btn small danger", type: "button", onclick: (e) => confirm("Remove this submission? It will not be pushed.") && busy(e.currentTarget, () => send("DISCARD_ITEM", { id: q.id })) }, "Remove")))));
  const count = (id) => S.logs.filter((l) => l.platform === id).length;
  const other = count("other");
  $("#chips").replaceChildren(...[["all", "All", S.logs.length], ...PLATFORM_IDS.map((id) => [id, PLATFORMS[id].label, count(id)]), ...(other ? [["other", "Custom", other]] : [])].map(([id, label, n]) =>
    h("button", { class: "chip", type: "button", "aria-pressed": String(logView.platform === id), onclick: () => { logView.platform = id; logView.page = 1; renderLogs(); } }, `${label} (${num(n)})`)));

  const langs = [...new Set(S.logs.map((l) => l.language).filter(Boolean))].sort();
  const group = (label, kind, values) => h("optgroup", { label }, values.map((v) => h("option", { value: `${kind}:${v}` }, v[0].toUpperCase() + v.slice(1))));
  const select = $("#filter");
  select.replaceChildren(h("option", { value: "all" }, "All entries"), group("Status", "status", ["synced", "failed"]), group("Source", "source", ["auto", "import", "manual", "update"]), group("Difficulty", "difficulty", Object.keys(DIFF)), ...(langs.length ? [group("Language", "language", langs)] : []));
  select.value = logView.filter;
  if (!select.value) select.value = logView.filter = "all";

  const list = filteredLogs();
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  logView.page = Math.min(logView.page, pages);
  const from = (logView.page - 1) * PAGE;
  $("#logTable").replaceChildren(
    h("tr", {}, ["Time", "Platform", "Problem Title", "Difficulty", "Language", "Complexity", "Commit SHA", "Status"].map((t) => h("th", {}, t))),
    ...(list.length
      ? list.slice(from, from + PAGE).map((l) => h("tr", {},
          h("td", { class: "n", title: new Date(l.at).toLocaleString() }, ago(l.at)),
          h("td", {}, h("div", { class: "row" }, logo(l.platform), l.platformLabel)),
          h("td", { class: "t" }, problemLink(l), l.error ? h("div", { class: "bad", style: "font-size:13px" }, l.error) : null),
          h("td", {}, difficulty(l.difficulty)), h("td", { class: "n" }, l.language || "—"), h("td", {}, l.complexity || "—"), h("td", {}, sha(l)), h("td", {}, status(l))))
      : [h("tr", {}, h("td", { colSpan: 8 }, h("p", { class: "empty" }, S.logs.length ? "No entries match." : "No syncs recorded in this browser yet.")))]));

  const go = (n, label = String(n), on = true) => h("button", { class: "btn small", type: "button", disabled: !on, "aria-current": n === logView.page && label === String(n) ? "page" : null, onclick: () => { logView.page = n; renderLogs(); } }, label);
  const near = [...new Set([1, logView.page - 1, logView.page, logView.page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  $("#pager").replaceChildren(
    h("span", { class: "muted" }, list.length ? `Showing ${num(from + 1)}–${num(Math.min(from + PAGE, list.length))} of ${num(list.length)} entries` : "0 entries"),
    h("div", { class: "row wrap" }, go(logView.page - 1, "Previous", logView.page > 1), near.flatMap((n, i) => [i && n - near[i - 1] > 1 ? "…" : null, go(n)]), go(logView.page + 1, "Next", logView.page < pages)));
  $("#exportLogs").disabled = !list.length;
  $("#clearLogs").disabled = !S.logs.length;

  const s = S.summary;
  const kv = (el, rows, empty) => $(el).replaceChildren(...(rows.length ? rows.map(([k, v]) => h("div", { class: "kv" }, k, h("span", { class: "sub" }, v))) : [h("p", { class: "empty" }, empty)]));
  kv("#byPlatform", s ? [...PLATFORM_IDS.map((id) => [PLATFORMS[id].label, plural(s.byPlatform[id], "solution")]), ...(s.byPlatform.other ? [["Custom", plural(s.byPlatform.other, "solution")]] : []), ["All files in repository", num(s.files)]] : [], "Fetch GitHub to count files.");
  kv("#byExt", Object.entries(s?.byExt || {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([x, n]) => [x === "other" ? "no extension" : `.${x}`, num(n)]), "No files yet.");
  kv("#commits", (S.repo?.recent || []).slice(0, 8).map((c) => [h("a", { href: c.url, target: "_blank", rel: "noreferrer", title: c.message }, h("code", {}, c.sha.slice(0, 7)), ` ${c.message}`), ago(c.date)]), "No commits yet.");
}

// ---------- settings ----------

let dirty = false;
const setDirty = (v) => { dirty = v; $("#dirty").hidden = !v; };

function fillSettings() {
  const s = S.settings;
  for (const id of PLATFORM_IDS) $(`#h-${id}`).value = s.handles[id];
  for (const k of ["autoPush", "autoReadme", "complexity", "updateSolved"]) $(`#r-${k}`).checked = s.rules[k];
  $("#rem-enabled").checked = s.reminder.enabled;
  $("#rem-time").value = s.reminder.time;
}

function renderSettings() {
  if (!dirty) fillSettings();
  renderAccount(S);
  $$("[data-theme-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === document.documentElement.dataset.theme)));
  $("#rebuild").disabled = $("#reset").disabled = !S.configured;
}

async function savePrefs() {
  await send("SAVE_SETTINGS", {
    patch: {
      handles: Object.fromEntries(PLATFORM_IDS.map((id) => [id, $(`#h-${id}`).value.trim().replace(/^@/, "")])),
      rules: Object.fromEntries(["autoPush", "autoReadme", "complexity", "updateSolved"].map((k) => [k, $(`#r-${k}`).checked])),
      reminder: { enabled: $("#rem-enabled").checked, time: $("#rem-time").value }
    }
  });
  setDirty(false);
}

// ---------- wiring ----------

function render() {
  renderShell();
  if (S.loggedIn === (tab === "login")) return route();
  // Rebuilding the visible tab would steal keyboard focus, so it is put back by position
  const root = $(`#tab-${tab}`);
  const focusable = () => $$("button,input,select,a", root);
  const at = focusable().indexOf(document.activeElement);
  ({
    dashboard: () => { renderHero(); renderBreakdown(); renderStatus(); renderBars(); renderHeat(); renderRecent(); },
    platforms: renderCards,
    importer: () => { renderImporter(); renderQueue(); renderTerm(); },
    logs: renderLogs,
    login: () => renderLogin(S),
    sheets: () => renderSheets(S),
    premium: () => renderPremium(S),
    settings: renderSettings
  })[tab]();
  if (at >= 0 && !document.contains(document.activeElement) || (at >= 0 && document.activeElement === document.body)) focusable()[at]?.focus({ preventScroll: true });
}

function route() {
  if (!S) return;
  if (S.loggedIn) resetLogin();
  else resetAccount();
  tab = !S.loggedIn ? "login" : TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard";
  for (const t of ["login", ...TABS]) $(`#tab-${t}`).hidden = t !== tab;
  $$("nav a").forEach((a) => (a.hash === `#${tab}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const link = $("nav a[aria-current]");
  document.title = `CodeSync Pro • ${link ? link.getAttribute("aria-label") || link.textContent : "Log in"}`;
  link?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  moveSlider(Boolean(S));
  $("#menu").hidePopover();
  if (S) render();
  window.scrollTo(0, 0);
}

let syncing = false;
fillIcons();
$("#testAll").append(icon("check"));
$("#addCustom").append(icon("plus"));
$("#runAll").append(icon("sync"));
$("#exportLogs").append(icon("download"));
$("#save").append(icon("check"));
$("#version").textContent = VERSION;
$("#mailBug").href += VERSION;
$("#footVersion").textContent = VERSION;
new ResizeObserver(() => moveSlider()).observe($("nav"));

function themeLabel() {
  const dark = document.documentElement.dataset.theme === "dark";
  $("#themeBtn").replaceChildren(icon(dark ? "moon" : "sun"));
  $("#themeBtn").title = `Switch to ${dark ? "light" : "dark"} theme`;
  $("#themeBtn").setAttribute("aria-label", `Theme: ${dark ? "dark" : "light"}. Switch.`);
  if (S && tab === "settings") renderSettings();
}
themeLabel();
document.addEventListener("themechange", themeLabel);
$("#themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
$$("[data-theme-set]").forEach((b) => (b.onclick = () => setTheme(b.dataset.themeSet)));

$("#menuAuto").onchange = (e) => saveSettings({ rules: { autoPush: e.target.checked } });
$("#menuOut").onclick = () => { $("#menu").hidePopover(); if (confirm("Log out? Waiting submissions stay in this browser.")) send("LOGOUT").catch((e) => toast(e.message, true)); };
$("#menuSettings").onclick = () => $("#menu").hidePopover();
$("#syncNow").onclick = async () => {
  syncing = true;
  renderShell();
  try {
    const r = await send("SYNC_NOW");
    toast(`${r.pushed ? `${plural(r.pushed, "queued solution")} pushed. ` : ""}${r.remaining ? `${r.remaining} still queued. ` : ""}GitHub data is up to date.`);
  } catch (err) {
    toast(err.message, true);
  }
  syncing = false;
  renderShell();
};
$$("[data-days]").forEach((b) => (b.onclick = () => { heatDays = Number(b.dataset.days); renderHeat(); }));

$("#testAll").onclick = (e) => busy(e.currentTarget, async () => {
  const { results } = await send("TEST_PLATFORMS");
  const good = Object.values(results).filter((r) => r.connection === "connected").length;
  toast(`${good} of 6 platforms connected.`);
});
$("#addCustom").onclick = () => $("#manual").showModal();
$("#manualClose").onclick = () => $("#manual").close();
$("#manualForm").onsubmit = (e) => {
  e.preventDefault();
  busy($("#manualPush"), async () => {
    const val = (k) => $(`#m-${k}`).value;
    const r = await send("SYNC_PROBLEM", { payload: Object.fromEntries(["platform", "title", "url", "difficulty", "language", "description", "code"].map((k) => [k, val(k)])) });
    $("#manual").close();
    e.target.reset();
    toast(r.limited ? `${r.error} It is saved in Sync Logs.` : r.queued ? `Saved for later: ${r.error}` : r.updateAvailable ? "A different solution is already on GitHub. Review it in Sync Logs." : r.deduplicated ? "Already in the repository." : `Pushed "${r.title}".`);
  });
};

$("#selectAll").onclick = () => {
  const on = chosen().length !== HISTORY_PLATFORMS.length;
  saveSettings({ importer: { selected: Object.fromEntries(HISTORY_PLATFORMS.map((id) => [id, on])) } });
};
$("#scanAll").onclick = (e) => start(e.currentTarget, PLATFORM_IDS, true);
$("#runAll").onclick = (e) => start(e.currentTarget, ["gfg", ...chosen()]);
$("#copyTerm").onclick = () => navigator.clipboard.writeText(termText()).then(() => toast("Terminal output copied."));
$("#clearTerm").onclick = () => send("CLEAR_TERMINAL").catch((e) => toast(e.message, true));

$("#q").oninput = (e) => { logView.q = e.target.value; logView.page = 1; renderLogs(); };
$("#filter").onchange = (e) => { logView.filter = e.target.value; logView.page = 1; renderLogs(); };
$("#exportLogs").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(filteredLogs(), null, 2)], { type: "application/json" }));
  h("a", { href: url, download: `codesync-logs-${new Date().toLocaleDateString("en-CA")}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$("#clearLogs").onclick = () => confirm(`Clear all ${num(S.logs.length)} log entries from this browser? Commits on GitHub are not affected.`) && send("CLEAR_LOGS");

$("#form").oninput = (e) => e.target.closest("#account") || setDirty(true); // the repository has its own button
$("#form").onsubmit = (e) => { e.preventDefault(); busy($("#save"), async () => { await savePrefs(); toast("Preferences saved."); }); };
const checkUpdate = (e) => busy(e.currentTarget, async () => {
  const { update, version } = await send("CHECK_UPDATE");
  toast(update ? `Version ${update.version} is available. See the top of the page.` : `You have the latest version (${version}).`);
  if (update) window.scrollTo({ top: 0, behavior: "smooth" });
});
$("#checkUpdate").onclick = $("#footUpdate").onclick = checkUpdate;
$("#privacy").href = `${API_URL}/privacy`;
$("#rebuild").onclick = (e) => busy(e.currentTarget, async () => { await send("REBUILD_README"); toast("README rebuilt."); });
$("#reset").onclick = (e) => confirm("Reset streaks, stats.json in the repository, and local logs? Solution files stay.") && busy(e.currentTarget, async () => { await send("RESET_STATS"); toast("Stats reset."); });

addEventListener("hashchange", route);
addEventListener("beforeunload", (e) => dirty && e.preventDefault());

let first = true;
let fetching = false;
/** Fresh numbers when the page opens, and right after logging in on a new device. */
async function fetchRepo() {
  if (fetching) return;
  fetching = true;
  await send("FETCH_GITHUB").catch((e) => toast(e.message, true));
  setTimeout(() => { fetching = false; }, 30_000);
}
onState((s) => {
  S = s;
  if (first) {
    first = false;
    route();
    if (S.loggedIn) send("REFRESH_ME").catch(() => {});
    send("CHECK_UPDATE").catch(() => {});
    if (S.configured && Date.now() - (S.repo?.fetchedAt || 0) > 5 * 60_000) fetchRepo();
  } else render();
  if (S.configured && !S.solvedDirs) fetchRepo();
});
setInterval(() => S && tab !== "settings" && !document.activeElement?.matches("input,select") && render(), 60_000);
