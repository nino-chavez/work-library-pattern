import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { AdapterFailure, buildSourcePackage } from "../scripts/lib/blueprint-adapter.mjs";

async function write(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, value);
}

function runGit(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function commit(root, message) {
  runGit(root, ["add", "."]);
  runGit(root, ["-c", "user.name=Work Library Test", "-c", "user.email=work-library@example.test", "commit", "-m", message]);
  return runGit(root, ["rev-parse", "HEAD"]);
}

function account({ decisionStatus = "ready", decisionClearance = "internal", decisionArtifact = "docs/decision.md" } = {}) {
  return `schema: actor-output/1
initiative: fixture-case
account:
  publication: work-library.publication.yml
outputs:
  - id: decision
    type: decision-record
    status: ${decisionStatus}
    artifact: ${decisionArtifact}
    clearance: ${decisionClearance}
    assurance:
      human_validation: pending
  - id: reference
    type: reference-library
    status: draft
    artifact: refs/
    clearance: internal
    assurance:
      human_validation: pending
  - id: presentation
    type: html-presentation
    status: draft
    artifact: presentation/
    clearance: internal
    assurance:
      human_validation: pending
  - id: publication
    type: publication-projection
    status: draft
    artifact: work-library.publication.yml
    clearance: internal
`;
}

function manifest({ decisionArtifact = "docs/decision.md" } = {}) {
  return `schema: work-library-publication/0
case_id: fixture-case
adapter: blueprint
account: actor-output.yml
canonical_output: decision
catalog:
  title: Fixture case
  subtitle: Adapter test
  question: Can one exact source become one protected case?
  summary: The fixture verifies source pinning, lifecycle, clearance, and exact-file projection.
collection_candidates: [fixtures]
projections:
  - id: decision
    output: decision
    artifact: ${decisionArtifact}
    render_as: executive-decision
    register: practitioner
    label: Decision
    nav_label: Decide
    route: /
  - id: reference
    output: reference
    artifact: refs/method.md
    render_as: reference-document
    label: Method
    route: /reference/method
  - id: presentation
    output: presentation
    artifact: presentation/index.html
    render_as: html-presentation
    label: Presentation
    route: /presentation
  - id: presentation-runtime
    output: presentation
    artifact: presentation/vendor/runtime.js
    render_as: static-asset
    label: Presentation runtime
    route: /presentation/vendor/runtime.js
exclude:
  - secret/**
`;
}

async function writeRegistry(portalRoot, repository, ref, options = {}) {
  const repositoryKind = options.repositoryKind ?? "local";
  const adapter = options.adapter ?? "blueprint";
  const expectedCommit = options.expectedCommit ? `\n    expected_commit: ${options.expectedCommit}` : "";
  const fetchRef = options.fetchRef ? `\n    fetch_ref: ${options.fetchRef}` : "";
  await write(resolve(portalRoot, "sources.yml"), `schema: work-library-sources/0
sources:
  - id: fixture-case
    adapter: ${adapter}
    repository_kind: ${repositoryKind}
    repository: ${repository}
    ref: ${ref}${expectedCommit}${fetchRef}
    manifest: work-library.publication.yml
    collection: fixtures
    access_policy: owner-protected-preview
    publication: preview
    maximum_clearance: internal
    asset_roots: [/presentation/]
`);
}

function gitManifest() {
  return `schema: work-library-publication/0
case_id: fixture-case
adapter: git-manifest
canonical_output: package
catalog:
  title: Fixture case
  subtitle: Compatibility adapter test
  question: Can a mature repository publish without adopting Blueprint?
  summary: The fixture preserves draft state while importing only exact declared files.
collection_candidates: [fixtures]
publication:
  status: draft
  clearance: internal
  assurance:
    human_validation: pending
outputs:
  - id: package
    type: artifact-family
    status: draft
    artifact: docs/package/
    clearance: internal
    assurance:
      human_validation: pending
projections:
  - id: scope
    output: package
    artifact: docs/package/01-scope.md
    render_as: executive-decision
    label: Scope
    route: /
  - id: requirements
    output: package
    artifact: docs/package/02-requirements.md
    render_as: reference-document
    label: Requirements
    route: /reference/requirements
exclude:
  - docs/package/README.md
  - docs/private/**
`;
}

function sectionalGitManifest({ duplicateLabel = false } = {}) {
  return `schema: work-library-publication/0
case_id: fixture-case
adapter: git-manifest
canonical_output: package
catalog:
  title: Fixture case
  subtitle: Sectional navigation test
  question: Can one authority chain stay navigable as its document set grows?
  summary: Source-owned work areas preserve one pin while bounding the visible rail.
navigation:
  sections:
    - id: decision
      label: Decision
      summary: Start with what requires a choice.
      entry: /
    - id: reference
      label: Reference
      summary: Inspect the material behind the choice.
      entry: /reference/requirements
collection_candidates: [fixtures]
publication:
  status: draft
  clearance: internal
  assurance:
    human_validation: pending
outputs:
  - id: package
    type: artifact-family
    status: draft
    artifact: docs/package/
    clearance: internal
    assurance:
      human_validation: pending
projections:
  - id: scope
    output: package
    artifact: docs/package/01-scope.md
    render_as: markdown-document
    kind: decision
    label: Full decision title
    nav_label: Open decision
    section: decision
    route: /
  - id: requirements
    output: package
    artifact: docs/package/02-requirements.md
    render_as: markdown-document
    kind: reference
    register: practitioner
    label: Full reference title
    nav_label: ${duplicateLabel ? "Open decision" : "Source requirements"}
    section: ${duplicateLabel ? "decision" : "reference"}
    route: /reference/requirements
`;
}

function overloadedGitManifest() {
  const projections = Array.from({ length: 25 }, (_, index) => `  - id: page-${index + 1}
    output: package
    artifact: docs/package/page-${index + 1}.md
    render_as: markdown-document
    kind: reference
    label: Page ${index + 1}
    route: ${index === 0 ? "/" : `/page-${index + 1}`}`).join("\n");

  return `schema: work-library-publication/0
case_id: fixture-case
adapter: git-manifest
canonical_output: package
catalog:
  title: Fixture case
  subtitle: Navigation overload test
  question: Will an oversized flat rail fail before publication?
  summary: The fixture exceeds the flat navigation ceiling without declaring work areas.
collection_candidates: [fixtures]
publication:
  status: draft
  clearance: internal
  assurance:
    human_validation: pending
outputs:
  - id: package
    type: artifact-family
    status: draft
    artifact: docs/package/
    clearance: internal
    assurance:
      human_validation: pending
projections:
${projections}
`;
}

function htmlGitManifest({ assetPath = "index.html" } = {}) {
  return `schema: work-library-publication/0
case_id: fixture-case
adapter: git-manifest
canonical_output: assessment
catalog:
  title: Fixture case
  subtitle: Standalone HTML test
  question: Can one exact HTML file publish outside presentation/?
  summary: The fixture maps one source-owned memo to one case-owned asset path.
collection_candidates: [fixtures]
publication:
  status: draft
  clearance: internal
  assurance:
    human_validation: pending
outputs:
  - id: assessment
    type: html-work-product
    status: draft
    artifact: docs/package/assessment.html
    clearance: internal
    assurance:
      human_validation: pending
projections:
  - id: assessment
    output: assessment
    artifact: docs/package/assessment.html
    render_as: html-presentation
    asset_path: ${assetPath}
    label: Assessment
    route: /presentation
`;
}

function multipleHtmlGitManifest() {
  return `schema: work-library-publication/0
case_id: fixture-case
adapter: git-manifest
canonical_output: presentations
catalog:
  title: Fixture case
  subtitle: Multiple HTML test
  question: Can two exact HTML files publish under one case?
  summary: The fixture maps two source-owned presentations to separate routes and assets.
collection_candidates: [fixtures]
publication:
  status: draft
  clearance: internal
  assurance:
    human_validation: pending
outputs:
  - id: presentations
    type: html-work-products
    status: draft
    artifact: presentation/
    clearance: internal
    assurance:
      human_validation: pending
projections:
  - id: primary
    output: presentations
    artifact: presentation/index.html
    render_as: html-presentation
    label: Primary presentation
    route: /presentation
  - id: comparison
    output: presentations
    artifact: presentation/comparison.html
    render_as: html-presentation
    label: Comparison presentation
    route: /comparison
`;
}

async function gitManifestFixture() {
  const root = await mkdtemp(resolve(tmpdir(), "work-library-git-manifest-"));
  const sourceRoot = resolve(root, "source");
  const portalRoot = resolve(root, "portal");
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(portalRoot, { recursive: true });
  runGit(sourceRoot, ["init", "--quiet"]);
  await write(resolve(sourceRoot, "work-library.publication.yml"), gitManifest());
  await write(resolve(sourceRoot, "docs/package/01-scope.md"), "# Scope\n\nDraft scope.\n");
  await write(resolve(sourceRoot, "docs/package/02-requirements.md"), "# Requirements\n\nDraft requirements.\n");
  await write(resolve(sourceRoot, "docs/package/README.md"), "internal package instructions\n");
  await write(resolve(sourceRoot, "docs/private/research.md"), "must never publish\n");
  const revision = await commit(sourceRoot, "git manifest fixture");
  await writeRegistry(portalRoot, sourceRoot, revision, { adapter: "git-manifest" });
  return { root, sourceRoot, portalRoot, revision };
}

async function createBareRemote(fx, name = "remote.git") {
  const remoteRoot = resolve(fx.root, name);
  execFileSync("git", ["clone", "--quiet", "--bare", fx.sourceRoot, remoteRoot], {
    cwd: fx.root,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return remoteRoot;
}

async function fixture(options = {}) {
  const root = await mkdtemp(resolve(tmpdir(), "work-library-adapter-"));
  const sourceRoot = resolve(root, "source");
  const portalRoot = resolve(root, "portal");
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(portalRoot, { recursive: true });
  runGit(sourceRoot, ["init", "--quiet"]);
  await write(resolve(sourceRoot, "actor-output.yml"), account(options));
  await write(resolve(sourceRoot, "work-library.publication.yml"), manifest(options));
  await write(resolve(sourceRoot, "docs/decision.md"), "# Decision\n\nVersion one.\n");
  await write(resolve(sourceRoot, "refs/method.md"), "# Method\n\nDraft method.\n");
  await write(resolve(sourceRoot, "presentation/index.html"), "<!doctype html><title>Deck</title><script src=\"vendor/runtime.js\"></script>");
  await write(resolve(sourceRoot, "presentation/vendor/runtime.js"), "globalThis.deckReady = true;\n");
  await write(resolve(sourceRoot, "secret/internal.md"), "must never publish\n");
  const firstCommit = await commit(sourceRoot, "fixture one");
  const branch = runGit(sourceRoot, ["branch", "--show-current"]);
  await writeRegistry(portalRoot, sourceRoot, firstCommit);
  return { root, sourceRoot, portalRoot, firstCommit, branch };
}

async function generated(portalRoot) {
  return JSON.parse(await readFile(resolve(portalRoot, "app/generated/content.json"), "utf8"));
}

test("imports only declared files from the exact Git revision", async () => {
  const fx = await fixture();
  const result = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });
  const firstContent = await readFile(resolve(fx.portalRoot, "app/generated/content.json"), "utf8");
  await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:01:00.000Z" });
  assert.equal(result.receipt.verdict, "pass");
  assert.equal(result.receipt.source_commit, fx.firstCommit);
  assert.equal(result.receipt.projections.length, 4);
  assert.equal(result.content.documents.length, 2);
  assert.equal(result.content.documents.find((document) => document.id === "decision").navLabel, "Decide");
  assert.equal(result.content.documents.find((document) => document.id === "decision").register, "practitioner");
  assert.equal(result.content.presentation.sourceStatus, "draft");
  assert.deepEqual(result.content.assets, [
    { source: "presentation/index.html", asset: "/presentation/index.html" },
    { source: "presentation/vendor/runtime.js", asset: "/presentation/vendor/runtime.js" },
  ]);
  assert.doesNotMatch(JSON.stringify(result.content), /must never publish/);
  assert.equal(await readFile(resolve(fx.portalRoot, "app/generated/content.json"), "utf8"), firstContent);
  await assert.rejects(readFile(resolve(fx.portalRoot, "public/presentation/secret/internal.md")), /ENOENT/);
});

test("imports a draft Git-manifest package without inventing a Blueprint account", async () => {
  const fx = await gitManifestFixture();
  const result = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });

  assert.equal(result.receipt.verdict, "pass");
  assert.equal(result.receipt.source_commit, fx.revision);
  assert.equal(result.receipt.source_adapter, "git-manifest");
  assert.equal(result.receipt.source_account_sha256, null);
  assert.equal(result.receipt.publication_state, "draft");
  assert.equal(result.content.sourceAccountState, "pending");
  assert.equal(result.content.documents.length, 2);
  assert.ok(result.content.documents.every((document) => document.state === "draft"));
  assert.doesNotMatch(JSON.stringify(result.content), /internal package instructions|must never publish/);
  assert.deepEqual(result.receipt.projections.map((projection) => projection.artifact).sort(), [
    "docs/package/01-scope.md",
    "docs/package/02-requirements.md",
  ]);
});

