"use strict";

const categories = {
  paid: "Preselected paid options",
  pressure: "Pressure wording",
  deadline: "Purchase deadlines",
  timer: "Countdown increases"
};
const breakdown = document.querySelector("#breakdown");
const scan = document.querySelector("#scan");
const practice = document.querySelector("#practice");
const site = document.querySelector("#site");
const help = document.querySelector("#help");
const statusLine = document.querySelector("#status");
const manifest = chrome.runtime.getManifest();
const practiceUrl = chrome.runtime.getURL("practice/checkout.html");
document.querySelector("#version").textContent = "v" + manifest.version;

function span(className, text) {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function categoryRow(kind, group) {
  const row = document.createElement(group.count ? "details" : "div");
  row.className = "row " + kind;
  const label = document.createElement(group.count ? "summary" : "div");
  if (!group.count) label.className = "empty-row";
  const dot = span("dot", "");
  const arrow = span("arrow", "");
  dot.setAttribute("aria-hidden", "true");
  arrow.setAttribute("aria-hidden", "true");
  label.append(dot, span("name", categories[kind]), span("count", group.count), arrow);
  row.append(label);
  if (group.count) {
    const list = document.createElement("ul");
    for (const sample of group.samples) {
      const item = document.createElement("li");
      item.textContent = sample;
      list.append(item);
    }
    if (group.count > group.samples.length) {
      const more = document.createElement("li");
      more.textContent = (group.count - group.samples.length) + " more on this page";
      list.append(more);
    }
    row.append(list);
  }
  return row;
}

class ScanError extends Error {
  constructor(title, detail, offerPractice = false) {
    super(detail);
    this.title = title;
    this.offerPractice = offerPractice;
  }
}

function protectedPage() {
  return new ScanError("Open a shopping page", "Chrome blocks scans here. Once you’re on the shop’s page, click MarziMark in your toolbar.", true);
}

function siteLabel(address) {
  if (!address) return "Current tab";
  const url = new URL(address);
  if (url.protocol === "file:") return "Local file";
  if (url.protocol === "chrome-extension:") return url.origin + url.pathname === practiceUrl ? "Practice checkout" : "Extension page";
  if (url.protocol === "chrome:") return "chrome://" + url.hostname;
  return url.hostname || "Browser page";
}

function explainFailure(error) {
  if (error instanceof ScanError) return error;
  const reason = error?.message || "Chrome returned no details.";
  if (/extensions gallery|chrome web store|chrome(?:-extension)?:\/\//i.test(reason)) {
    return protectedPage();
  }
  if (/cannot access|requires permission|missing host permission/i.test(reason)) {
    return new ScanError("Site access needed", "Open the site's Extensions menu, allow MarziMark to read this site, then scan again.");
  }
  if (/frame.*removed|no (?:tab|frame|document) with|tab was closed/i.test(reason)) {
    return new ScanError("The page changed", "Wait for the page to finish opening, then scan again.");
  }
  return new ScanError("Scan interrupted", "Wait for the page to finish loading, then try again.");
}

async function scanTab(tab) {
  if (!Number.isInteger(tab?.id)) throw new ScanError("No active tab", "Open a shopping page and click MarziMark in your toolbar.", true);
  if (tab.url) {
    const url = new URL(tab.url);
    if (url.origin + url.pathname === practiceUrl) {
      const [view] = chrome.extension.getViews({ type: "tab", tabId: tab.id });
      if (view?.getPracticeReport) return view.getPracticeReport();
      throw new ScanError("Checkout is opening", "Try again when the practice checkout has loaded.");
    }
    if (!["http:", "https:", "file:"].includes(url.protocol) || url.hostname === "chromewebstore.google.com" ||
        (url.hostname === "chrome.google.com" && url.pathname.startsWith("/webstore"))) {
      throw protectedPage();
    }
    if (url.protocol === "file:" && !await chrome.extension.isAllowedFileSchemeAccess()) {
      throw new ScanError("File access is off", "Open MarziMark's details in chrome://extensions and turn on “Allow access to file URLs”, then scan this file again.");
    }
  }

  try {
    const reply = await chrome.tabs.sendMessage(tab.id, { type: "check-status" }, { frameId: 0 });
    if (reply?.active) return reply;
  } catch (error) {
    // The first scan of each document starts the detector below.
    if (!/receiving end does not exist|could not establish connection|message (?:port|channel) closed/i.test(error.message)) throw error;
  }

  const target = { tabId: tab.id, frameIds: [0] };
  const [injection] = await chrome.scripting.executeScript({ target, files: ["rules.js", "detector.js"] });
  if (injection?.result?.unsupported) {
    throw new ScanError("HTML page needed", "Open the shop’s checkout page to check its options and offers.", true);
  }
  if (!injection?.result?.active) {
    throw new ScanError("Detector could not start", "Try scanning again after the page finishes loading.");
  }
  // Keep the stylesheet on the same document if the tab navigates during startup.
  const styleTarget = injection.documentId ? { tabId: tab.id, documentIds: [injection.documentId] } : target;
  await chrome.scripting.insertCSS({ target: styleTarget, files: ["warnings.css"] });
  return injection.result;
}

async function showStatus() {
  document.body.dataset.state = "loading";
  scan.disabled = true;
  scan.hidden = false;
  scan.firstElementChild.textContent = "Scanning…";
  practice.hidden = true;
  help.hidden = true;
  breakdown.hidden = true;
  statusLine.textContent = "Checking this page…";
  site.textContent = "Current tab";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    site.textContent = siteLabel(tab?.url);
    const reply = await scanTab(tab);
    const rows = Object.keys(categories).map(kind => categoryRow(kind, reply.groups[kind]));
    const total = Object.values(reply.groups).reduce((sum, group) => sum + group.count, 0);
    if (total) {
      statusLine.replaceChildren(span("signal-count", total), total === 1 ? " signal found" : " signals found");
    } else {
      statusLine.textContent = "No signals found";
    }
    help.textContent = total ? "Click a row with a count to read the matching text." : "None of the four checks matched this page.";
    help.hidden = false;
    breakdown.replaceChildren(...rows);
    breakdown.hidden = false;
    practice.hidden = tab.url === practiceUrl;
    document.body.dataset.state = "report";
  } catch (error) {
    const failure = explainFailure(error);
    statusLine.textContent = failure.title;
    help.textContent = failure.message;
    help.hidden = false;
    breakdown.replaceChildren();
    breakdown.hidden = true;
    document.body.dataset.state = "unavailable";
    scan.hidden = failure.offerPractice;
    practice.hidden = false;
  } finally {
    scan.disabled = false;
    scan.firstElementChild.textContent = "Scan again";
  }
}

scan.addEventListener("click", showStatus);
showStatus();
