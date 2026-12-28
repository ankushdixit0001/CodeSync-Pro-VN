import { API_URL } from "./config.js";

const get = async (k) => (await chrome.storage.local.get(k))[k];
export const isLoggedIn = async () => Boolean(await get("session"));
export const saveSession = (t) => chrome.storage.local.set({ session: { accessToken: t.accessToken, refreshToken: t.refreshToken, until: Date.now() + (t.expiresIn - 60) * 1000 } });

const error = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });

async function raw(path, { method = "GET", body, token } = {}) {
  let res;
  try {
    res = await fetch(API_URL + path, {
      method, cache: "no-store", credentials: "omit",
      signal: AbortSignal.timeout(100_000), // a sleeping server needs about a minute to start
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body && JSON.stringify(body)
    });
  } catch {
    throw error("OFFLINE", "The CodeSync Pro server cannot be reached right now.");
  }
  if (res.status === 204 || res.status === 202) return {};
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  if (res.ok) return data ?? { text };
  const { code, message, ...extra } = data?.error || {};
  throw error(code || "UNAVAILABLE", message || "The CodeSync Pro server is not answering properly. Try again in a minute.", extra);
}

/** The session is over: the queue stays, and the user is asked to log in again. */
async function ended(err) {
  await chrome.storage.local.remove(["session"]);
  await chrome.storage.local.set({ sessionEnded: err.message });
  throw err;
}

let refreshing = null;
/** Refresh tokens work once, so parallel calls share one refresh. */
const refresh = () => (refreshing ??= (async () => {
  const session = await get("session");
  if (!session) throw error("LOGIN_REQUIRED", "Log in to CodeSync Pro first.");
  try {
    const t = await raw("/v1/auth/refresh", { method: "POST", body: { refreshToken: session.refreshToken } });
    await saveSession(t);
    return t.accessToken;
  } catch (err) {
    if (err.code === "LOGIN_REQUIRED") return ended(err);
    throw err;
  }
})().finally(() => { refreshing = null; }));

export const publicCall = raw;

export async function call(path, options = {}) {
  const session = await get("session");
  if (!session) throw error("LOGIN_REQUIRED", "Log in to CodeSync Pro first.");
  const token = session.until > Date.now() ? session.accessToken : await refresh();
  try {
    return await raw(path, { ...options, token });
  } catch (err) {
    if (err.code === "SESSION_EXPIRED") return raw(path, { ...options, token: await refresh() });
    if (err.code === "LOGIN_REQUIRED") return ended(err);
    throw err;
  }
}