test("carries source-owned work areas, concise labels, and reader register", async () => {
  const fx = await gitManifestFixture();
  await write(resolve(fx.sourceRoot, "work-library.publication.yml"), sectionalGitManifest());
  const revision = await commit(fx.sourceRoot, "sectional navigation fixture");
  await writeRegistry(fx.portalRoot, fx.sourceRoot, revision, { adapter: "git-manifest" });

  const result = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-12T12:00:00.000Z" });

  assert.deepEqual(result.content.navigation.sections.map(({ id, entry }) => ({ id, entry })), [
    { id: "decision", entry: "/" },
    { id: "reference", entry: "/reference/requirements" },
  ]);
  assert.deepEqual(
    result.content.documents.map(({ id, navLabel, register, section, group }) => ({ id, navLabel, register, section, group })),
    [
      { id: "scope", navLabel: "Open decision", register: "lay", section: "decision", group: "Needs a decision" },
      { id: "requirements", navLabel: "Source requirements", register: "practitioner", section: "reference", group: "Reference" },
    ],
  );
});

test("blocks duplicate labels inside one work area and oversized flat cases", async () => {
  const duplicate = await gitManifestFixture();
  await write(resolve(duplicate.sourceRoot, "work-library.publication.yml"), sectionalGitManifest({ duplicateLabel: true }));
  const duplicateRevision = await commit(duplicate.sourceRoot, "duplicate navigation label fixture");
  await writeRegistry(duplicate.portalRoot, duplicate.sourceRoot, duplicateRevision, { adapter: "git-manifest" });
  await assert.rejects(
    buildSourcePackage({ projectRoot: duplicate.portalRoot, generatedAt: "2026-08-12T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "duplicate-nav-label",
  );

  const overloaded = await gitManifestFixture();
  await write(resolve(overloaded.sourceRoot, "work-library.publication.yml"), overloadedGitManifest());
  const overloadedRevision = await commit(overloaded.sourceRoot, "flat navigation overload fixture");
  await writeRegistry(overloaded.portalRoot, overloaded.sourceRoot, overloadedRevision, { adapter: "git-manifest" });
  await assert.rejects(
    buildSourcePackage({ projectRoot: overloaded.portalRoot, generatedAt: "2026-08-12T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "navigation-overload",
  );
});

test("stages one explicitly mapped HTML work product outside presentation/", async () => {
  const fx = await gitManifestFixture();
  await write(resolve(fx.sourceRoot, "work-library.publication.yml"), htmlGitManifest());
  await write(resolve(fx.sourceRoot, "docs/package/assessment.html"), "<!doctype html><title>Assessment</title>");
  const revision = await commit(fx.sourceRoot, "standalone html fixture");
  await writeRegistry(fx.portalRoot, fx.sourceRoot, revision, { adapter: "git-manifest" });

  const result = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });

  assert.equal(result.content.documents.length, 0);
  assert.equal(result.content.presentation.asset, "/presentation/index.html");
  assert.equal(result.content.presentation.source, "docs/package/assessment.html");
  assert.equal(result.receipt.projections[0].asset_path, "index.html");
  assert.match(await readFile(resolve(fx.portalRoot, "public/presentation/index.html"), "utf8"), /Assessment/);
});

test("stages multiple HTML work products with independent routes", async () => {
  const fx = await gitManifestFixture();
  await write(resolve(fx.sourceRoot, "work-library.publication.yml"), multipleHtmlGitManifest());
  await write(resolve(fx.sourceRoot, "presentation/index.html"), "<!doctype html><title>Primary</title>");
  await write(resolve(fx.sourceRoot, "presentation/comparison.html"), "<!doctype html><title>Comparison</title>");
  const revision = await commit(fx.sourceRoot, "multiple html fixture");
  await writeRegistry(fx.portalRoot, fx.sourceRoot, revision, { adapter: "git-manifest" });

  const result = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });

  assert.equal(result.content.presentation.id, "primary");
  assert.deepEqual(result.content.presentations.map(({ id, route, asset }) => ({ id, route, asset })), [
    { id: "primary", route: "/presentation", asset: "/presentation/index.html" },
    { id: "comparison", route: "/comparison", asset: "/presentation/comparison.html" },
  ]);
  assert.match(await readFile(resolve(fx.portalRoot, "public/presentation/comparison.html"), "utf8"), /Comparison/);
  assert.ok(result.receipt.routes.includes("/library/case/fixture-case/comparison"));
  assert.ok(result.receipt.routes.includes("/presentation/comparison.html"));
});

