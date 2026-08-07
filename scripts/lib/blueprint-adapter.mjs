import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, posix, resolve } from "node:path";
import { parseYamlSubset } from "./yaml-subset.mjs";

const BUILDER_VERSION = "work-library-source-adapter/0.6.0";
const REGISTRY_SCHEMA = "work-library-sources/0";
const PUBLICATION_SCHEMA = "work-library-publication/0";
const ACCOUNT_SCHEMA = "actor-output/1";
const RECEIPT_SCHEMA = "work-library-build-receipt/0";
const CONTENT_SCHEMA = "work-library-content/3";
const SUPPORTED_ADAPTERS = new Set(["blueprint", "git-manifest"]);
const SUPPORTED_RENDERERS = new Set([
  "executive-decision",
  "executive-brief",
  "html-presentation",
  "evidence-register",
  "strategy-memo",
  "functional-guidance",
  "case-history",
  "reference-document",
  "reference-history",
  "static-asset",
]);
const CLEARANCE = new Map([
  ["public", 0],
  ["recipient-safe", 1],
  ["internal", 2],
  ["restricted", 3],
]);

export class AdapterFailure extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AdapterFailure";
    this.code = code;
  }
}

function block(code, message) {
  throw new AdapterFailure(code, message);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function runGit(sourceRoot, args, encoding = "utf8") {
  return execFileSync("git", args, {
    cwd: sourceRoot,
    encoding,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function git(sourceRoot, args, encoding = "utf8") {
  try {
    return runGit(sourceRoot, args, encoding);
  } catch (error) {
    const detail = error.stderr?.toString().trim() || error.message;
    block("git-resolution", detail);
  }
}

function assertSafeRemote(value) {
  if (typeof value !== "string" || !value) block("remote-repository", "remote repository is missing");
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/]*@/i.test(value)) {
    block("remote-credentials", "remote repository URLs must not contain credentials");
  }
  if (!/^(?:https:\/\/|ssh:\/\/|git@|file:\/\/)/.test(value)) {
    block("remote-repository", "remote repository must use https, ssh, git@, or file transport");
  }
}

async function prepareSourceRepository({ projectRoot, source, sourceCacheRoot }) {
  const transport = source.repository_kind ?? "local";
  if (transport === "local") {
    const sourceRoot = resolve(projectRoot, source.repository);
    const sourceCommit = git(sourceRoot, ["rev-parse", "--verify", `${source.ref}^{commit}`]).trim();
    if (!/^[0-9a-f]{40}$/.test(sourceCommit)) block("git-resolution", `ref did not resolve to a full commit: ${source.ref}`);
    if (source.expected_commit && source.expected_commit !== sourceCommit) {
      block("revision-mismatch", `resolved ${sourceCommit} but expected ${source.expected_commit}`);
    }
    return { sourceRoot, sourceCommit, transport };
  }

  if (transport !== "remote") block("source-transport", `unsupported repository_kind: ${transport}`);
  assertSafeRemote(source.repository);
  if (!/^[0-9a-f]{40}$/.test(source.ref)) {
    block("remote-ref-not-pinned", "remote sources must use a full 40-character commit as ref");
  }
  if (source.expected_commit && source.expected_commit !== source.ref) {
    block("revision-mismatch", `remote ref ${source.ref} differs from expected ${source.expected_commit}`);
  }
  const fetchRef = source.fetch_ref ?? source.ref;
  if (typeof fetchRef !== "string" || !fetchRef || fetchRef.startsWith("-")) {
    block("remote-fetch-ref", "remote fetch_ref is invalid");
  }

  const cacheKey = `${source.id}-${sha256(source.repository).slice(0, 16)}.git`;
  const cacheRoot = resolve(sourceCacheRoot, cacheKey);
  await mkdir(cacheRoot, { recursive: true });
  let initialized = false;
  try {
    initialized = runGit(cacheRoot, ["rev-parse", "--is-bare-repository"]).trim() === "true";
  } catch {
    initialized = false;
  }
  if (!initialized) git(cacheRoot, ["init", "--bare", "."]);

  let origin = null;
  try {
    origin = runGit(cacheRoot, ["remote", "get-url", "origin"]).trim();
  } catch {
    origin = null;
  }
  if (origin && origin !== source.repository) {
    block("remote-cache-mismatch", `source cache origin does not match registry repository for ${source.id}`);
  }
  if (!origin) git(cacheRoot, ["remote", "add", "origin", source.repository]);
  git(cacheRoot, ["fetch", "--force", "--no-tags", "origin", fetchRef]);
  const fetchedCommit = git(cacheRoot, ["rev-parse", "--verify", "FETCH_HEAD^{commit}"]).trim();
  const sourceCommit = git(cacheRoot, ["rev-parse", "--verify", `${source.ref}^{commit}`]).trim();
  if (sourceCommit !== source.ref) {
    block("revision-mismatch", `remote resolved ${sourceCommit} but registry pinned ${source.ref}`);
  }
  if (fetchRef === source.ref && fetchedCommit !== source.ref) {
    block("revision-mismatch", `remote returned ${fetchedCommit} but registry pinned ${source.ref}`);
  }
  if (fetchRef !== source.ref) {
    try {
      runGit(cacheRoot, ["merge-base", "--is-ancestor", source.ref, "FETCH_HEAD"]);
    } catch {
      block("revision-mismatch", `pinned commit ${source.ref} is not reachable from fetch_ref ${fetchRef}`);
    }
  }
  return { sourceRoot: cacheRoot, sourceCommit, transport };
}

function assertSafeSourcePath(value, label) {
  if (typeof value !== "string" || !value || isAbsolute(value) || value.includes("\\") || value.includes("\0")) {
    block("unsafe-source-path", `${label} must be a repository-relative path`);
  }
  const normalized = posix.normalize(value);
  if (normalized === ".." || normalized.startsWith("../") || normalized !== value.replace(/\/$/, "")) {
    block("unsafe-source-path", `${label} escapes or is not normalized: ${value}`);
  }
}

function assertSafeRoute(value, label) {
  if (typeof value !== "string" || !value.startsWith("/") || value.includes("\\") || /[?#]/.test(value)) {
    block("unsafe-route", `${label} must be a clean root-relative route`);
  }
  if (posix.normalize(value) !== value || value.includes("//") || value.includes("..")) {
    block("unsafe-route", `${label} escapes or is not normalized: ${value}`);
  }
}

function globMatches(pattern, value) {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "\u0000")
    .replace(/\*/g, "[^/]*")
    .replace(/\u0000/g, ".*");
  return new RegExp(`^${escaped}$`).test(value);
}

function readGitBlob(sourceRoot, commit, artifact) {
  assertSafeSourcePath(artifact, "artifact");
  const treeLine = git(sourceRoot, ["ls-tree", commit, "--", artifact]).trim();
  if (!treeLine) block("missing-artifact", `projected artifact does not exist at ${commit}: ${artifact}`);
  const match = treeLine.match(/^(\d+)\s+(\w+)\s+([0-9a-f]+)\t(.+)$/);
  if (!match || match[4] !== artifact) block("artifact-resolution", `could not resolve exact artifact: ${artifact}`);
  if (match[2] !== "blob" || !["100644", "100755"].includes(match[1])) {
    block("non-regular-artifact", `projected artifact is not a regular file: ${artifact}`);
  }
  const buffer = git(sourceRoot, ["show", `${commit}:${artifact}`], null);
  return { buffer, mode: match[1], gitObject: match[3], sha256: sha256(buffer) };
}

function parseYaml(text, label) {
  try {
    return parseYamlSubset(text);
  } catch (error) {
    block("yaml-parse", `${label} does not parse: ${error.message}`);
  }
}

function uniqueBy(items, field, label) {
  const seen = new Set();
  for (const item of items) {
    const value = item?.[field];
    if (typeof value !== "string" || !value) block("missing-field", `${label} has no ${field}`);
    if (seen.has(value)) block("duplicate-value", `duplicate ${label} ${field}: ${value}`);
    seen.add(value);
  }
}

function stateFor(output, renderer) {
  if (renderer === "functional-guidance") return "conditional";
  if (renderer === "reference-history") return "superseded";
  if (output.status === "draft") return "draft";
  return "ready";
}

function groupFor(renderer) {
  if (["executive-decision", "executive-brief", "strategy-memo"].includes(renderer)) return "Decide";
  if (renderer === "evidence-register") return "Proof";
  if (renderer === "functional-guidance") return "Implications";
  if (["reference-document", "reference-history"].includes(renderer)) return "Reference";
  if (renderer === "case-history") return "History";
  block("unsupported-renderer", `renderer has no document group: ${renderer}`);
}

function publicationAllows(mode, status) {
  if (mode === "preview") return ["draft", "ready", "issued"].includes(status);
  if (mode === "review") return ["ready", "issued"].includes(status);
  if (mode === "published") return status === "issued";
  return false;
}

function safeReceiptTimestamp(date) {
  return date.toISOString().replace(/[:.]/g, "-");
}

async function writeImmutableReceipt(receiptsRoot, verdict, receipt) {
  const serialized = serializeReceipt(receipt);
  const digest = sha256(serialized);
  const directory = resolve(receiptsRoot, verdict);
  await mkdir(directory, { recursive: true });
  const path = resolve(directory, `${safeReceiptTimestamp(new Date(receipt.generated_at))}-${digest}.json`);
  try {
    await writeFile(path, serialized, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const existing = await readFile(path, "utf8");
    if (existing !== serialized) block("receipt-overwrite", `immutable receipt collision: ${path}`);
  }
  return { path, digest, serialized };
}

function serializeReceipt(receipt) {
  return `${JSON.stringify(receipt, null, 2)}\n`;
}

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

export async function buildSourcePackage(options = {}) {
  const projectRoot = resolve(options.projectRoot ?? ".");
  const registryPath = resolve(projectRoot, options.registry ?? "sources.yml");
  const receiptsRoot = resolve(projectRoot, options.receiptsRoot ?? "outputs/build-receipts");
  const contentTarget = resolve(projectRoot, options.contentTarget ?? "app/generated/content.json");
  const currentReceiptTarget = resolve(projectRoot, options.currentReceiptTarget ?? "app/generated/build-receipt.json");
  const assetTarget = resolve(projectRoot, options.assetTarget ?? options.presentationTarget ?? "public/presentation");
  const publicAssetBase = options.publicAssetBase ?? "/presentation";
  assertSafeRoute(publicAssetBase, "public asset base");
  const prefix = String(options.defaultAssetPrefix ?? "").replace(/\/$/, "");
  if (prefix) assertSafeSourcePath(prefix, "default asset prefix");
  const defaultAssetPrefix = prefix ? `${prefix}/` : "";
  const sourceCacheRoot = resolve(projectRoot, options.sourceCacheRoot ?? "work/source-cache");
  const generatedAt = options.generatedAt ? new Date(options.generatedAt) : new Date();
  let context = { caseId: null, sourceRepository: null, sourceCommit: null };

  try {
    const registryText = await readFile(registryPath, "utf8");
    const registry = parseYaml(registryText, "source registry");
    if (registry.schema !== REGISTRY_SCHEMA) block("unsupported-schema", `unsupported source registry schema: ${registry.schema}`);
    const sources = registry.sources ?? [];
    if (!Array.isArray(sources) || sources.length === 0) block("empty-registry", "source registry has no sources");
    uniqueBy(sources, "id", "source");

    const source = options.sourceId
      ? sources.find((candidate) => candidate.id === options.sourceId)
      : sources[0];
    if (!source) block("missing-source", `source not found: ${options.sourceId}`);
    if (!SUPPORTED_ADAPTERS.has(source.adapter)) block("unsupported-adapter", `unsupported adapter: ${source.adapter}`);
    if (!source.repository || !source.ref || !source.manifest) block("missing-field", "source requires repository, ref, and manifest");
    context = { caseId: source.id, sourceRepository: source.repository, sourceCommit: null };

    const { sourceRoot, sourceCommit, transport: sourceTransport } = await prepareSourceRepository({
      projectRoot,
      source,
      sourceCacheRoot,
    });
    context.sourceCommit = sourceCommit;

    const manifestBlob = readGitBlob(sourceRoot, sourceCommit, source.manifest);
    const manifestText = manifestBlob.buffer.toString("utf8");
    const manifest = parseYaml(manifestText, "publication manifest");
    if (manifest.schema !== PUBLICATION_SCHEMA) block("unsupported-schema", `unsupported publication schema: ${manifest.schema}`);
    if (manifest.case_id !== source.id) block("case-mismatch", `registry source ${source.id} does not match manifest case ${manifest.case_id}`);
    if (manifest.adapter !== source.adapter) block("adapter-mismatch", `registry adapter ${source.adapter} does not match manifest adapter ${manifest.adapter}`);
    const catalog = manifest.catalog;
    for (const field of ["title", "subtitle", "question", "summary"]) {
      if (typeof catalog?.[field] !== "string" || !catalog[field].trim()) {
        block("missing-catalog-field", `publication manifest catalog has no ${field}`);
      }
    }
    if (Array.isArray(manifest.collection_candidates) && !manifest.collection_candidates.includes(source.collection)) {
      block("collection-mismatch", `registry collection ${source.collection} is not a source candidate`);
    }

    let accountBlob = null;
    let outputs;
    let publicationOutput;
    if (source.adapter === "blueprint") {
      if (!manifest.account) block("missing-account", "publication manifest names no source account");
      accountBlob = readGitBlob(sourceRoot, sourceCommit, manifest.account);
      const accountText = accountBlob.buffer.toString("utf8");
      const account = parseYaml(accountText, "actor-output account");
      if (account.schema !== ACCOUNT_SCHEMA) block("unsupported-schema", `unsupported actor-output schema: ${account.schema}`);
      if (account.initiative !== manifest.case_id) block("case-mismatch", `actor-output initiative ${account.initiative} does not match ${manifest.case_id}`);
      if (account.account?.publication !== source.manifest) block("account-mismatch", "actor-output publication path does not match the registry manifest");
      outputs = account.outputs ?? [];
      publicationOutput = outputs.find((output) => output.type === "publication-projection" && output.artifact === source.manifest);
      if (!publicationOutput) block("missing-publication-output", "actor-output does not own the publication projection");
    } else {
      if (manifest.account) block("unexpected-account", "git-manifest sources must embed publication state and outputs instead of naming an actor account");
      outputs = manifest.outputs ?? [];
      const publication = manifest.publication;
      if (typeof publication?.status !== "string" || typeof publication?.clearance !== "string") {
        block("missing-publication-state", "git-manifest sources require publication status and clearance");
      }
      publicationOutput = {
        id: "publication",
        type: "publication-projection",
        status: publication.status,
        artifact: source.manifest,
        clearance: publication.clearance,
        assurance: publication.assurance ?? { human_validation: "pending" },
      };
    }

    if (!Array.isArray(outputs)) block("invalid-outputs", "source outputs must be a list");
    uniqueBy(outputs, "id", "output");
    const outputById = new Map(outputs.map((output) => [output.id, output]));
    if (!outputById.has(manifest.canonical_output)) block("missing-canonical-output", `canonical output does not exist: ${manifest.canonical_output}`);

    const projections = manifest.projections ?? [];
    if (!Array.isArray(projections) || projections.length === 0) block("empty-projection", "publication manifest has no projections");
    uniqueBy(projections, "id", "projection");
    uniqueBy(projections, "route", "projection");
    const maximumClearance = source.maximum_clearance ?? "internal";
    if (!CLEARANCE.has(maximumClearance)) block("unknown-clearance", `unknown registry clearance: ${maximumClearance}`);
    if (!publicationAllows(source.publication, publicationOutput.status)) {
      block("lifecycle", `${source.publication} publication cannot stage the publication manifest (${publicationOutput.status})`);
    }
    if (!CLEARANCE.has(publicationOutput.clearance)) {
      block("unknown-clearance", `publication manifest has unknown clearance ${publicationOutput.clearance}`);
    }
    if (CLEARANCE.get(publicationOutput.clearance) > CLEARANCE.get(maximumClearance)) {
      block("clearance", `publication manifest clearance ${publicationOutput.clearance} exceeds portal maximum ${maximumClearance}`);
    }
    const assetRoots = Array.isArray(source.asset_roots) ? source.asset_roots : [];
    const excluded = Array.isArray(manifest.exclude) ? manifest.exclude : [];
    const artifactRecords = [];
    const documents = [];
    const stagedAssets = [];
    const stagedAssetPaths = new Set();
    let presentation = null;

    for (const projection of projections) {
      if (!SUPPORTED_RENDERERS.has(projection.render_as)) block("unsupported-renderer", `unsupported render_as: ${projection.render_as}`);
      if (!projection.label) block("missing-field", `projection ${projection.id} has no label`);
      assertSafeSourcePath(projection.artifact, `projection ${projection.id} artifact`);
      assertSafeRoute(projection.route, `projection ${projection.id} route`);
      if (excluded.some((pattern) => globMatches(pattern, projection.artifact))) {
        block("excluded-artifact", `projection ${projection.id} is also excluded: ${projection.artifact}`);
      }

      const output = outputById.get(projection.output);
      if (!output) block("missing-output", `projection ${projection.id} references missing output ${projection.output}`);
      if (!output.artifact) block("missing-output-artifact", `output ${output.id} has no artifact`);
      const ownsArtifact = output.artifact.endsWith("/")
        ? projection.artifact.startsWith(output.artifact)
        : projection.artifact === output.artifact;
      if (!ownsArtifact) block("artifact-ownership", `${projection.artifact} is outside output ${output.id} artifact ${output.artifact}`);
      if (!publicationAllows(source.publication, output.status)) {
        block("lifecycle", `${source.publication} publication cannot stage ${output.id} (${output.status})`);
      }
      if (publicationOutput.status !== "draft" && ["draft", "planned"].includes(output.status)) {
        block("lifecycle", `${publicationOutput.status} projection depends on ${output.id} (${output.status})`);
      }
      if (!CLEARANCE.has(output.clearance)) block("unknown-clearance", `output ${output.id} has unknown clearance ${output.clearance}`);
      if (CLEARANCE.get(output.clearance) > CLEARANCE.get(maximumClearance)) {
        block("clearance", `output ${output.id} clearance ${output.clearance} exceeds portal maximum ${maximumClearance}`);
      }
      if (projection.render_as === "static-asset" && !assetRoots.some((root) => projection.route.startsWith(root))) {
        block("unsafe-route", `static asset route is outside configured asset roots: ${projection.route}`);
      }

      const stagesAsset = ["html-presentation", "static-asset"].includes(projection.render_as);
      if (!stagesAsset && projection.asset_path != null) {
        block("unexpected-asset-path", `projection ${projection.id} sets asset_path but does not stage an asset`);
      }
      let assetPath = null;
      if (stagesAsset) {
        if (projection.asset_path != null) {
          assertSafeSourcePath(projection.asset_path, `projection ${projection.id} asset_path`);
          assetPath = projection.asset_path;
          const usesDefaultAssetRoot = defaultAssetPrefix
            && (projection.render_as === "html-presentation"
              || projection.route === `/${prefix}`
              || projection.route.startsWith(`/${prefix}/`));
          if (usesDefaultAssetRoot && !assetPath.startsWith(defaultAssetPrefix)) {
            assetPath = `${defaultAssetPrefix}${assetPath}`;
          }
        } else {
          if (!projection.artifact.startsWith("presentation/")) {
            block("asset-root", `staged asset outside presentation/ requires an explicit asset_path: ${projection.artifact}`);
          }
          assetPath = `${defaultAssetPrefix}${projection.artifact.slice("presentation/".length)}`;
        }
        if (stagedAssetPaths.has(assetPath)) block("duplicate-asset-path", `duplicate staged asset path: ${assetPath}`);
        stagedAssetPaths.add(assetPath);
      }

      const blob = readGitBlob(sourceRoot, sourceCommit, projection.artifact);
      artifactRecords.push({
        projection: projection.id,
        output: projection.output,
        artifact: projection.artifact,
        render_as: projection.render_as,
        route: projection.route,
        source_status: output.status,
        clearance: output.clearance,
        asset_path: assetPath,
        sha256: blob.sha256,
        git_object: blob.gitObject,
      });

      if (stagesAsset) {
        stagedAssets.push({ projection, blob, assetPath });
        if (projection.render_as === "html-presentation") {
          if (presentation) block("duplicate-presentation", "only one HTML presentation is supported in the proof adapter");
          presentation = {
            id: projection.id,
            label: projection.label,
            route: projection.route,
            asset: `${publicAssetBase}/${assetPath}`,
            source: projection.artifact,
            sourceStatus: output.status,
            state: stateFor(output, projection.render_as),
            humanValidation: output.assurance?.human_validation ?? "pending",
          };
        }
        continue;
      }

      documents.push({
        id: projection.id,
        route: projection.route,
        group: groupFor(projection.render_as),
        state: stateFor(output, projection.render_as),
        sourceStatus: output.status,
        humanValidation: output.assurance?.human_validation ?? "pending",
        label: projection.label,
        source: projection.artifact,
        output: projection.output,
        renderAs: projection.render_as,
        content: blob.buffer.toString("utf8"),
      });
    }

    if (!projections.some((projection) => projection.output === manifest.canonical_output)) {
      block("missing-canonical-projection", `canonical output ${manifest.canonical_output} is not projected`);
    }

    artifactRecords.sort((left, right) => left.projection.localeCompare(right.projection));
    const caseBase = `/${source.collection}/${source.id}`;
    const emittedRoutes = new Set();
    for (const document of documents) emittedRoutes.add(document.route === "/" ? caseBase : `${caseBase}${document.route}`);
    for (const asset of stagedAssets) {
      emittedRoutes.add(`${publicAssetBase}/${asset.assetPath}`);
      if (asset.projection.render_as === "html-presentation") emittedRoutes.add(`${caseBase}${asset.projection.route}`);
    }
    if (presentation) emittedRoutes.add(presentation.asset);

    const stableInputs = {
      case_id: source.id,
      source_repository: source.repository,
      source_transport: sourceTransport,
      source_fetch_ref: source.fetch_ref ?? source.ref,
      source_commit: sourceCommit,
      source_adapter: source.adapter,
      source_registry_sha256: sha256(registryText),
      source_manifest_sha256: manifestBlob.sha256,
      source_account_sha256: accountBlob?.sha256 ?? null,
      builder_version: BUILDER_VERSION,
      projections: artifactRecords,
    };
    const inputDigest = sha256(`${JSON.stringify(stableInputs)}\n`);
    const sourceAccountState = publicationOutput.status === "draft"
      || publicationOutput.assurance?.human_validation === "pending"
      || outputs.some((output) => output.assurance?.human_validation === "pending")
      ? "pending"
      : "ready";
    const receipt = {
      schema: RECEIPT_SCHEMA,
      receipt_id: inputDigest,
      ...stableInputs,
      generated_at: generatedAt.toISOString(),
      verdict: "pass",
      publication_mode: source.publication,
      publication_state: publicationOutput.status,
      source_account_state: sourceAccountState,
      routes: [...emittedRoutes].sort(),
      findings: sourceAccountState === "pending"
        ? [{ level: "notice", code: "human-review-pending", message: "Independent human validation and projection ratification remain open." }]
        : [],
    };
    const receiptSerialized = serializeReceipt(receipt);

    const content = {
      schema: CONTENT_SCHEMA,
      sourceRevision: sourceCommit,
      sourceState: "Protected preview · owner-authorized build · independent review deferred",
      sourceAccountState,
      publicationState: publicationOutput.status,
      caseId: source.id,
      collection: source.collection,
      client: source.client ?? "unscoped",
      caseBase,
      catalog,
      receipt: {
        id: inputDigest,
        verdict: receipt.verdict,
        projectionCount: projections.length,
        artifactCount: artifactRecords.length,
      },
      presentation,
      assets: stagedAssets.map(({ projection, assetPath }) => ({
        source: projection.artifact,
        asset: `${publicAssetBase}/${assetPath}`,
      })),
      documents,
    };

    await mkdir(resolve(projectRoot, "work"), { recursive: true });
    const stageRoot = await mkdtemp(resolve(projectRoot, "work/source-import-"));
    const stagedContent = resolve(stageRoot, "content.json");
    const stagedCurrentReceipt = resolve(stageRoot, "build-receipt.json");
    const stagedPresentation = resolve(stageRoot, "presentation");
    await mkdir(stagedPresentation, { recursive: true });
    await writeFile(stagedContent, `${JSON.stringify(content, null, 2)}\n`);
    await writeFile(stagedCurrentReceipt, receiptSerialized);
    for (const asset of stagedAssets) {
      const target = resolve(stagedPresentation, asset.assetPath);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, asset.blob.buffer, { mode: Number.parseInt(asset.blob.mode, 8) });
    }

    await mkdir(dirname(assetTarget), { recursive: true });
    await promoteDirectory(stagedPresentation, assetTarget);
    await promoteFile(stagedContent, contentTarget);
    await promoteFile(stagedCurrentReceipt, currentReceiptTarget);
    await rm(stageRoot, { recursive: true, force: true });

    const receiptRecord = await writeImmutableReceipt(receiptsRoot, "pass", receipt);

    return { content, receipt, receiptPath: receiptRecord.path };
  } catch (error) {
    const failure = error instanceof AdapterFailure
      ? error
      : new AdapterFailure("adapter-error", error.message);
    const receipt = {
      schema: RECEIPT_SCHEMA,
      case_id: context.caseId,
      source_repository: context.sourceRepository,
      source_commit: context.sourceCommit,
      builder_version: BUILDER_VERSION,
      generated_at: generatedAt.toISOString(),
      verdict: "fail",
      routes: [],
      projections: [],
      findings: [{ level: "block", code: failure.code, message: failure.message }],
    };
    await writeImmutableReceipt(receiptsRoot, "fail", receipt);
    throw failure;
  }
}
