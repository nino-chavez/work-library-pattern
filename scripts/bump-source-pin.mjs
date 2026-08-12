// Move one source's pinned commit in sources.yml.
//
//   node scripts/bump-source-pin.mjs <source-id> <40-char-commit>
//
// Every source is pinned to an exact commit and the adapter hard-fails when the
// pin does not match what the remote returns. That pin is the publication gate:
// sources carry access_policy: owner-protected-preview, so a push to a source
// repo must not reach the deployed portal on its own. This script only rewrites
// the pin — landing it on main is what publishes, and bump-source-pin.yml
// routes that through a pull request.
//
// Only the named source moves. Several entries can share one repository while
// pinning different commits on purpose — a manifest may read a historical
// snapshot that must not follow main.
//
// tests/rendered-html.test.mjs asserts each case's full pinned commit, so a pin
// bump and its test-constant update are one change.

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourcesPath = resolve(projectRoot, "sources.yml");

function fail(message) {
  console.error(`bump-source-pin: ${message}`);
  process.exit(1);
}

const [sourceId, commit] = process.argv.slice(2);
if (!sourceId) fail("missing <source-id>");
if (!/^[0-9a-f]{40}$/.test(commit ?? "")) {
  fail(`commit must be a full 40-character sha, got: ${commit ?? "(nothing)"}`);
}

const original = await readFile(sourcesPath, "utf8");
const lines = original.split("\n");

const start = lines.findIndex((line) => line.trimEnd() === `  - id: ${sourceId}`);
if (start === -1) fail(`no source with id: ${sourceId}`);

let end = lines.length;
for (let i = start + 1; i < lines.length; i += 1) {
  if (lines[i].startsWith("  - id: ")) {
    end = i;
    break;
  }
}

const block = lines.slice(start, end);
const kind = block.find((line) => line.startsWith("    repository_kind:"));
if (!kind?.includes("remote")) {
  fail(
    `${sourceId} is not repository_kind: remote — a local source cannot be pinned from CI. ` +
      "Convert it to a remote source first.",
  );
}

const refIndex = block.findIndex((line) => line.startsWith("    ref:"));
if (refIndex === -1) fail(`${sourceId} has no ref: line`);

const currentRef = block[refIndex].split(":")[1].trim();
if (currentRef === commit) {
  console.log(`${sourceId} already pinned to ${commit} — nothing to do.`);
  process.exit(0);
}

block[refIndex] = `    ref: ${commit}`;
const expectedIndex = block.findIndex((line) => line.startsWith("    expected_commit:"));
if (expectedIndex === -1) {
  block.splice(refIndex + 1, 0, `    expected_commit: ${commit}`);
} else {
  block[expectedIndex] = `    expected_commit: ${commit}`;
}

lines.splice(start, end - start, ...block);
await writeFile(sourcesPath, lines.join("\n"));

console.log(`${sourceId}: ${currentRef} -> ${commit}`);