test("blocks an asset path that escapes the case-owned asset root", async () => {
  const fx = await gitManifestFixture();
  await write(resolve(fx.sourceRoot, "work-library.publication.yml"), htmlGitManifest({ assetPath: "../escape.html" }));
  await write(resolve(fx.sourceRoot, "docs/package/assessment.html"), "<!doctype html><title>Assessment</title>");
  const revision = await commit(fx.sourceRoot, "unsafe html fixture");
  await writeRegistry(fx.portalRoot, fx.sourceRoot, revision, { adapter: "git-manifest" });

  await assert.rejects(
    buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "unsafe-source-path",
  );
});

test("fetches a pinned remote commit into an isolated bare cache", async () => {
  const fx = await fixture();
  const remoteRoot = await createBareRemote(fx);
  await write(resolve(fx.sourceRoot, "docs/decision.md"), "# Decision\n\nVersion two.\n");
  await commit(fx.sourceRoot, "fixture two");
  runGit(fx.sourceRoot, ["push", "--quiet", `file://${remoteRoot}`, `${fx.branch}:${fx.branch}`]);
  await write(resolve(fx.sourceRoot, "docs/decision.md"), "# Decision\n\nUncommitted working-tree change.\n");
  await writeRegistry(fx.portalRoot, `file://${remoteRoot}`, fx.firstCommit, {
    repositoryKind: "remote",
    fetchRef: fx.branch,
  });

  const result = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });
  assert.equal(result.receipt.source_transport, "remote");
  assert.equal(result.receipt.source_fetch_ref, fx.branch);
  assert.equal(result.receipt.source_commit, fx.firstCommit);
  assert.match(result.content.documents.find((document) => document.id === "decision").content, /Version one/);
  assert.doesNotMatch(result.content.documents.find((document) => document.id === "decision").content, /Uncommitted/);
  assert.equal((await readdir(resolve(fx.portalRoot, "work/source-cache"))).length, 1);
});

