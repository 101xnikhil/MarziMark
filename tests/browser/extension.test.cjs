const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFileSync, mkdtempSync, realpathSync, rmSync } = require("node:fs");
const { createServer } = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { version } = require("../../package.json");

const root = path.resolve(__dirname, "../..");
const checkout = readFileSync(path.join(root, "practice/checkout.html"), "utf8");
const practiceAssets = new Map([
  ["/checkout.js", ["practice/checkout.js", "text/javascript"]],
  ["/checkout.css", ["practice/checkout.css", "text/css"]],
  ["/icons/48.png", ["icons/48.png", "image/png"]]
]);
const note = '[data-marzimark-note="1"]';
const temp = realpathSync(mkdtempSync(path.join(os.tmpdir(), "marzimark-e2e-")));
const unpacked = path.join(temp, "extension");
let context, server, base, controls, shop, welcome, browserSession, extensionId, shopTarget;
const errors = [];

before(async () => {
  execFileSync("python3", ["scripts/package.py"], { cwd: root });
  execFileSync("python3", ["-m", "zipfile", "-e", path.join(root, "dist", "MarziMark-" + version + ".zip"), unpacked]);
  server = createServer((req, res) => {
    const page = req.url.split("?")[0];
    if (practiceAssets.has(page)) {
      const [file, type] = practiceAssets.get(page);
      res.writeHead(200, { "Content-Type": type });
      return res.end(readFileSync(path.join(root, file)));
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    if (page === "/practice") return res.end(checkout);
    if (page === "/timer") return res.end('<main>Offer ends in <span role="timer" id="offer">01:00</span></main>');
    res.end("<!doctype html><html lang=en><title>Local checkout</title><main><h1>Checkout</h1></main></html>");
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
  context = await chromium.launchPersistentContext(path.join(temp, "profile"), {
    channel: "chromium", headless: true,
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"]
  });
  context.setDefaultTimeout(5000);
  context.on("weberror", event => errors.push(event.error().message));
  shop = context.pages()[0];
  await shop.goto(base + "/practice");
  browserSession = await context.browser().newBrowserCDPSession();
  const tabs = await browserSession.send("Target.getTargets", { filter: [{ type: "tab" }] });
  shopTarget = tabs.targetInfos[0].targetId;
  const firstInstallTab = context.waitForEvent("page");
  extensionId = (await browserSession.send("Extensions.loadUnpacked", { path: unpacked })).id;
  welcome = await firstInstallTab;
  controls = await context.newPage();
  await controls.goto("chrome-extension://" + extensionId + "/popup.html");
  await shop.bringToFront();
});

after(async () => {
  try {
    await context?.close();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    assert.deepEqual(errors, [], "Unexpected uncaught browser exceptions");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

async function countNotes(expected) {
  await shop.waitForFunction(({ note, expected }) => document.querySelectorAll(note).length === expected, { note, expected });
}

async function clickToolbar() {
  await browserSession.send("Extensions.triggerAction", { id: extensionId, targetId: shopTarget });
  try {
    await controls.waitForFunction(() => chrome.extension.getViews({ type: "popup" })
      .some(view => ["report", "unavailable"].includes(view.document.body?.dataset.state)));
    return await controls.evaluate(() => chrome.extension.getViews({ type: "popup" })[0]
      .document.querySelector("#status").textContent);
  } finally {
    await controls.evaluate(() => chrome.extension.getViews({ type: "popup" }).forEach(view => view.close()));
    await controls.waitForFunction(() => chrome.extension.getViews({ type: "popup" }).length === 0);
  }
}

async function go(page = "/") {
  await shop.goto(base + page);
  await clickToolbar();
}

async function scanReport() {
  // Exercise the packaged popup's regular scan button and its real tabs message.
  if (await controls.locator("#scan").isHidden()) {
    await controls.reload();
  } else {
    await controls.evaluate(() => document.querySelector("#scan").click());
  }
  await controls.waitForFunction(() => !document.querySelector("#scan").disabled);
  return controls.locator("#status").textContent();
}

test("first install opens an interactive practice checkout with toolbar instructions", async () => {
  await welcome.waitForURL("chrome-extension://" + extensionId + "/practice/checkout.html");
  await welcome.waitForSelector(note);
  assert.equal(await welcome.locator(note).count(), 2);
  assert.equal(await welcome.getByRole("heading", { name: "Scan your own checkout" }).count(), 1);
  await welcome.getByRole("checkbox", { name: /gift wrap/ }).uncheck();
  assert.equal(await welcome.locator("#order-total").textContent(), "₹1,999");
  await welcome.close();
});

test("toolbar starts the detector on an already-open checkout and preserves the page", async () => {
  await shop.locator("#protection").evaluate(box => { box.dataset.visit = "before-install"; });
  await countNotes(0);
  assert.equal(await clickToolbar(), "2 signals found");
  await countNotes(2);
  assert.equal(await shop.locator("#protection").getAttribute("data-visit"), "before-install");
  assert.equal(await shop.locator(note).first().evaluate(el => getComputedStyle(el).display), "inline-flex");
  assert.equal(await scanReport(), "2 signals found");
  await countNotes(2);
});

test("practice checkout gets two inline signals while keeping the original choices intact", async () => {
  await go("/practice");
  await countNotes(2);
  assert.equal(await shop.locator("#giftwrap").isChecked(), true);
  assert.equal(await shop.locator("#protection").isChecked(), false);
  assert.equal(await scanReport(), "2 signals found");
  assert.deepEqual(await controls.locator(".count").allTextContents(), ["1", "0", "1", "0"]);
  await controls.evaluate(() => document.querySelector(".paid summary").click());
  assert.equal(await controls.locator(".paid li").textContent(), "Add gift wrap for ₹49");
  assert.equal(await controls.locator(".paid").getAttribute("open"), "");
  await shop.locator("#giftwrap").uncheck();
  await countNotes(1);
  await shop.locator("#protection").check();
  await countNotes(1);
  assert.equal(await scanReport(), "1 signal found");
  await shop.locator("#giftwrap").check();
  await countNotes(2);
  await shop.reload();
  await countNotes(0);
  assert.equal(await clickToolbar(), "2 signals found");
  await countNotes(2);
  assert.equal(await scanReport(), "2 signals found");
});

test("overlapping script starts keep a single set of warnings and listeners", async () => {
  await go("/practice");
  await countNotes(2);
  await browserSession.send("Extensions.triggerAction", { id: extensionId, targetId: shopTarget });
  try {
    const counts = await controls.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["rules.js", "detector.js"] });
      return Object.fromEntries(Object.entries(injection.result.groups).map(([kind, group]) => [kind, group.count]));
    });
    assert.deepEqual(counts, { paid: 1, pressure: 0, deadline: 1, timer: 0 });
    await countNotes(2);
    await shop.locator("#giftwrap").uncheck();
    await countNotes(1);
  } finally {
    await controls.evaluate(() => chrome.extension.getViews({ type: "popup" }).forEach(view => view.close()));
  }
});

test("late insertion, label changes, hidden sections, and removal update inline notes", async () => {
  await go();
  await shop.locator("main").evaluate(main => {
    main.insertAdjacentHTML("beforeend", '<section id="cart"><label><input type="checkbox" checked>Cover for £4.50 per month</label><button>नहीं, मुझे बचत करना पसंद नहीं है।</button><p>Order <strong>within 10 mins</strong></p></section>');
  });
  await countNotes(3);
  assert.equal(await scanReport(), "3 signals found");
  await shop.locator("#cart").evaluate(cart => { cart.hidden = true; });
  await countNotes(0);
  await shop.locator("#cart").evaluate(cart => { cart.hidden = false; });
  await countNotes(3);
  await shop.locator("label").evaluate(label => { label.lastChild.data = "Free cover"; });
  await countNotes(2);
  await shop.locator("button").evaluate(button => { button.textContent = "No thanks"; });
  await countNotes(1);
  await shop.locator("#cart").evaluate(cart => cart.remove());
  await countNotes(0);
  assert.equal(await scanReport(), "No signals found");
});

test("associated prices and accessible button names survive replacement and rescans", async () => {
  await go();
  await shop.locator("main").evaluate(main => {
    main.insertAdjacentHTML("beforeend", '<input type="checkbox" id="box" checked aria-labelledby="cost"><section><span id="cost">Free</span></section><a href="#skip" role="button" aria-label="No thanks, I like paying more.">Skip</a>');
  });
  await countNotes(1);
  await shop.locator("#cost").evaluate(node => { node.textContent = "Cover for USD 8"; });
  await countNotes(2);
  assert.equal(await scanReport(), "2 signals found");
  assert.equal(await scanReport(), "2 signals found");
  await countNotes(2);
  await shop.locator("#cost").evaluate(node => { node.outerHTML = '<span id="cost">Free</span>'; });
  await countNotes(1);
});

test("custom checkbox choices and script-initialized native checkboxes are distinguished from opt-ins", async () => {
  await go();
  await shop.locator("main").evaluate(main => {
    main.insertAdjacentHTML("beforeend", '<button role="checkbox" aria-checked="false">Add cover ₹25</button><label><input type="checkbox">Gift wrap ₹20</label>');
    main.querySelector("button").onclick = event => {
      const box = event.currentTarget;
      box.setAttribute("aria-checked", String(box.getAttribute("aria-checked") !== "true"));
    };
    main.querySelector("input").checked = true;
  });
  await countNotes(1);
  await shop.getByRole("checkbox", { name: "Add cover ₹25" }).click();
  assert.equal(await scanReport(), "1 signal found");
  await shop.locator("main").evaluate(main => {
    main.insertAdjacentHTML("beforeend", '<div role="checkbox" aria-checked="true" aria-label="Express delivery £5"></div>');
    main.querySelector("div").textContent = "Express";
  });
  await countNotes(2);
});

test("HTTPS checkout ignores crossed-out prices and hidden offers, then detects visible prices", async () => {
  const address = "https://checkout.example.test/order";
  await shop.route(address, route => route.fulfill({
    contentType: "text/html; charset=utf-8",
    body: '<style>.old { display: none }</style><main><label><input type="checkbox" checked>Free wrap <del>₹19</del><span class="old">₹10</span></label><p>Checkout <span class="old">Order within 2 mins</span></p></main>'
  }));
  await shop.goto(address);
  assert.equal(await clickToolbar(), "No signals found");
  assert.equal(await scanReport(), "No signals found");
  await countNotes(0);
  await shop.locator("label span").evaluate(span => span.classList.remove("old"));
  await countNotes(1);
  assert.equal(await scanReport(), "1 signal found");
});

test("the report caps examples, preserves their literal text, and supports keyboard expansion", async () => {
  await go();
  await shop.locator("main").evaluate(main => {
    for (let i = 0; i < 7; i++) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = true;
      label.append(box, "Wrap £4 <b>gift " + i + "</b>");
      main.append(label);
    }
  });
  await countNotes(7);
  assert.equal(await scanReport(), "7 signals found");
  await controls.bringToFront();
  try {
    await controls.locator(".paid summary").focus();
    await controls.keyboard.press("Enter");
    assert.equal(await controls.locator(".paid li").count(), 6);
    assert.equal(await controls.locator(".paid li").first().textContent(), "Wrap £4 <b>gift 0</b>");
    assert.equal(await controls.locator(".paid li").last().textContent(), "2 more on this page");
    assert.equal(await controls.locator(".paid li b").count(), 0);
    assert.ok(await controls.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally {
    await shop.bringToFront();
  }
});

test("increased countdown is reported on reload and cleared on fresh navigation", async () => {
  await go("/timer");
  await shop.locator("#offer").evaluate(timer => { timer.textContent = "00:35"; });
  await shop.reload();
  assert.equal(await clickToolbar(), "1 signal found");
  await countNotes(1);
  assert.match(await shop.locator(note).textContent(), /Gained 25 seconds/);
  assert.equal(await scanReport(), "1 signal found");
  assert.equal(await controls.locator(".timer .count").textContent(), "1");
  await shop.reload();
  assert.equal(await clickToolbar(), "No signals found");
  await countNotes(0);
  assert.equal(await scanReport(), "No signals found");
  await go("/timer?product=2");
  assert.equal(await scanReport(), "No signals found");
});

test("malformed and unavailable timer storage leave other checks operational", async () => {
  await go("/practice");
  await countNotes(2);
  await shop.evaluate(() => {
    document.querySelector("#offer-seconds").remove();
    window.addEventListener("pagehide", () => sessionStorage.setItem("marzimark:countdowns:v1", "{broken"));
  });
  await shop.reload();
  assert.equal(await clickToolbar(), "2 signals found");
  await countNotes(2);
  assert.equal(await scanReport(), "2 signals found");

  // A sandboxed top-level document has an opaque origin and denies sessionStorage.
  const restricted = base + "/opaque";
  await shop.route(restricted, route => route.fulfill({
    headers: { "Content-Type": "text/html", "Content-Security-Policy": "sandbox allow-scripts" },
    body: '<p>Order within 2 hours.</p><span role="timer">00:02</span>'
  }));
  await shop.goto(restricted);
  await shop.reload();
  assert.equal(await clickToolbar(), "1 signal found");
  await countNotes(1);
  assert.equal(await scanReport(), "1 signal found");
});

test("ambiguous anonymous timers and a baseline from another SPA route are ignored", async () => {
  await go("/timer");
  await shop.locator("main").evaluate(main => {
    main.innerHTML = '<span role="timer">1</span><span role="timer">2</span>';
  });
  await shop.reload();
  assert.equal(await clickToolbar(), "No signals found");
  assert.equal(await scanReport(), "No signals found");
  await shop.locator("#offer").evaluate(timer => { timer.textContent = "1"; });
  await shop.reload();
  assert.equal(await clickToolbar(), "1 signal found");
  await countNotes(1);
  await shop.evaluate(() => {
    history.pushState({}, "", "/timer?other-product");
    document.querySelector("#offer").textContent = "40";
  });
  await countNotes(0);
  assert.equal(await scanReport(), "No signals found");
});

test("the toolbar opens the configured popup and shows the active checkout", async () => {
  await go("/practice");
  await countNotes(2);
  await scanReport();
  await controls.evaluate(() => chrome.action.openPopup());
  await controls.waitForFunction(() => chrome.extension.getViews({ type: "popup" })
    .some(view => view.document.querySelector("#status")?.textContent === "2 signals found"));
  // Chrome resizes its toolbar surface asynchronously after the report renders.
  await controls.waitForFunction(() => {
    const [popup] = chrome.extension.getViews({ type: "popup" });
    const root = popup.document.documentElement;
    return root.scrollWidth <= popup.innerWidth && root.scrollHeight <= popup.innerHeight + 1;
  });
  await controls.evaluate(() => chrome.extension.getViews({ type: "popup" }).forEach(view => view.close()));
});

test("a restricted browser page offers recovery and the next web page scans normally", async () => {
  await shop.goto("chrome://version/");
  assert.equal(await clickToolbar(), "Open a shopping page");
  assert.equal(await scanReport(), "Open a shopping page");
  assert.ok(await controls.locator("#help").isVisible());
  assert.ok(await controls.locator("#practice").isVisible());
  assert.ok(await controls.locator("#scan").isHidden());
  assert.equal(await controls.locator(".count").count(), 0);
  await go("/practice");
  await countNotes(2);
  assert.equal(await scanReport(), "2 signals found");
  assert.ok(await controls.locator("#practice").isVisible());
});

test("the protected-page action opens a local practice checkout with a working report", async () => {
  await shop.goto("chrome://version/");
  assert.equal(await clickToolbar(), "Open a shopping page");
  assert.equal(await scanReport(), "Open a shopping page");
  const opened = context.waitForEvent("page");
  await controls.locator("#practice").click();
  const example = await opened;
  try {
    await example.waitForLoadState();
    assert.equal(example.url(), "chrome-extension://" + extensionId + "/practice/checkout.html");
    await example.bringToFront();
    await example.waitForFunction(selector => document.querySelectorAll(selector).length === 2, note);
    assert.equal(await scanReport(), "2 signals found");
    assert.equal(await controls.locator("#site").textContent(), "Practice checkout");
    assert.ok(await controls.locator("#practice").isHidden());
    assert.equal(await example.locator("#order-total").textContent(), "₹2,048");
    await example.getByRole("checkbox", { name: /gift wrap/ }).uncheck();
    assert.equal(await example.locator("#order-total").textContent(), "₹1,999");
    assert.equal(await scanReport(), "1 signal found");
    assert.deepEqual(await controls.locator(".count").allTextContents(), ["0", "0", "1", "0"]);
    assert.equal(await example.locator(note).count(), 1);
  } finally {
    await example.close();
    await shop.bringToFront();
  }
});
