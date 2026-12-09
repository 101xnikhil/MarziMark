# MarziMark

MarziMark flags checkout choices worth a second look. It places a short note beside a match. Open the toolbar popup to see counts, expand a category for examples, or scan the current page again.

## Install the release

1. Download [MarziMark-1.2.0.zip](https://github.com/101xnikhil/MarziMark/releases/download/v1.2.0/MarziMark-1.2.0.zip) and extract it into a folder you intend to keep.
2. Open `chrome://extensions` in desktop Chrome, turn on **Developer mode**, and choose **Load unpacked**.
3. Select the extracted folder containing `manifest.json`. Click MarziMark on a shopping tab to scan it, including one opened before installation.

To update an unpacked installation, extract the new release into the folder Chrome already uses and click **Reload** on the MarziMark card in `chrome://extensions`. The popup displays the installed version.

## Try it

Open MarziMark on a Chrome settings tab and choose **Try a practice checkout**. The sample opens in a new tab and works offline. It starts with two notes, one beside the preselected gift wrap and one beside the purchase deadline. Untick gift wrap to reduce the total by ₹49, then open the toolbar report again to see the remaining finding. On a shopping site, open a marked row in the report to read the matching page text.

For development, you can serve the same checkout with `python3 -m http.server 8000 --bind 127.0.0.1` and visit `http://127.0.0.1:8000/practice/checkout.html`, or open the HTML file directly with Chrome’s extension file access enabled.

## What the detector recognizes

- **Preselected paid options.** MarziMark flags checked native or ARIA checkboxes whose labels include a positive price in rupees, dollars, euros, or pounds. Start the scan before choosing extras so it can distinguish options that were already checked from ones you select.
- **Pressure wording.** Recognized English and Hindi decline phrases in buttons, links, and accessible control names.
- **Purchase deadlines.** Explicit prompts such as “Order within 1 hour” and “१५ मिनट में ऑर्डर करें”.
- **Countdown increases.** Scan the page, reload the same URL, then click MarziMark again. A note appears if a supported timer shows more time than it did just before the reload. Supported markup includes `role="timer"`, `data-countdown-seconds`, and the practice checkout's `#offer-seconds`. Multiple timers need stable, distinct IDs for comparison.

Findings update as the page changes. The popup shows up to five examples per category and counts every active finding. **Scan again** also picks up programmatic form changes that emitted no DOM event. Rules inspect the main document. Embedded frames, shadow trees, image-only text, and unrecognized wording fall outside coverage. A clear report means the supported rules found no matches. A timer increase can also have an ordinary explanation.

## Site access and privacy

Clicking the toolbar button gives MarziMark temporary access to the active tab. It scans that page and updates its notes as the checkout changes. Click again after navigating or reloading to scan the new document. To scan a local HTML file, first enable **Allow access to file URLs** in Chrome’s extension settings. Chrome restricts extensions on internal pages and the Chrome Web Store.

Analysis and popup messages stay in the browser. The extension uses no server, analytics, third-party runtime code, or persistent activity log. To compare timers across a reload, it uses one entry in the site's tab-scoped `sessionStorage`, containing a numeric page fingerprint, timer identifiers, and second counts. The site can access this entry. If storage is unavailable, the other checks continue. The extension never submits a form or changes a checkout selection.

## Test and build

Use Node.js 22 or newer and Python 3.8 or newer. Install the development tools once.

```sh
npm ci
npx playwright-core install --no-shell chromium
```

Run the complete suite with `npm test`. For a narrower run, use `npm run test:unit` for rule and archive checks or `npm run test:browser` for end-to-end tests. The browser suite starts a loopback-only checkout server, builds and extracts the ZIP, then loads that exact release into a temporary Chrome for Testing profile. To use an existing compatible Chromium build, set `CHROMIUM_EXECUTABLE_PATH` to its executable.

Run `npm run build` to produce the versioned ZIP in `dist/`. The build uses Python's standard library and packages the runtime files, icons, and offline practice checkout. The test suite and development dependencies stay outside the archive.
