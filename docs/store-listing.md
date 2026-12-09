# Chrome Web Store submission

## Package and images

- Upload [MarziMark 1.3.0](https://github.com/101xnikhil/MarziMark/releases/download/v1.3.0/MarziMark-1.3.0.zip). For a local build, run `npm run build` and select `dist/MarziMark-1.3.0.zip`.
- Use the [128 × 128 icon](../icons/128.png) and [1280 × 800 practice checkout screenshot](practice-checkout.png).
- Select English as the listing language and Shopping as the category.

## Description

MarziMark helps you spot paid extras and time pressure before you place an order. Open a checkout and click MarziMark in Chrome’s Extensions menu. It places a short note beside matches and lets you read the matching text in a toolbar report.

Use it to review preselected paid extras, pressure in decline buttons, purchase deadlines, and countdowns that gain time after a reload. It recognizes selected English and Hindi phrases. All checks run locally in your browser.

A practice checkout opens on first installation. Try unticking the gift wrap to see how a finding and the order total change. Pin MarziMark to your toolbar to check a shopping page in one click.

## Privacy practices and permissions

- **Single purpose.** Identify and explain checkout choices that may add a charge or put pressure on the shopper.
- **activeTab.** Read the current page only when the shopper invokes MarziMark, so the report refers to the checkout they chose.
- **scripting.** Run the bundled detector and apply the note styles in that page’s main document.
- **Remote code.** All scripts and styles ship in the ZIP.
- **Data handling.** Page text, checkbox state, the page address, and timer readings are processed locally. Short examples are shown in the popup. Timer comparisons use the site’s tab-scoped session storage. The extension transmits no user data off the device.
- **Privacy policy.** [MarziMark privacy policy](https://github.com/101xnikhil/MarziMark/blob/main/docs/PRIVACY.md)
- **Support.** [MarziMark issue tracker](https://github.com/101xnikhil/MarziMark/issues)

## Reviewer test instructions

Install the extension. Its bundled practice checkout opens with two findings. Untick gift wrap and confirm the total changes from ₹2,048 to ₹1,999. Open MarziMark from Chrome’s Extensions menu to see the remaining purchase deadline. No account, purchase, or external website is needed for this test.
