import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { buildSourcePackage } from "./lib/blueprint-adapter.mjs";
import { parseYamlSubset } from "./lib/yaml-subset.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function promoteDirectory(staged, target) {
  const backup = `${target}.backup-${process.pid}-${Date.now()}`;
  let hadTarget = false;
  try {
    await rename(target, backup);
    hadTarget = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await mkdir(dirname(target), { recursive: true });
    await rename(staged, target);
    if (hadTarget) await rm(backup, { recursive: true, force: true });
  } catch (error) {
    if (hadTarget) await rename(backup, target);
    throw error;
  }
}

async function promoteFile(staged, target) {
  await mkdir(dirname(target), { recursive: true });
  await rename(staged, target);
}

try {
  const registry = parseYamlSubset(await readFile(resolve(projectRoot, "sources.yml"), "utf8"));
  const sources = registry.sources ?? [];
  // work/ is untracked, so a fresh clone does not have it and mkdtemp fails
  // with ENOENT. Only ever visible in CI or on a first checkout.
  await mkdir(resolve(projectRoot, "work"), { recursive: true });
  const stageRoot = await mkdtemp(resolve(projectRoot, "work/library-import-"));
  const stageAssets = resolve(stageRoot, "assets");
  const cases = [];
  const receipts = {};

  for (const source of sources) {
    const caseRoot = resolve(stageRoot, "cases", source.id);
    const result = await buildSourcePackage({
      projectRoot,
      sourceId: source.id,
      receiptsRoot: `outputs/build-receipts/${source.id}`,
      contentTarget: resolve(caseRoot, "content.json"),
      currentReceiptTarget: resolve(caseRoot, "receipt.json"),
      assetTarget: resolve(stageAssets, source.id),
      publicAssetBase: `/assets/cases/${source.id}`,
      defaultAssetPrefix: "presentation",
    });
    cases.push(result.content);
    receipts[source.id] = result.receipt;
  }

  await writeFile(resolve(stageRoot, "library.json"), `${JSON.stringify({ schema: "work-library/1", cases }, null, 2)}\n`);
  await writeFile(resolve(stageRoot, "receipts.json"), `${JSON.stringify(receipts, null, 2)}\n`);
  const accessMap = Object.fromEntries(cases.map((item) => [item.caseId, item.client]));
  await writeFile(resolve(stageRoot, "access-map.json"), `${JSON.stringify(accessMap, null, 2)}\n`);
  await promoteDirectory(stageAssets, resolve(projectRoot, "public/assets/cases"));
  await promoteFile(resolve(stageRoot, "library.json"), resolve(projectRoot, "app/generated/library.json"));
  await promoteFile(resolve(stageRoot, "receipts.json"), resolve(projectRoot, "app/generated/receipts.json"));
  await promoteFile(resolve(stageRoot, "access-map.json"), resolve(projectRoot, "app/generated/access-map.json"));
  // Keep case-specific snapshots beside the aggregate bundle so a reader audit
  // can fingerprint the case it actually walked. Binding every surface to
  // library.json made one source-pin update invalidate unrelated case reviews.
  await promoteDirectory(resolve(stageRoot, "cases"), resolve(projectRoot, "app/generated/cases"));
  await rm(stageRoot, { recursive: true, force: true });
  await rm(resolve(projectRoot, "public/presentation"), { recursive: true, force: true });
  await rm(resolve(projectRoot, "app/generated/content.json"), { force: true });
  await rm(resolve(projectRoot, "app/generated/build-receipt.json"), { force: true });

  console.log(`Imported ${cases.length} source-backed cases and ${cases.reduce((sum, item) => sum + item.receipt.artifactCount, 0)} exact files.`);
} catch (error) {
  console.error(`Work Library import blocked [${error.code ?? "adapter-error"}]: ${error.message}`);
  process.exitCode = 1;
}
