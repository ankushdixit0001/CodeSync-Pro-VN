const get = (k) => chrome.storage.local.get(k);
const set = (o) => chrome.storage.local.set(o);

export const DEFAULT_SETTINGS = {
  handles: { leetcode: "", codeforces: "", gfg: "", codechef: "", hackerrank: "", cses: "" },
  features: {
    leetcode: { auto: true, readme: true, complexity: true },
    gfg: { complexity: true, skipExisting: true, folderReadme: true, limitBatch: false },
    codeforces: { contest: true, tags: true, editor: true },
    codechef: { contest: true, difficulty: true },
    hackerrank: { description: true },
    cses: { solved: true }
  },
  rules: { autoPush: true, autoReadme: true, complexity: true, updateSolved: false },
  card: { publish: false, theme: "dark" },
  importer: {
    selected: { leetcode: true, codeforces: true, codechef: true, hackerrank: true, cses: true },
    gfgDifficulty: "ALL",
    limitPerPlatform: 0
  },
  reminder: { enabled: true, time: "21:00" }
};

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
function merge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v !== undefined) out[k] = isObj(v) && isObj(base?.[k]) ? merge(base[k], v) : v;
  }
  return out;
}

export async function getSettings() {
  return merge(DEFAULT_SETTINGS, (await get("codesync_settings")).codesync_settings);
}

// Writes are chained so two quick read-modify-write calls cannot drop each other's change.
let chain = Promise.resolve();
function locked(fn) {
  const run = chain.then(fn);
  chain = run.catch(() => {});
  return run;
}

export const setSettings = (patch) =>
  locked(async () => {
    const next = merge(await getSettings(), patch);
    next.importer.limitPerPlatform = Math.max(0, Math.floor(Number(next.importer.limitPerPlatform) || 0));
    if (!/^\d{2}:\d{2}$/.test(next.reminder.time)) next.reminder.time = DEFAULT_SETTINGS.reminder.time;
    await set({ codesync_settings: next });
    return next;
  });

/** Audit log. status: "synced" | "failed" */
export const addLog = (entry) =>
  locked(async () => {
    const { syncLogs = [] } = await get("syncLogs");
    syncLogs.unshift({ id: crypto.randomUUID(), at: Date.now(), ...entry });
    await set({ syncLogs: syncLogs.slice(0, 5000) });
  });

export const getQueue = async () => (await get("retryQueue")).retryQueue || [];
export const updateQueue = (fn) =>
  locked(async () => {
    const next = fn(await getQueue());
    await set({ retryQueue: next });
    if (next.length) await chrome.alarms.create("retry-queue", { periodInMinutes: 1 });
    else await chrome.alarms.clear("retry-queue");
    return next;
  });

/** Sheets tab: { [problem key]: { done, star, at } } */
export const getMarks = async () => (await get("sheetMarks")).sheetMarks || {};
export const updateMarks = (fn) =>
  locked(async () => {
    const sheetMarks = fn(await getMarks());
    await set({ sheetMarks });
    return sheetMarks;
  });

/** Accepted solutions that differ from the one on GitHub, waiting for the user's decision. */
export const getUpdates = async () => (await get("pendingUpdates")).pendingUpdates || [];
export const setUpdates = (fn) =>
  locked(async () => set({ pendingUpdates: fn(await getUpdates()).slice(0, 50) }));

export const updatePlatformStats = (id, patch) =>
  locked(async () => {
    const { platformStats = {} } = await get("platformStats");
    const cur = platformStats[id] || {};
    platformStats[id] = { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) };
    await set({ platformStats });
  });
