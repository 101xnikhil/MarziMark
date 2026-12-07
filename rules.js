/* Shared by the isolated content script and the Node test runner. */
(() => {
  function normalize(text) {
    return text.normalize("NFKC").replace(/[\s\u200b]+/gu, " ").trim();
  }

  function decimalDigits(text) {
    return text.replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966));
  }

  const currency = "(?:[₹$£€]|\\b(?:INR|USD|GBP|EUR|Rs\\.?))";
  const amount = "(\\d+(?:,\\d+)*(?:\\.\\d+)?)(?![\\d.,]\\d)";
  const prefixPrice = new RegExp(currency + "\\s*" + amount, "giu");
  const suffixPrice = new RegExp(amount + "\\s*(?:[₹$£€]|(?:INR|USD|GBP|EUR)\\b)", "giu");

  function hasPositivePrice(text) {
    const label = decimalDigits(normalize(text));
    for (const pattern of [prefixPrice, suffixPrice]) {
      for (const match of label.matchAll(pattern)) {
        const before = label.slice(0, match.index);
        const after = label.slice(match.index + match[0].length);
        if (/[-−]\s*$|\b(?:save(?: up to)?|discount|cashback|refund|credit|was|normally|worth|originally)(?: of)?[:\s]*$/i.test(before)) continue;
        if (/^\s*(?:off|cashback|discount|refund|credit|savings)\b/i.test(after)) continue;
        if (Number(match[1].replaceAll(",", "")) > 0) return true;
      }
    }
    return false;
  }

  const declines = new Set([
    "no thanks i like paying more",
    "no thanks i prefer paying full price",
    "no thanks i hate saving money",
    "no i don't want to save money",
    "नहीं मुझे बचत करना पसंद नहीं है",
    "नहीं मुझे पूरे पैसे देना पसंद है"
  ]);

  function isPressureDecline(text) {
    return declines.has(normalize(text).toLowerCase().replace(/[’‘]/g, "'")
      .replace(/[,.!?।…]/gu, "").replace(/\s+/gu, " ").trim());
  }

  function purchaseDeadline(text) {
    const label = normalize(text);
    const match = label.match(/\b(?:(?:place|complete) (?:your|the|an) order|order|buy|purchase|checkout|check out|claim (?:this|your|the) offer)\s+(?:now\s+)?within\s+\d+(?:\.\d+)?\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?|days?)\b|[\d०-९]+\s*(?:मिनट|घंटे|घंटों|दिन)\s+(?:के अंदर|में)\s+(?:ऑर्डर|खरीदारी)\s+करें/iu);
    if (!match) return "";
    const prefix = label.slice(0, match.index);
    if (/^(?:order|purchase|checkout)\b/i.test(match[0]) &&
        /\b(?:your|our|their|my|its|an?|the|this|each|per|every)\s+$/i.test(prefix)) return "";
    return match[0];
  }

  function timerSeconds(text) {
    const value = decimalDigits(normalize(text));
    if (/^\d{1,7}(?:\s*(?:seconds?|secs?|s))?$/i.test(value)) return parseInt(value, 10);
    if (!/^\d{1,3}(?::[0-5]\d){1,2}$/.test(value)) return null;
    return value.split(":").reduce((seconds, part) => seconds * 60 + Number(part), 0);
  }

  const rules = { normalize, hasPositivePrice, isPressureDecline, purchaseDeadline, timerSeconds };
  if (typeof module !== "undefined") module.exports = rules;
  else globalThis.MarziMarkRules = rules;
})();
