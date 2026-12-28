import { call, publicCall, saveSession, isLoggedIn } from "./api.js";
import { CONSENT_VERSION } from "./config.js";
import { releaseLimited } from "./sync.js";
import * as store from "./storage.js";

const local = chrome.storage.local;
const REPO_KEYS = ["repoData", "repoSummary", "repoSolved", "streak"];

async function device() {
  let { deviceId } = await local.get("deviceId");
  if (!deviceId) await local.set({ deviceId: (deviceId = crypto.randomUUID()) });
  const { os } = await chrome.runtime.getPlatformInfo();
  const name = { win: "Windows", mac: "Mac", linux: "Linux", cros: "ChromeOS" }[os] || os;
  return { id: deviceId, name: `Chrome on ${name}` };
}

export const sendCode = ({ email }) => publicCall("/v1/auth/otp", { method: "POST", body: { email } });

async function begin(tokens) {
  await saveSession(tokens);
  await local.remove("sessionEnded");
  await refreshMe();
}
export async function login({ email, code }) {
  try {
    await begin(await publicCall("/v1/auth/otp/verify", { method: "POST", body: { email, code, consent: CONSENT_VERSION, device: await device() } }));
    return {};
  } catch (err) {
    if (err.code !== "DEVICE_LIMIT") throw err;
    return { deviceLimit: { devices: err.devices, choiceToken: err.choiceToken } };
  }
}
export const chooseDevice = async ({ choiceToken, removeId }) =>
  begin(await publicCall("/v1/auth/choose-device", { method: "POST", body: { choiceToken, removeId, device: await device() } }));

/** The local queue, logs and settings stay for the next login. */
export async function logout() {
  await call("/v1/auth/logout", { method: "POST" }).catch(() => {});
  await local.remove(["session", "me", "sheets", ...REPO_KEYS]);
}
export async function deleteAccount({ code }) {
  await call("/v1/me", { method: "DELETE", body: { code } });
  await local.clear();
}

/** Profile, plan and today's usage. The server's copy of the shared settings wins. */
export async function refreshMe() {
  if (!(await isLoggedIn())) return null;
  const before = (await local.get("me")).me;
  const me = await call("/v1/me");
  await local.set({ me });
  if (me.migrated) await store.setSettings(me.settings);
  if (before?.repo && before.repo.id !== me.repo?.id) await local.remove([...REPO_KEYS, "platformStats"]);
  if (me.repo && !me.migrated) await migrate();
  if (before && before.plan.code === "free" && me.plan.code !== "free") {
    chrome.notifications.create("premium", { type: "basic", iconUrl: chrome.runtime.getURL("icons/icon128.png"), title: "Premium is active", message: "Full history import, practice sheets and unlimited sync are unlocked." });
    await releaseLimited();
  }
  return me;
}

/** Runs once per account: hands over the settings and sheet ticks a 5.x install kept in this browser. */
async function migrate() {
  const [settings, marks] = [await store.getSettings(), await store.getMarks()];
  try {
    await call("/v1/migration", { method: "POST", body: { settings, marks } });
  } catch (err) {
    if (err.code !== "ALREADY_MIGRATED") return console.warn("[CodeSync Pro] migration:", err.message);
  }
  await local.set({ me: { ...(await local.get("me")).me, migrated: true } });
  await store.setSettings((await call("/v1/me")).settings);
}

/** The GitHub token of version 5 is not needed any more once a push through the server has worked. */
export async function dropOldToken() {
  const { codesync_token } = await local.get("codesync_token");
  if (!codesync_token) return;
  await local.remove(["codesync_token", "account"]);
  await local.set({ oldTokenRemoved: true });
}

export async function connectGitHub() {
  const { url } = await call("/v1/github/connect", { method: "POST", body: { extensionId: chrome.runtime.id } });
  let result;
  try {
    result = await chrome.identity.launchWebAuthFlow({ url, interactive: true });
  } catch (err) {
    throw new Error(/did not approve|cancel|closed/i.test(err.message) ? "The GitHub window was closed before it finished." : `GitHub could not be opened: ${err.message}`);
  }
  const q = new URL(result).searchParams;
  if (!q.get("code")) throw new Error(q.get("error") || "GitHub did not finish the connection.");
  const { login: name, repos } = await call("/v1/github/complete", { method: "POST", body: { code: q.get("code") } });
  await refreshMe();
  return { login: name, repos };
}
export const listRepos = () => call("/v1/github/repos");
export async function manageAccess() {
  const { manageUrl } = await call("/v1/github/connect", { method: "POST", body: { extensionId: chrome.runtime.id } });
  await chrome.tabs.create({ url: manageUrl });
}
export async function chooseRepo({ repoId, branch }) {
  await call("/v1/github/repo", { method: "PUT", body: { repoId, branch } });
  await local.remove([...REPO_KEYS, "platformStats"]);
  await refreshMe();
}

/** Saves locally, and on the server when the change affects what the server commits. */
export async function saveSettings(patch) {
  const { features, rules, card } = patch;
  if ((features || rules || card) && (await local.get("me")).me?.migrated) {
    await call("/v1/me", { method: "PATCH", body: { settings: { features, rules, card } } });
  }
  return store.setSettings(patch);
}
