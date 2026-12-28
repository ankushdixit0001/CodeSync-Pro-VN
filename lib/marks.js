import { call } from "./api.js";
import { getMarks, updateMarks } from "./storage.js";

export const MARKS_ALARM = "sheet-marks";
const state = (sheetBackup) => chrome.storage.local.set({ sheetBackup });

const merge = (local, remote) => {
  const out = { ...remote };
  for (const [k, m] of Object.entries(local)) if (!out[k] || (m.at || 0) > (out[k].at || 0)) out[k] = m;
  return out;
};

/** Shows the tick at once and saves it on the server; without a connection it is sent later. */
export async function setMark({ key, patch }) {
  const marks = await updateMarks((m) => ({ ...m, [key]: { ...m[key], ...patch, at: Date.now() } }));
  try {
    await call("/v1/sheets/marks", { method: "PUT", body: { marks: { [key]: marks[key] } } });
    const { sheetBackup } = await chrome.storage.local.get("sheetBackup");
    if (!sheetBackup?.dirty) await state({ at: Date.now() });
  } catch (err) {
    await state({ dirty: true, error: err.message });
    await chrome.alarms.create(MARKS_ALARM, { delayInMinutes: 1, periodInMinutes: 10 });
  }
}

export async function pushMarks() {
  const { sheetBackup } = await chrome.storage.local.get("sheetBackup");
  if (sheetBackup?.dirty) {
    const { marks } = await call("/v1/sheets/marks", { method: "PUT", body: { marks: await getMarks() } });
    await updateMarks((m) => merge(m, marks));
    await state({ at: Date.now() });
  }
  await chrome.alarms.clear(MARKS_ALARM);
}

/** Sheets come from the server each time the dashboard opens; they are not kept in the browser. */
export async function getSheets() {
  await pushMarks().catch(() => {});
  const { sheets, marks } = await call("/v1/sheets");
  await updateMarks((m) => merge(m, marks));
  return { sheets };
}
