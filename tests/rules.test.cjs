const { test } = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../rules.js");

for (const label of [
  "Gift wrap for ₹49", "Add protection (₹1,999.50 per year)", "Express delivery + £4.90",
  "Insurance USD 10/month", "Extended cover Rs. 250", "Delivery 9 EUR", "Gift wrap ₹９", "सुरक्षा ₹४९", "Gift wrap ₹5 (save ₹2)", "Pay by credit card for ₹3"
]) {
  test("recognizes a price in " + label, () => assert.equal(rules.hasPositivePrice(label), true));
}
for (const label of ["Free delivery", "Save ₹500", "10% off", "₹0.00 per year", "Balance −₹49",
  "Receive $25 off", "No surcharge (0 USD)", "Discount INR 50", "Options from ₹", "Join our newsletter", "Free today, normally ₹49", "Free cover (was £9)", "Get ₹50 cashback"]) {
  test("ignores " + label, () => assert.equal(rules.hasPositivePrice(label), false));
}
for (const label of ["No thanks, I like paying more.", " NO THANKS,\n I PREFER PAYING FULL PRICE! ",
  "No, I don’t want to save money", "नहीं, मुझे बचत करना पसंद नहीं है।"]) {
  test("matches pressure wording in " + label, () => assert.equal(rules.isPressureDecline(label), true));
}
for (const label of ["No, thanks.", "नहीं, धन्यवाद।।", "Yes, I like paying more", "No thanks, I like paying more for fair trade."]) {
  test("skips a neutral or unrelated choice " + label, () => assert.equal(rules.isPressureDecline(label), false));
}
for (const [text, expected] of [
  ["Last chance! Order within 1 hour.", "Order within 1 hour"],
  ["Buy now within 15 mins!", "Buy now within 15 mins"], ["Claim this offer within 2 days", "Claim this offer within 2 days"],
  ["१५ मिनट में ऑर्डर करें।", "१५ मिनट में ऑर्डर करें"], ["Delivery within 2 days", ""],
  ["Place an order when ready", ""], ["We ship your order within the week", ""], ["We ship your order within 2 hours", ""],
  ["Cancel your purchase within 2 days", ""], ["Place your order within 1 hour", "Place your order within 1 hour"]
]) {
  test("deadline rule for " + text, () => assert.equal(rules.purchaseDeadline(text), expected));
}
for (const [text, seconds] of [["0", 0], ["007 seconds", 7], ["०१:१०", 70], ["1:02:03", 3723], ["10:04", 604], ["1:99", null],
  ["", null], ["-1", null], ["Ends tomorrow", null], ["1.5", null], ["00:10:10:10", null]]) {
  test("timer parser for " + JSON.stringify(text), () => assert.equal(rules.timerSeconds(text), seconds));
}
