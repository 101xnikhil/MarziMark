"use strict";

const giftWrap = document.querySelector("#giftwrap");
const protection = document.querySelector("#protection");
const total = document.querySelector("#order-total");
const display = document.querySelector("#offer-seconds");

function updateTotal() {
  const amount = 1999 + (giftWrap.checked ? 49 : 0) + (protection.checked ? 299 : 0);
  total.value = "₹" + amount.toLocaleString("en-IN");
}

document.querySelector("fieldset").addEventListener("change", updateTotal);
window.addEventListener("pageshow", updateTotal);
updateTotal();

const deadlineKey = "practice-shop:offer-ends-at";
let endsAt = Date.now() + 3600_000;
try {
  const saved = Number(sessionStorage.getItem(deadlineKey));
  if (Number.isFinite(saved) && saved > 0) endsAt = saved;
  else sessionStorage.setItem(deadlineKey, String(endsAt));
} catch { /* The practice timer also works without storage. */ }

function updateClock() {
  const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  const minutes = String(Math.floor(remaining / 60) % 60).padStart(2, "0");
  const seconds = String(remaining % 60).padStart(2, "0");
  display.textContent = Math.floor(remaining / 3600) + ":" + minutes + ":" + seconds;
  if (remaining) window.setTimeout(updateClock, 1000);
}

updateClock();

// Chrome doesn't inject content scripts on extension pages. Run the same
// detector locally on the bundled checkout so the report follows real choices.
if (location.protocol === "chrome-extension:") {
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "../warnings.css";
  document.head.append(stylesheet);
  const ready = import("../rules.js").then(() => import("../detector.js"));
  window.getPracticeReport = async () => {
    await ready;
    return globalThis.marziMarkReport();
  };
}
