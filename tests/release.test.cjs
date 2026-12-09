const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");

const root = join(__dirname, "..");
const manifest = require("../manifest.json");
const project = require("../package.json");

test("the extension requests only on-demand access to the active tab", () => {
  assert.deepEqual(manifest.permissions.toSorted(), ["activeTab", "scripting"]);
  assert.deepEqual(manifest.host_permissions ?? [], []);
  assert.deepEqual(manifest.content_scripts ?? [], []);
});

test("release is reproducible and contains all runtime files and correctly sized icons", () => {
  const archive = join(root, "dist", "MarziMark-" + manifest.version + ".zip");
  const build = () => execFileSync("python3", ["scripts/package.py"], { cwd: root });
  const digest = () => createHash("sha256").update(readFileSync(archive)).digest("hex");
  build();
  const first = digest();
  build();
  assert.equal(digest(), first);
  assert.equal(manifest.version, project.version);
  assert.equal(manifest.manifest_version, 3);
  const entries = execFileSync("python3", ["-c",
    "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print('\\n'.join(z.namelist()))", archive],
    { encoding: "utf8" }).trim().split("\n");
  const expected = ["manifest.json", "background.js", "popup.html", "popup.css", "popup.js", "warnings.css", "rules.js", "detector.js",
    "practice/checkout.html", "practice/checkout.js", "practice/checkout.css",
    ...Object.values(manifest.icons)];
  assert.deepEqual(entries.toSorted(), expected.toSorted());
  for (const [size, name] of Object.entries(manifest.icons)) {
    const png = readFileSync(join(root, name));
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(size), Number(size)]);
  }
});
