import { $, h, icon, send, busy, toast, ago } from "../ui/common.js";
import { PLATFORMS } from "../lib/platforms.js";

let S;
let offer = null;
let open = null; // { order, payee, qr }
let loading = false;

const rupees = (paise) => `₹${(paise / 100).toLocaleString("en-IN")}`;
const date = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const validity = (days) => (days == null ? "lifetime" : days % 365 === 0 ? `${days / 365} year${days === 365 ? "" : "s"}` : `${days} days`);

const ROWS = [
  ["LeetCode and GeeksforGeeks sync", "Unlimited", "Unlimited"],
  ["Codeforces, CodeChef, HackerRank, CSES sync", "2 a day on each", "Unlimited"],
  ["History import", "Latest 10 LeetCode solutions, once", "Full history, all 6 platforms"],
  ["Practice sheets", false, "All 6 sheets, saved on every device"],
  ["Devices", "2", "2"]
];
const cell = (v) => h("td", {}, v === false ? h("span", { class: "muted" }, "Not included") : v);

function planCard() {
  const { plan, usage } = S.me;
  const premium = plan.code !== "free";
  const limits = Object.entries(plan.dailyLimits).filter(([p]) => p in PLATFORMS);
  return h("div", { class: "card" },
    h("div", { class: "row between wrap" }, h("h2", {}, premium ? "You have Premium" : "You are on the Free plan"), h("span", { class: `pill ${premium ? "green" : ""}` }, plan.name)),
    h("p", { class: "sub" }, premium ? (plan.endsAt ? `Active until ${date(plan.endsAt)}.` : "Active for life.") : "Today's pushes on limited platforms (resets at midnight, Indian time):"),
    premium ? null : h("div", { class: "uses" }, limits.map(([p, n]) => h("div", {}, h("span", {}, PLATFORMS[p].label), h("b", {}, `${usage[p] || 0} of ${n}`),
      h("div", { class: "bar" }, h("i", { style: `width:${Math.min(100, ((usage[p] || 0) / n) * 100)}%;background:var(--p-${p})` }))))));
}

function compareCard() {
  return h("div", { class: "card flush" }, h("div", { class: "scroll" }, h("table", { class: "compare" },
    h("tr", {}, h("th", {}, "What you get"), h("th", {}, "Free"), h("th", {}, "Premium")),
    ROWS.map(([name, free, pro]) => h("tr", {}, h("td", {}, h("b", {}, name)), cell(free), cell(pro))))));
}

async function begin(btn) {
  await busy(btn, async () => {
    open = await send("CREATE_ORDER");
    draw();
  });
}

function payCard() {
  const last = S.me.order;
  const renew = S.me.plan.code !== "free";
  if (last?.status === "submitted") {
    return h("div", { class: "card pay" }, h("div", { class: "grow" },
      h("h2", {}, "Payment is being checked"),
      h("p", { class: "sub" }, `Order ${last.reference}, ${rupees(last.amount)}. Premium turns on after the payment is found in the bank account. This is done by a person, so it can take some hours.`),
      h("div", { class: "row wrap" }, h("button", { class: "btn", type: "button", onclick: (e) => busy(e.currentTarget, async () => { await send("REFRESH_ME"); toast("Status is up to date."); }) }, "Check again"),
        h("a", { class: "btn", href: `mailto:ankushdixit29@gmail.com?subject=${encodeURIComponent(`CodeSync Pro payment ${last.reference}`)}` }, "Contact support"))));
  }
  const rejected = last?.status === "rejected" ? h("p", { class: "bad" }, `Your last payment (${last.reference}) was not approved: ${last.reason}`) : null;
  if (!offer) return h("div", { class: "card" }, h("p", { class: "sub" }, loading ? "Loading the price…" : "The price could not be loaded."), h("button", { class: "btn", type: "button", hidden: loading, onclick: loadOffer }, "Try again"));
  if (!offer.onSale) return h("div", { class: "card" }, h("h2", {}, "Premium is not on sale yet"), rejected, h("p", { class: "sub" }, "It will appear here as soon as it is available."));
  if (!open) {
    return h("div", { class: "card pay" }, h("div", { class: "grow" }, h("h2", {}, renew ? "Extend Premium" : "Get Premium"), rejected,
      h("p", { class: "price" }, h("b", {}, rupees(offer.price)), h("span", { class: "sub" }, ` for ${validity(offer.days)}`)),
      renew ? h("p", { class: "sub" }, "The new time is added to what you have left.") : null,
      h("button", { class: "btn primary", type: "button", onclick: (e) => begin(e.currentTarget) }, "Pay with UPI")));
  }
  const { order, payee, qr } = open;
  return h("div", { class: "card pay" },
    h("figure", {}, h("img", { src: qr, alt: `UPI QR code of ${payee}` }), h("figcaption", {}, h("b", {}, payee))),
    h("div", { class: "grow" },
      h("h2", {}, `Pay ${rupees(order.amount)}`),
      h("ol", {},
        h("li", {}, "Scan the QR in any UPI app. The name shown must be ", h("b", {}, payee), "."),
        h("li", {}, "Pay exactly ", h("b", {}, rupees(order.amount)), " and write ", h("button", { class: "ref", type: "button", title: "Copy", onclick: () => navigator.clipboard.writeText(order.reference).then(() => toast("Reference copied.")) }, order.reference), " in the note."),
        h("li", {}, "Enter the UTR (transaction ID) from the payment details here.")),
      h("form", { class: "row wrap", onsubmit: (e) => { e.preventDefault(); busy($("#utrSend"), async () => {
        await send("SEND_UTR", { id: order.id, utr: $("#utr").value });
        open = null;
        toast("Thank you. Your payment is being checked.");
      }); } },
        h("input", { id: "utr", required: true, minlength: "8", maxlength: "40", placeholder: "12-digit UTR", "aria-label": "UTR or transaction ID", autocomplete: "off" }),
        h("button", { class: "btn primary", id: "utrSend", type: "submit" }, "I have paid")),
      h("p", { class: "muted hint" }, `Never share your UPI PIN. The order is valid until ${new Date(order.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.`)));
}

function draw() {
  const typed = $("#utr")?.value;
  $("#premium").replaceChildren(planCard(), payCard(), compareCard());
  if (typed && $("#utr")) $("#utr").value = typed;
}
async function loadOffer() {
  loading = true;
  draw();
  try {
    offer = await send("GET_OFFER");
  } catch (err) {
    toast(err.message, true);
  }
  loading = false;
  draw();
}
export function renderPremium(state) {
  S = state;
  if (offer || loading) return draw();
  loadOffer();
}

export const lockCard = (title, text) => h("div", { class: "card locked" }, icon("lock"), h("h2", {}, title), h("p", { class: "sub" }, text), h("a", { class: "btn primary", href: "#premium" }, "See Premium"));
