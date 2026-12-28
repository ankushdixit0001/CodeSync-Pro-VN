import { $, h, icon, send, busy, toast, ago } from "../ui/common.js";
import { API_URL } from "../lib/config.js";

let S;
let step = "email";
let email = "";
let limit = null;
let sentAt = 0;
let shown = "";

const box = (...kids) => h("div", { class: "card gate" }, h("img", { class: "brand", src: "../icons/icon128.png", alt: "" }), ...kids);

async function requestCode(btn) {
  await busy(btn, async () => {
    await send("SEND_CODE", { email });
    sentAt = Date.now();
    step = "code";
    draw();
  });
}

const STEPS = {
  email: () => h("form", { onsubmit: (e) => { e.preventDefault(); email = $("#l-email").value.trim().toLowerCase(); requestCode($("#l-next")); } },
    h("h1", {}, "Log in to CodeSync Pro"),
    h("p", { class: "sub" }, "New here? The same form creates your account."),
    S.ended ? h("p", { class: "bad" }, S.ended) : null,
    h("label", { for: "l-email" }, "Email"),
    h("input", { id: "l-email", type: "email", required: true, autocomplete: "email", value: email, placeholder: "you@example.com" }),
    h("label", { class: "consent" }, h("input", { type: "checkbox", required: true, id: "l-ok" }),
      h("span", {}, "I agree that solutions I submit are sent to the CodeSync Pro server, pushed to my GitHub, and then deleted there. ",
        h("a", { href: `${API_URL}/privacy`, target: "_blank", rel: "noreferrer" }, "Privacy notice"))),
    h("button", { class: "btn primary block", id: "l-next", type: "submit" }, "Email me a code"),
    h("p", { class: "muted hint" }, "The first request of the day can take about a minute while the server starts.")),

  code: () => h("form", { onsubmit: (e) => { e.preventDefault(); busy($("#l-in"), async () => {
      const r = await send("LOGIN", { email, code: $("#l-code").value.trim() });
      if (r.deviceLimit) { limit = r.deviceLimit; step = "devices"; draw(); }
    }); } },
    h("h1", {}, "Check your email"),
    h("p", { class: "sub" }, "Enter the code sent to ", h("b", {}, email), ". Look in spam too."),
    h("label", { for: "l-code" }, "Code"),
    h("input", { id: "l-code", inputmode: "numeric", pattern: "\\s*\\d{6,10}\\s*", required: true, autocomplete: "one-time-code", class: "code" }),
    h("button", { class: "btn primary block", id: "l-in", type: "submit" }, "Log in"),
    h("div", { class: "row between" },
      h("button", { class: "link", type: "button", onclick: () => { step = "email"; draw(); } }, "Change email"),
      h("button", { class: "link", type: "button", onclick: (e) => (Date.now() - sentAt < 60_000 ? toast("Wait a minute before asking for another code.") : requestCode(e.currentTarget)) }, "Send again"))),

  devices: () => h("div", {},
    h("h1", {}, "Two devices are already in use"),
    h("p", { class: "sub" }, "Remove one to use CodeSync Pro here. It will be logged out."),
    limit.devices.map((d) => h("div", { class: "st" }, h("div", { class: "grow" }, h("b", {}, d.label), h("small", {}, `Last used ${ago(d.lastSeenAt)}`)),
      h("button", { class: "btn small", type: "button", onclick: (e) => busy(e.currentTarget, async () => {
        try {
          await send("CHOOSE_DEVICE", { choiceToken: limit.choiceToken, removeId: d.id });
        } catch (err) {
          step = "email";
          draw();
          throw err;
        }
      }) }, "Remove and log in here"))),
    h("button", { class: "link", type: "button", onclick: () => { step = "email"; draw(); } }, "Cancel"))
};

/** What changed for people coming from version 5, before anything is uploaded. */
const upgradeNote = () => h("div", { class: "card gate note" }, h("h2", {}, "What is different in version 6"),
  h("ul", {}, [
    "Pushes to GitHub now go through the CodeSync Pro server, so you need an account.",
    "Free: LeetCode and GeeksforGeeks sync without limits. Other platforms: 2 submissions a day each.",
    "Free: one import of your latest 10 LeetCode solutions.",
    "Premium: practice sheets, full history import and unlimited sync.",
    "Your settings, sheet ticks and waiting submissions are kept. Nothing is uploaded until you log in."
  ].map((t) => h("li", {}, t))));

function draw() {
  $("#gate").replaceChildren(...[box(STEPS[step]()), S.fromV5 && step === "email" ? upgradeNote() : null].filter(Boolean));
  $("#gate input:not([type=checkbox])")?.focus();
}
export function renderLogin(state) {
  S = state;
  const key = `${state.ended}|${state.fromV5}`;
  if (shown === key && $("#gate").childElementCount) return; // keep what is being typed
  shown = key;
  draw();
}
export function resetLogin() { step = "email"; limit = null; shown = ""; }
