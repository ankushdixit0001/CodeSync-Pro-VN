import * as store from "./lib/storage.js";
import { call } from "./lib/api.js";
import * as account from "./lib/account.js";
import { refreshAll as refreshServer } from "./lib/repo.js";
import { setMark, pushMarks, getSheets, MARKS_ALARM } from "./lib/marks.js";
import { checkUpdate, UPDATE_ALARM } from "./lib/update.js";
import { handleAccepted, processRetryQueue, notify, pushItem, discardItem, applyUpdate, discardUpdate } from "./lib/sync.js";
import { testPlatforms, refreshRank } from "./lib/connections.js";
import { platformId } from "./lib/platforms.js";
import * as importer from "./importers/engine.js";

// Content scripts never need storage; keep the session out of their reach.
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

const ready = (async () => {
  importer.resumeIfNeeded();
  await store.updateQueue((q) => q); // re-arms the retry alarm after a browser restart
})().catch((err) => console.error("[CodeSync Pro] startup:", err));

// ---------- alarms ----------

async function scheduleReminder() {
  const { reminder } = await store.getSettings();
  await chrome.alarms.clear("streak-reminder");
  if (!reminder.enabled) return;
  const [h, m] = reminder.time.split(":").map(Number);
  const at = new Date();
  at.setHours(h, m, 0, 0);
  if (at <= new Date()) at.setDate(at.getDate() + 1);
  await chrome.alarms.create("streak-reminder", { when: at.getTime(), periodInMinutes: 1440 });
}

async function remind() {
  const { streak } = await chrome.storage.local.get("streak");
  if (streak?.lastSyncDate === new Date().toLocaleDateString("en-CA")) return;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const alive = streak?.lastSyncDate === yesterday.toLocaleDateString("en-CA") ? streak.current : 0;
  notify("streak-reminder", "CodeSync Pro: daily reminder",
    alive ? `You're on a ${alive}-day streak. Solve 1 problem to keep it alive.` : "Solve 1 problem today to start a streak.");
}

chrome.alarms.onAlarm.addListener(async ({ name }) => {
  await ready;
  if (name === "streak-reminder") return remind();
  if (name === MARKS_ALARM) return pushMarks().catch(() => {});
  if (name === UPDATE_ALARM) return checkUpdate().catch(() => {});
  if (name === "retry-queue") return processRetryQueue();
  if (name === "import-watchdog" || name === "import-resume") return importer.resumeIfNeeded();
});

async function openDashboard(tab = "") {
  const url = chrome.runtime.getURL("dashboard/dashboard.html");
  const [open] = await chrome.tabs.query({ url: `${url}*` });
  if (open) await chrome.tabs.update(open.id, { active: true, url: `${url}#${tab}` });
  else await chrome.tabs.create({ url: `${url}#${tab}` });
}

async function onStart() {
  await ready;
  await scheduleReminder();
  await chrome.alarms.create(UPDATE_ALARM, { delayInMinutes: 1, periodInMinutes: 720 });
}
chrome.runtime.onStartup.addListener(onStart);
chrome.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
  await onStart();
  // First install, or version 5 becoming version 6: both start with the login page
  if (reason === "install" || (reason === "update" && parseInt(previousVersion, 10) < 6)) await openDashboard();
});
chrome.notifications.onClicked.addListener((id) => {
  if (id === "update") openDashboard();
  if (id === "premium") openDashboard("premium");
});

/** The LeetCode rank is an extra: it may not fail the refresh. */
async function refreshAll() {
  const [repo] = await Promise.all([refreshServer(), refreshRank().catch((e) => console.warn("[CodeSync Pro] rank:", e.message))]);
  const { leetcodeRank, me } = await chrome.storage.local.get(["leetcodeRank", "me"]);
  const rank = leetcodeRank?.ranking || 0;
  if (rank && rank !== me?.settings.leetcodeRank) call("/v1/me", { method: "PATCH", body: { settings: { leetcodeRank: rank } } }).catch(() => {});
  return repo;
}

// ---------- messages ----------

const SITE = {
  leetcode: /(^|\.)leetcode\.com$/, gfg: /(^|\.)geeksforgeeks\.org$/, codeforces: /(^|\.)codeforces\.com$/,
  codechef: /(^|\.)codechef\.com$/, hackerrank: /(^|\.)hackerrank\.com$/, cses: /(^|\.)cses\.fi$/
};

