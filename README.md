# MarziMark

MarziMark is a Chrome extension that helps you spot paid extras and time pressure before you place an order. Click it on a checkout to see notes beside the choices worth a second look.

## Install in Chrome

Use Chrome on a **computer**.

1. **Download and unzip.** [Download MarziMark for Chrome (.zip)](https://github.com/101xnikhil/MarziMark/releases/download/v1.3.0/MarziMark-1.3.0.zip). On Windows, right-click the ZIP and choose **Extract All**. On Mac, double-click it. Keep the extracted folder somewhere permanent.
2. **Open Chrome’s extensions page.** Type `chrome://extensions` into the address bar and press Enter. Turn on **Developer mode** at the top right.
3. **Choose the folder.** Click **Load unpacked** at the top left and select the extracted folder containing `manifest.json`. Chrome opens a practice checkout when installation succeeds.

![Chrome’s extensions page with Developer mode on at the top right and Load unpacked at the top left](docs/chrome-install.png)

## Use it on a checkout

Open a shopping checkout before choosing extras. Click Chrome’s **Extensions** menu (the puzzle piece), then **MarziMark**. Click a row with a count to read the matching text. Pin MarziMark in that menu to scan your next checkout with one click.

In the practice checkout, untick gift wrap to see its note disappear and the total drop by ₹49. Choose **Try the demo** in the popup to return to it later. [Preview the practice checkout](docs/practice-checkout.png)

<details>
<summary>Updating an existing installation or fixing a folder error</summary>

To update, extract the new ZIP into the folder Chrome already uses. Open `chrome://extensions` and click the reload icon on the MarziMark card. The popup shows the installed version.

If Chrome says the manifest is missing, open the extracted folder. If there is a second folder inside it, choose the one that directly contains `manifest.json`. Keep that folder in place for as long as you use the extension.

</details>

## What the detector recognizes

- **Preselected paid options.** MarziMark flags checked native or ARIA checkboxes whose labels include a positive price in rupees, dollars, euros, or pounds. Start the scan before choosing extras so it can distinguish options that were already checked from ones you select.
- **Pressure wording.** Recognized English and Hindi decline phrases in buttons, links, and accessible control names.
- **Purchase deadlines.** Explicit prompts such as “Order within 1 hour” and “१५ मिनट में ऑर्डर करें”.
- **Countdown increases.** Scan the page, reload the same URL, then click MarziMark again. A note appears if a supported timer shows more time than it did just before the reload. Supported markup includes `role="timer"`, `data-countdown-seconds`, and the practice checkout's `#offer-seconds`. Multiple timers need stable, distinct IDs for comparison.

Findings update as the page changes. The popup shows up to five examples per category and counts every active finding. **Scan again** also picks up programmatic form changes that emitted no DOM event. Rules inspect the main document. Embedded frames, shadow trees, image-only text, and unrecognized wording fall outside coverage. A clear report means the supported rules found no matches. A timer increase can also have an ordinary explanation.

## Site access and privacy

Clicking the toolbar button gives MarziMark temporary access to the active tab. It scans that page and updates its notes as the checkout changes. Click again after navigating or reloading to scan the new document. To scan a local HTML file, first enable **Allow access to file URLs** in Chrome’s extension settings. Chrome restricts extensions on internal pages and the Chrome Web Store.

Analysis and popup messages stay in the browser. The extension uses no server, analytics, third-party runtime code, or persistent activity log. To compare timers across a reload, it uses one entry in the site's tab-scoped `sessionStorage`, containing a numeric page fingerprint, timer identifiers, and second counts. The site can access this entry. If storage is unavailable, the other checks continue. The extension never submits a form or changes a checkout selection.

[Read the privacy policy](docs/PRIVACY.md).

## Test and build

Use Node.js 22 or newer and Python 3.8 or newer. Install the development tools once.

```sh
npm ci
npx playwright-core install --no-shell chromium
```

Run the complete suite with `npm test`. For a narrower run, use `npm run test:unit` for rule and archive checks or `npm run test:browser` for end-to-end tests. The browser suite starts a loopback-only checkout server, builds and extracts the ZIP, then loads that exact release into a temporary Chrome for Testing profile. To use an existing compatible Chromium build, set `CHROMIUM_EXECUTABLE_PATH` to its executable.

To run the practice page locally, serve the project with `python3 -m http.server 8000 --bind 127.0.0.1` and visit `http://127.0.0.1:8000/practice/checkout.html`.

Run `npm run build` to produce the versioned ZIP in `dist/`. The build uses Python's standard library and packages the runtime files, icons, and offline practice checkout. The test suite and development dependencies stay outside the archive.
