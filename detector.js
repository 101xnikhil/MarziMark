(() => {
  "use strict";
  if (!["text/html", "application/xhtml+xml"].includes(document.contentType)) return { unsupported: true };
  // Static injection and a toolbar click can reach the same isolated world.
  if (globalThis.marziMarkReport) return globalThis.marziMarkReport();

  const rules = globalThis.MarziMarkRules;
  const boxSelector = 'input[type="checkbox"], [role="checkbox"]';
  const buttonSelector = 'button, a[href], [role="button"], input[type="button"], input[type="submit"]';
  const blockSelector = 'p, li, div, section, main, aside, h1, h2, h3, h4, h5, h6, [role="alert"], [role="status"]';
  const timerSelector = '#offer-seconds, [role="timer"], [data-countdown-seconds]';
  const candidates = [boxSelector, buttonSelector, blockSelector, timerSelector].join(",");
  const excluded = 'script, style, template, noscript, [hidden], [aria-hidden="true"], [contenteditable]:not([contenteditable="false"])';
  const notes = new WeakSet();
  const findings = new Map();
  const checkedBeforeUserChoice = new WeakMap();
  const timerGains = new Map();
  const storageKey = "marzimark:countdowns:v1";
  const navigation = performance.getEntriesByType("navigation")[0];
  const firstRoute = routeKey();
  const baseline = readBaseline();
  const pending = new Set();
  const added = new Set();
  const changedIds = new Set();
  let scheduled = 0;

  function routeKey() {
    // Keep opaque page identifiers, including SPA routes, out of the stored text.
    let hash = 2166136261;
    for (const character of location.href) {
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    }
    return hash >>> 0;
  }

  function readBaseline() {
    if (navigation?.type !== "reload") return new Map();
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (saved?.route === firstRoute && Array.isArray(saved.timers)) {
        return new Map(saved.timers.slice(0, 32).filter(pair => Array.isArray(pair) &&
          typeof pair[0] === "string" && Number.isSafeInteger(pair[1]) && pair[1] >= 0));
      }
    } catch { /* Restricted or unavailable storage only affects timer comparisons. */ }
    return new Map();
  }

  function visible(element) {
    return element.isConnected && !element.closest(excluded) && element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === "visible";
  }

  // Read short pieces of page copy. Skip nested blocks when examining a deadline,
  // so a single sentence is attributed to one block even on deeply wrapped pages.
  function copy(element, { skipBlocks = false, rendered = false } = {}) {
    let text = "";
    let visited = 0;
    function visit(parent, depth) {
      if (depth > 16) return;
      for (const child of parent.childNodes) {
        if (++visited > 100 || text.length >= 512) break;
        if (child.nodeType === Node.TEXT_NODE) {
          text += child.data.slice(0, 512 - text.length);
        } else if (child instanceof Element && !notes.has(child) && !child.matches(excluded + ", del, s") &&
                   !(skipBlocks && child.matches(blockSelector + "," + buttonSelector))) {
          if (rendered) {
            const style = getComputedStyle(child);
            if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") continue;
          }
          if (child.tagName === "BR") text += " ";
          visit(child, depth + 1);
        }
      }
    }
    visit(element, 0);
    return rules.normalize(text);
  }

  function references(element) {
    return (element.getAttribute("aria-labelledby") || "").split(/\s+/)
      .map(id => document.getElementById(id)).filter(Boolean);
  }

  function paidOption(box) {
    const native = box instanceof HTMLInputElement;
    const checked = native ? box.checked : box.getAttribute("aria-checked") === "true";
    if (!checked || checkedBeforeUserChoice.get(box) === false) return;
    const labels = Array.from(box.labels || []);
    const priceLabels = [...new Set([...labels.filter(visible), ...references(box)])]
      .filter(label => !label.closest(excluded));
    const names = [box.getAttribute("aria-label"), ...priceLabels.map(label => copy(label, { rendered: true }))];
    if (!native) names.push(copy(box, { rendered: true }));
    const text = [...new Set(names.filter(Boolean))].join(" ");
    if (!rules.hasPositivePrice(text)) return;
    const label = priceLabels.find(visible);
    if (!label && !visible(box)) return;
    // A referenced price may also appear in a basket summary. Keep its note by the option.
    return { kind: "paid", anchor: labels.find(visible) || (visible(box) ? box : label),
      sample: text, message: "This paid option was already selected." };
  }

  function pressureButton(button) {
    const name = button.getAttribute("aria-label") || references(button).map(label => copy(label)).join(" ");
    const text = name || (button instanceof HTMLInputElement ? button.value : copy(button));
    if (!rules.isPressureDecline(text) || !visible(button)) return;
    if (!name && !(button instanceof HTMLInputElement) && !rules.isPressureDecline(copy(button, { rendered: true }))) return;
    return { kind: "pressure", anchor: button, sample: text,
      message: "This wording may pressure you to accept." };
  }

  function timerKey(timer) {
    if (timer.id) return "id:" + timer.id;
    return document.querySelectorAll(timerSelector).length === 1 ? "single" : null;
  }

  function seconds(timer) {
    return rules.timerSeconds(timer.getAttribute("data-countdown-seconds") || copy(timer));
  }

  function resetTimer(timer) {
    if (!visible(timer)) return;
    const value = seconds(timer);
    if (value === null) return;
    const key = timerKey(timer);
    if (baseline.has(key)) {
      const gain = value - baseline.get(key);
      if (gain > 0) timerGains.set(key, gain);
      baseline.delete(key);
    }
    const gain = timerGains.get(key);
    if (gain) {
      const sample = "Gained " + gain + (gain === 1 ? " second" : " seconds") + " after refresh";
      return { kind: "timer", anchor: timer, sample, message: sample + "." };
    }
  }

  function evaluate(element) {
    if (!element.isConnected || notes.has(element) || element.closest(excluded)) return;
    if (element.matches(boxSelector)) return paidOption(element);
    if (element.matches(buttonSelector)) return pressureButton(element);
    if (element.matches(timerSelector)) return resetTimer(element);
    if (element.matches(blockSelector)) {
      if (!rules.purchaseDeadline(copy(element, { skipBlocks: true })) || !visible(element)) return;
      const sample = rules.purchaseDeadline(copy(element, { skipBlocks: true, rendered: true }));
      if (sample) {
        return { kind: "deadline", anchor: element, sample, message: "This offer uses a purchase deadline." };
      }
    }
  }

  function reconcile(element) {
    const previous = findings.get(element);
    const result = evaluate(element);
    if (!result) {
      previous?.note.remove();
      findings.delete(element);
      return;
    }
    const anchor = result.anchor.closest('label, button, a[href], [role="button"], [role="checkbox"]') || result.anchor;
    const message = "MarziMark · " + result.message;
    const sibling = anchor.nextSibling;
    const existingNote = sibling instanceof HTMLSpanElement && sibling.dataset.marzimarkNote === "1" &&
      sibling.textContent === message ? sibling : null;
    const note = previous?.note || existingNote || document.createElement("span");
    if (!previous) {
      notes.add(note);
      note.dataset.marzimarkNote = "1";
      note.lang = "en";
    }
    if (note.textContent !== message) note.textContent = message;
    if (!note.isConnected || previous?.anchor !== anchor || note.parentNode !== anchor.parentNode) anchor.after(note);
    findings.set(element, { ...result, anchor, note });
  }

  function queueSubtree(root) {
    if (root instanceof Element) queueElement(root);
    for (const element of root.querySelectorAll(candidates + ", label, [id]")) queueElement(element);
  }

  function queueElement(element) {
    if (element.id) changedIds.add(element.id);
    if (element.matches(candidates)) pending.add(element);
    if (element instanceof HTMLLabelElement && element.control) pending.add(element.control);
  }

  let currentRoute = firstRoute;
  function flush() {
    clearTimeout(scheduled);
    scheduled = 0;
    const route = routeKey();
    if (currentRoute !== route) {
      baseline.clear();
      timerGains.clear();
      currentRoute = route;
    }
    for (const root of added) {
      if (!root.isConnected) continue;
      let parent = root.parentElement;
      while (parent && !added.has(parent)) parent = parent.parentElement;
      if (!parent) queueSubtree(root);
    }
    added.clear();
    if (changedIds.size) {
      for (const control of document.querySelectorAll("[aria-labelledby]")) {
        if (control.getAttribute("aria-labelledby").split(/\s+/).some(id => changedIds.has(id))) pending.add(control);
      }
      changedIds.clear();
    }
    // Site renderers may replace a label, its note, or the entire checkout.
    for (const element of findings.keys()) pending.add(element);
    for (const element of pending) reconcile(element);
    pending.clear();
  }

  function scan() {
    for (const element of document.querySelectorAll(candidates)) pending.add(element);
    flush();
  }

  function related(element) {
    if (!element || notes.has(element)) return;
    for (const selector of [blockSelector, buttonSelector, timerSelector, boxSelector]) {
      const match = element.closest(selector);
      if (match) pending.add(match);
    }
    const label = element.closest("label");
    if (label?.control) pending.add(label.control);
    for (let node = element; node; node = node.parentElement) {
      if (node.id) changedIds.add(node.id);
    }
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      if (!target || notes.has(target)) continue;
      if (record.type === "childList") {
        const changed = [...record.addedNodes, ...record.removedNodes];
        if (changed.every(node => notes.has(node))) continue;
        for (const node of record.addedNodes) {
          if (node instanceof Element && !notes.has(node)) {
            added.add(node);
          }
        }
        for (const node of record.removedNodes) {
          if (!(node instanceof Element) || notes.has(node)) continue;
          if (node.id) changedIds.add(node.id);
          for (const ref of node.querySelectorAll("[id]")) changedIds.add(ref.id);
        }
      }
      if (record.attributeName === "id" && record.oldValue) changedIds.add(record.oldValue);
      if (record.type === "attributes") added.add(target);
      related(target);
    }
    if ((pending.size || added.size || changedIds.size || [...findings.keys()].some(node => !node.isConnected)) && !scheduled) {
      scheduled = setTimeout(flush, 60);
    }
  });

  document.addEventListener("change", event => {
    const box = event.target;
    if (box instanceof HTMLInputElement && box.matches(boxSelector)) {
      if (event.isTrusted && !checkedBeforeUserChoice.has(box)) checkedBeforeUserChoice.set(box, !box.checked);
      reconcile(box);
    }
  }, true);

  function rememberCustomChoice(event) {
    if (!event.isTrusted || (event.type === "keydown" && ![" ", "Enter"].includes(event.key))) return;
    const box = event.target instanceof Element && event.target.closest('[role="checkbox"]');
    if (box && !checkedBeforeUserChoice.has(box)) {
      checkedBeforeUserChoice.set(box, box.getAttribute("aria-checked") === "true");
    }
  }
  document.addEventListener("click", rememberCustomChoice, true);
  document.addEventListener("keydown", rememberCustomChoice, true);

  window.addEventListener("pagehide", () => {
    try {
      const timers = [];
      for (const timer of document.querySelectorAll(timerSelector)) {
        if (!visible(timer)) continue;
        const key = timerKey(timer);
        const value = seconds(timer);
        if (key && value !== null) timers.push([key, value]);
        if (timers.length === 32) break;
      }
      if (timers.length) sessionStorage.setItem(storageKey, JSON.stringify({ route: routeKey(), timers }));
      else sessionStorage.removeItem(storageKey);
    } catch { /* Some origins disable web storage. */ }
  });

  function report() {
    scan();
    const groups = {};
    for (const kind of ["paid", "pressure", "deadline", "timer"]) groups[kind] = { count: 0, samples: [] };
    for (const { kind, sample } of findings.values()) {
      const group = groups[kind];
      group.count++;
      if (group.samples.length < 5) group.samples.push(sample.slice(0, 160));
    }
    return { active: true, paidCount: groups.paid.count, groups };
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id === chrome.runtime.id && message?.type === "check-status") respond(report());
  });
  observer.observe(document, {
    childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true,
    attributeFilter: ["aria-checked", "checked", "type", "value", "for", "id", "role", "href", "aria-label",
      "aria-labelledby", "aria-hidden", "hidden", "class", "style", "open", "contenteditable", "data-countdown-seconds"]
  });
  globalThis.marziMarkReport = report;
  return report();
})();