test("rejects mutable remote refs and contradictory expected revisions", async () => {
  const mutable = await fixture();
  const mutableRemote = await createBareRemote(mutable);
  await writeRegistry(mutable.portalRoot, `file://${mutableRemote}`, "main", { repositoryKind: "remote" });
  await assert.rejects(
    buildSourcePackage({ projectRoot: mutable.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "remote-ref-not-pinned",
  );

  const mismatch = await fixture();
  const mismatchRemote = await createBareRemote(mismatch);
  await writeRegistry(mismatch.portalRoot, `file://${mismatchRemote}`, mismatch.firstCommit, {
    repositoryKind: "remote",
    expectedCommit: "0000000000000000000000000000000000000000",
  });
  await assert.rejects(
    buildSourcePackage({ projectRoot: mismatch.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "revision-mismatch",
  );
});

test("rejects embedded remote credentials and a cache whose origin changed", async () => {
  const credentialed = await fixture();
  await writeRegistry(
    credentialed.portalRoot,
    "https://secret@example.test/repo.git",
    credentialed.firstCommit,
    { repositoryKind: "remote" },
  );
  await assert.rejects(
    buildSourcePackage({ projectRoot: credentialed.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "remote-credentials",
  );

  const changedOrigin = await fixture();
  const firstRemote = await createBareRemote(changedOrigin, "first.git");
  const secondRemote = await createBareRemote(changedOrigin, "second.git");
  await writeRegistry(changedOrigin.portalRoot, `file://${firstRemote}`, changedOrigin.firstCommit, { repositoryKind: "remote" });
  await buildSourcePackage({ projectRoot: changedOrigin.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });
  const [cacheName] = await readdir(resolve(changedOrigin.portalRoot, "work/source-cache"));
  const cacheRoot = resolve(changedOrigin.portalRoot, "work/source-cache", cacheName);
  runGit(cacheRoot, ["remote", "set-url", "origin", `file://${secondRemote}`]);
  await assert.rejects(
    buildSourcePackage({ projectRoot: changedOrigin.portalRoot, generatedAt: "2026-08-02T12:01:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "remote-cache-mismatch",
  );
});

test("blocks a missing projected file and leaves the prior publication unchanged", async () => {
  const fx = await fixture();
  await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });
  const before = await readFile(resolve(fx.portalRoot, "app/generated/content.json"), "utf8");
  await write(resolve(fx.sourceRoot, "work-library.publication.yml"), manifest({ decisionArtifact: "docs/missing.md" }));
  await write(resolve(fx.sourceRoot, "actor-output.yml"), account({ decisionArtifact: "docs/missing.md" }));
  const badCommit = await commit(fx.sourceRoot, "missing projection");
  await writeRegistry(fx.portalRoot, fx.sourceRoot, badCommit);
  await assert.rejects(
    buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:01:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "missing-artifact",
  );
  assert.equal(await readFile(resolve(fx.portalRoot, "app/generated/content.json"), "utf8"), before);
  assert.equal((await readdir(resolve(fx.portalRoot, "outputs/build-receipts/fail"))).length, 1);
});

test("blocks source clearance broader than the portal policy", async () => {
  const fx = await fixture({ decisionClearance: "restricted" });
  await assert.rejects(
    buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "clearance",
  );
});

test("preserves an honest draft canonical state in preview and blocks retired output", async () => {
  const draft = await fixture({ decisionStatus: "draft" });
  const draftResult = await buildSourcePackage({ projectRoot: draft.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });
  assert.equal(draftResult.content.documents.find((document) => document.id === "decision").state, "draft");

  const retired = await fixture({ decisionStatus: "retired" });
  await assert.rejects(
    buildSourcePackage({ projectRoot: retired.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" }),
    (error) => error instanceof AdapterFailure && error.code === "lifecycle",
  );
});

test("rebuilds an earlier revision without overwriting newer source evidence", async () => {
  const fx = await fixture();
  const first = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:00:00.000Z" });
  await write(resolve(fx.sourceRoot, "docs/decision.md"), "# Decision\n\nVersion two.\n");
  const secondCommit = await commit(fx.sourceRoot, "fixture two");
  await writeRegistry(fx.portalRoot, fx.sourceRoot, secondCommit);
  const second = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:01:00.000Z" });
  assert.notEqual(second.receipt.receipt_id, first.receipt.receipt_id);
  assert.match((await generated(fx.portalRoot)).documents[0].content, /Version two/);

  await writeRegistry(fx.portalRoot, fx.sourceRoot, fx.firstCommit);
  const recovered = await buildSourcePackage({ projectRoot: fx.portalRoot, generatedAt: "2026-08-02T12:02:00.000Z" });
  assert.equal(recovered.receipt.receipt_id, first.receipt.receipt_id);
  assert.match((await generated(fx.portalRoot)).documents[0].content, /Version one/);
  assert.equal((await readdir(resolve(fx.portalRoot, "outputs/build-receipts/pass"))).length, 3);
});