/** From extension pages only. */
const ROUTES = {
  SEND_CODE: account.sendCode,
  LOGIN: account.login,
  CHOOSE_DEVICE: account.chooseDevice,
  LOGOUT: account.logout,
  DELETE_ACCOUNT: account.deleteAccount,
  REFRESH_ME: async () => { await account.refreshMe(); },
  CONNECT_GITHUB: account.connectGitHub,
  MANAGE_GITHUB: account.manageAccess,
  LIST_REPOS: account.listRepos,
  CHOOSE_REPO: async (msg) => {
    await account.chooseRepo(msg);
    processRetryQueue(true);
    return refreshAll();
  },
  LIST_DEVICES: () => call("/v1/devices"),
  REMOVE_DEVICE: ({ id }) => call(`/v1/devices/${id}`, { method: "DELETE" }),
  SAVE_SETTINGS: async ({ patch }) => {
    const before = await store.getSettings();
    const settings = await account.saveSettings(patch);
    if (JSON.stringify(before.reminder) !== JSON.stringify(settings.reminder)) await scheduleReminder();
    if (before.handles.leetcode !== settings.handles.leetcode) refreshRank().catch(() => {});
    return { settings };
  },
  FETCH_GITHUB: refreshAll,
  SYNC_NOW: async () => {
    const queue = await processRetryQueue(true);
    return { ...queue, ...(await refreshAll()) };
  },
  TEST_PLATFORMS: async ({ ids }) => ({ results: await testPlatforms(ids) }),
  START_IMPORT: importer.startImport,
  PAUSE_IMPORT: importer.pauseImport,
  RESUME_IMPORT: importer.resumeImport,
  CANCEL_IMPORT: importer.cancelImport,
  RETRY_FAILED: importer.retryFailed,
  CLEAR_TERMINAL: importer.clearTerminal,
  CLEAR_LOGS: () => chrome.storage.local.set({ syncLogs: [] }),
  SYNC_PROBLEM: ({ payload }) => handleAccepted(payload, "manual"),
  PUSH_ITEM: pushItem,
  DISCARD_ITEM: async (msg) => { await discardItem(msg); },
  APPLY_UPDATE: applyUpdate,
  DISCARD_UPDATE: discardUpdate,
  GET_SHEETS: getSheets,
  SET_MARK: setMark,
  GET_CARD: async ({ theme }) => ({ svg: (await call(`/v1/card?theme=${theme}`)).text }),
  SET_CARD: async ({ card }) => { await account.saveSettings({ card }); },
  GET_OFFER: () => call("/v1/payments/offer"),
  CREATE_ORDER: () => call("/v1/payments/orders", { method: "POST" }),
  SEND_UTR: async ({ id, utr }) => {
    const r = await call(`/v1/payments/orders/${id}/utr`, { method: "POST", body: { utr } });
    await account.refreshMe();
    return r;
  },
  CHECK_UPDATE: checkUpdate,
  REBUILD_README: async () => { await call("/v1/repo/rebuild", { method: "POST" }); await refreshAll(); },
  RESET_STATS: async () => {
    await call("/v1/repo/reset-stats", { method: "POST" });
    await chrome.storage.local.remove(["syncLogs", "platformStats"]);
    return refreshAll();
  }
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg?.type) return;
  const reply = (promise) => {
    promise
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((err) => sendResponse({ ok: false, error: err.message, code: err.code }));
    return true;
  };

  if (msg.type === "SUBMISSION_ACCEPTED") {
    const host = sender.url ? new URL(sender.url).hostname : "";
    if (!SITE[platformId(msg.payload?.platform)]?.test(host)) return;
    return reply(ready.then(() => handleAccepted(msg.payload)));
  }
  if (msg.type === "CF_EDITOR_ENABLED") {
    return reply(ready.then(store.getSettings).then((s) => ({ enabled: s.features.codeforces.editor })));
  }
  if (!sender.url?.startsWith(chrome.runtime.getURL("")) || !Object.hasOwn(ROUTES, msg.type)) return;
  return reply(ready.then(() => ROUTES[msg.type](msg)));
});
