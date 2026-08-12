import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const TEST_PASSPHRASE = "work library test phrase";
const TEST_CLIENT_PHRASES = { personal: "personal test phrase", "nc-demos": "demos test phrase" };
const TEST_SESSION_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_ENV = {
  ASSETS: { fetch: async (request) => new Response(`asset:${new URL(request.url).pathname}`, { status: 200 }) },
  WORK_LIBRARY_PASSPHRASE: TEST_PASSPHRASE,
  WORK_LIBRARY_SESSION_SECRET: TEST_SESSION_SECRET,
  WORK_LIBRARY_CLIENT_PHRASES: JSON.stringify(TEST_CLIENT_PHRASES),
};

async function render(path = "/", { cookie, method = "GET", body, headers = {}, env = TEST_ENV, origin = "http://localhost" } = {}) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`${origin}${path}`, {
      method,
      headers: {
        accept: "text/html",
        ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      ...(body ? { body } : {}),
      redirect: "manual",
    }),
    env,
    { waitUntil() {}, passThroughOnException() {} },
  );
}

// React inserts <!-- --> between adjacent interpolated text nodes. Strip them
// so an assertion reads like the sentence a reader sees.
async function bodyOf(response) {
  return (await response.text()).replaceAll("<!-- -->", "");
}

function isRedirect(response) {
  return [302, 303, 307, 308].includes(response.status);
}

function locationOf(response) {
  return new URL(response.headers.get("location"), "http://localhost").pathname;
}

async function cookieFor(passphrase) {
  const response = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase }).toString(),
  });
  assert.equal(response.status, 303);
  const cookie = response.headers.get("set-cookie")?.split(";", 1)[0];
  assert.ok(cookie);
  return cookie;
}

let cachedOwnerCookie;
async function ownerCookie() {
  cachedOwnerCookie ??= await cookieFor(TEST_PASSPHRASE);
  return cachedOwnerCookie;
}

let cachedDemosCookie;
async function demosCookie() {
  cachedDemosCookie ??= await cookieFor(TEST_CLIENT_PHRASES["nc-demos"]);
  return cachedDemosCookie;
}

async function signedCookie(expiresAt, scopes = "*") {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(TEST_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(`work-library-session.${expiresAt}.${scopes}`));
  const signature = [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `work-library-session=${expiresAt}.${scopes}.${signature}`;
}

// ---------------------------------------------------------------------------
// Front door and deployment shape
// ---------------------------------------------------------------------------

test("renders the protected front door without exposing any case", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await bodyOf(response);
  assert.match(html, /<title>Private access — Work Library<\/title>/i);
  assert.match(html, /The decision first\. The proof one step away\./i);
  assert.match(html, /phrase is shared separately/i);
  assert.doesNotMatch(html, new RegExp(TEST_PASSPHRASE, "i"));
  assert.doesNotMatch(html, /Forge Signal|iPhone Dictation|Provenance Labels/i);
});

test("builds one Worker-first Cloudflare deployment with no custom domain", async () => {
  const config = JSON.parse(await readFile(new URL("../dist/server/wrangler.json", import.meta.url), "utf8"));
  assert.equal(config.name, "work-library-pattern");
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.assets.binding, "ASSETS");
  assert.equal(config.assets.directory, "../client");
  assert.equal(config.workers_dev, true);
  // A pattern repository publishes to workers.dev only. A custom domain here
  // would point this build at somebody's live site.
  assert.equal(config.routes, undefined);
});

// ---------------------------------------------------------------------------
// Import provenance
// ---------------------------------------------------------------------------

test("imports exactly the pinned demo sources at their declared commits", async () => {
  const registry = await readFile(new URL("../sources.yml", import.meta.url), "utf8");
  const pins = {
    "forge-signal": "61929f3cd5205d49ea698ce2d9c0d24bc54d5eaa",
    "forge-site": "3496dd240daba0864476edef7f750736dd4dad5f",
    specchain: "6608b1fd80c9ed7b2830922238a810784a2b3fc8",
    "iphone-dictation": "d71662b24283e2cee918bce58550f75c4f82a583",
    "portfolio-review": "9ab8340eab935e38d61a9398c20ffdf869dc1203",
    "provenance-labels": "a52ba9d539de43b5b9360ea3fb2854d312e154f9",
    "four-questions": "a52ba9d539de43b5b9360ea3fb2854d312e154f9",
  };

  const library = JSON.parse(await readFile(new URL("../app/generated/library.json", import.meta.url), "utf8"));
  assert.deepEqual(library.cases.map((item) => item.caseId).sort(), Object.keys(pins).sort());

  for (const [caseId, commit] of Object.entries(pins)) {
    assert.equal(commit.length, 40, `${caseId} pin must be a full commit`);
    assert.match(registry, new RegExp(`expected_commit: ${commit}`), `${caseId} pin missing from sources.yml`);
    const item = library.cases.find((entry) => entry.caseId === caseId);
    assert.equal(item.sourceRevision, commit, `${caseId} built from an unpinned revision`);
  }
});

test("emits one audit snapshot per generated case", async () => {
  const library = JSON.parse(await readFile(new URL("../app/generated/library.json", import.meta.url), "utf8"));
  const snapshotRoot = new URL("../app/generated/cases/", import.meta.url);
  const snapshotIds = (await readdir(snapshotRoot)).sort();
  const caseIds = library.cases.map((item) => item.caseId).sort();
  assert.deepEqual(snapshotIds, caseIds);

  // A reader audit fingerprints the case it walked, not the aggregate bundle,
  // so one case's pin moving must not invalidate an unrelated walkthrough.
  for (const caseId of ["forge-signal", "four-questions"]) {
    const snapshot = JSON.parse(await readFile(new URL(`./${caseId}/content.json`, snapshotRoot), "utf8"));
    assert.equal(snapshot.caseId, caseId);
    assert.equal(snapshot.sourceRevision, library.cases.find((item) => item.caseId === caseId)?.sourceRevision);
  }
});

test("routes cases from a portal-owned prefix, not the source's collection slug", async () => {
  const library = JSON.parse(await readFile(new URL("../app/generated/library.json", import.meta.url), "utf8"));
  for (const item of library.cases) {
    assert.equal(item.caseBase, `/library/case/${item.caseId}`);
    // The collection a source declares is registry metadata. If it ever leaks
    // back into a URL, the portal has handed route ownership to its sources.
    assert.doesNotMatch(item.caseBase, new RegExp(`/${item.collection}/`));
  }
});

// ---------------------------------------------------------------------------
// Session gate
// ---------------------------------------------------------------------------

test("accepts only the configured runtime passphrase and signs the inner session", async () => {
  const wrongPassphrase = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase: "review" }).toString(),
  });
  assert.equal(wrongPassphrase.status, 303);
  assert.equal(locationOf(wrongPassphrase), "/");
  assert.equal(new URL(wrongPassphrase.headers.get("location"), "http://localhost").searchParams.get("error"), "passphrase");

  const correctPassphrase = await render("/api/unlock", {
    method: "POST",
    origin: "https://work-library.example",
    body: new URLSearchParams({ passphrase: TEST_PASSPHRASE, next: "/library/case/specchain" }).toString(),
  });
  assert.equal(correctPassphrase.status, 303);
  assert.equal(locationOf(correctPassphrase), "/library/case/specchain");
  assert.match(correctPassphrase.headers.get("set-cookie") ?? "", /work-library-session=\d+\.\*\.[0-9a-f]{64}/i);
  assert.match(correctPassphrase.headers.get("set-cookie") ?? "", /HttpOnly/i);
  assert.match(correctPassphrase.headers.get("set-cookie") ?? "", /SameSite=Lax/i);
  assert.match(correctPassphrase.headers.get("set-cookie") ?? "", /Secure/i);
});

test("refuses an off-site redirect target after unlock", async () => {
  const response = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase: TEST_PASSPHRASE, next: "https://example.test/steal" }).toString(),
  });
  assert.equal(response.status, 303);
  assert.equal(locationOf(response), "/library");
});

test("fails closed without runtime secrets", async () => {
  const response = await render("/", { env: { ASSETS: TEST_ENV.ASSETS } });
  assert.equal(response.status, 503);
  assert.match(await response.text(), /access is unavailable/i);
});

test("rejects forged, expired, and caller-supplied authentication state", async () => {
  const forgedCookie = await render("/library", { cookie: "work-library-preview=open" });
  assert.ok(isRedirect(forgedCookie));

  const expiredCookie = await render("/library", { cookie: await signedCookie(Date.now() - 1_000) });
  assert.ok(isRedirect(expiredCookie));

  const spoofedHeader = await render("/library", { headers: { "x-work-library-authenticated": "1" } });
  assert.ok(isRedirect(spoofedHeader));

  const spoofedScopes = await render("/library/case/forge-signal", {
    cookie: await demosCookie(),
    headers: { "x-work-library-scopes": "*" },
  });
  assert.ok(isRedirect(spoofedScopes), "a caller-supplied scope header must not widen a session");
});

test("legacy two-part session cookies are rejected", async () => {
  const encoder = new TextEncoder();
  const expiresAt = Date.now() + 60_000;
  const key = await crypto.subtle.importKey("raw", encoder.encode(TEST_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(`work-library-session.${expiresAt}`));
  const signature = [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const response = await render("/library", { cookie: `work-library-session=${expiresAt}.${signature}` });
  assert.ok(isRedirect(response));
});

test("clears the inner session on lock", async () => {
  const lock = await render("/api/lock", { method: "POST", cookie: await ownerCookie() });
  assert.equal(lock.status, 303);
  assert.match(lock.headers.get("set-cookie") ?? "", /work-library-session=;/i);
  assert.match(lock.headers.get("set-cookie") ?? "", /Max-Age=0/i);
});

test("redirects protected routes when the review cookie is missing", async () => {
  const response = await render("/library");
  assert.ok(isRedirect(response));
  assert.equal(locationOf(response), "/");
});

test("runs the session gate before source-owned presentation assets", async () => {
  const assetPath = "/assets/cases/provenance-labels/presentation/index.html";
  const locked = await render(assetPath);
  assert.ok(isRedirect(locked));
  assert.equal(locationOf(locked), "/");

  const unlocked = await render(assetPath, { cookie: await ownerCookie() });
  assert.equal(unlocked.status, 200);
  assert.equal(await unlocked.text(), `asset:${assetPath}`);
  assert.match(unlocked.headers.get("cache-control") ?? "", /private, no-store/i);
});

// ---------------------------------------------------------------------------
// Client-scoped access — the leakage boundary
// ---------------------------------------------------------------------------

test("a client-scoped phrase opens only its own client's cases", async () => {
  const cookie = await demosCookie();

  for (const caseId of ["provenance-labels", "four-questions"]) {
    const granted = await render(`/library/case/${caseId}`, { cookie });
    assert.equal(granted.status, 200, `${caseId} should be visible to its own scope`);
  }

  // The denial path is the one that silently breaks: if the gate stops
  // resolving a case id, every page still renders 200 for everyone.
  for (const caseId of ["forge-signal", "forge-site", "specchain", "iphone-dictation", "portfolio-review"]) {
    const denied = await render(`/library/case/${caseId}`, { cookie });
    assert.ok(isRedirect(denied), `${caseId} must not render for an out-of-scope session`);
    assert.equal(locationOf(denied), "/library");

    const deniedDocument = await render(`/library/case/${caseId}/reference/source`, { cookie });
    assert.ok(isRedirect(deniedDocument), `${caseId} documents must not render for an out-of-scope session`);
  }
});

test("a client-scoped session cannot fetch another client's source assets", async () => {
  const cookie = await demosCookie();
  const denied = await render("/assets/cases/portfolio-review/presentation/index.html", { cookie });
  assert.equal(denied.status, 404, "an out-of-scope asset must 404, not fall through to the asset binding");

  const granted = await render("/assets/cases/provenance-labels/presentation/index.html", { cookie });
  assert.equal(granted.status, 200);
});

test("a client-scoped session sees a filtered library, not an empty shelf grid", async () => {
  const cookie = await demosCookie();
  const home = await render("/library", { cookie });
  assert.equal(home.status, 200);
  const html = await bodyOf(home);
  assert.match(html, /2 cases, in the order to read them/i);
  assert.match(html, /Put Provenance Labels on AI Research/i);
  assert.match(html, /The Chiropractor&#x27;s Four Questions|The Chiropractor's Four Questions/i);
  assert.match(html, /This is everything your passphrase opens/i);
  assert.doesNotMatch(html, /Forge Signal|Forge Site|Specchain|iPhone Dictation|Portfolio Review/i);

  const shelf = await render("/library/methods", { cookie });
  assert.equal(shelf.status, 200);
  const shelfHtml = await bodyOf(shelf);
  assert.match(shelfHtml, /2 cases · Reuse/i);
  assert.doesNotMatch(shelfHtml, /Forge Signal|Forge Site|Specchain/i);
});

test("the owner phrase still gets the browsing shelves", async () => {
  const response = await render("/library", { cookie: await ownerCookie() });
  assert.equal(response.status, 200);
  const html = await bodyOf(response);
  assert.match(html, /Start with what you need to know/i);
  assert.doesNotMatch(html, /This is everything your passphrase opens/i);
});

test("a second phrase widens the session instead of replacing it", async () => {
  const first = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase: TEST_CLIENT_PHRASES["nc-demos"] }).toString(),
  });
  const firstCookie = first.headers.get("set-cookie")?.split(";", 1)[0];

  const second = await render("/api/unlock", {
    method: "POST",
    cookie: firstCookie,
    body: new URLSearchParams({ passphrase: TEST_CLIENT_PHRASES.personal }).toString(),
  });
  const widened = second.headers.get("set-cookie")?.split(";", 1)[0];
  assert.match(widened ?? "", /work-library-session=\d+\.nc-demos~personal\./);

  const stillGranted = await render("/library/case/provenance-labels", { cookie: widened });
  assert.equal(stillGranted.status, 200, "the first scope must survive the second unlock");
  const newlyGranted = await render("/library/case/forge-signal", { cookie: widened });
  assert.equal(newlyGranted.status, 200, "the second scope must be added");
});

// ---------------------------------------------------------------------------
// Reader encounters
// ---------------------------------------------------------------------------

test("renders the job-based library front door for an unlocked reviewer", async () => {
  const response = await render("/library", { cookie: await ownerCookie() });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /private, no-store/i);
  const html = await bodyOf(response);
  assert.match(html, /Start with what you need to know/i);
  assert.match(html, /What should we do or authorize next/i);
  assert.match(html, /How can this kind of work be produced or checked again/i);
  assert.match(html, /What did a bounded test, prototype, or prior establish/i);
  // 1 Decision, 5 Methods, 1 Proof — and the singular is not "1 cases".
  assert.match(html, /<small>1 case<\/small>/);
  assert.match(html, /<small>5 cases<\/small>/);
  assert.match(html, /The source stays in charge/i);
  assert.match(html, /Counts help navigation. They are not a measure of value/i);
});

test("renders every case exactly once across the three reader-job shelves", async () => {
  const expectations = {
    decisions: ["iPhone Dictation"],
    methods: ["Forge Signal", "Forge Site", "Specchain", "Put Provenance Labels on AI Research", "Four Questions"],
    proofs: ["Portfolio Review"],
  };

  const rendered = new Map();
  for (const [shelf, titles] of Object.entries(expectations)) {
    const response = await render(`/library/${shelf}`, { cookie: await ownerCookie() });
    assert.equal(response.status, 200, shelf);
    const html = await bodyOf(response);
    for (const title of titles) {
      assert.match(html, new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), `${title} missing from ${shelf}`);
      rendered.set(title, (rendered.get(title) ?? 0) + 1);
    }
  }
  assert.equal(rendered.size, 7);
  assert.ok([...rendered.values()].every((count) => count === 1));
});

test("renders every case from its pinned source with its own question", async () => {
  const cases = [
    ["forge-signal", /between agent-assisted research and governed publication/i],
    ["forge-site", /reuse from the site-delivery playbook/i],
    ["specchain", /structured agent implementation begin/i],
    ["iphone-dictation", /smallest iPhone dictation product/i],
    ["portfolio-review", /route-purpose, first-encounter, real-preview/i],
    ["provenance-labels", /what an AI-assisted recommendation actually knows/i],
    ["four-questions", /re-derived from its actual sources/i],
  ];

  for (const [caseId, expected] of cases) {
    const response = await render(`/library/case/${caseId}`, { cookie: await ownerCookie() });
    assert.equal(response.status, 200, caseId);
    const html = await bodyOf(response);
    assert.match(html, expected, caseId);
    assert.match(html, /Authority boundary/i, caseId);
    assert.match(html, /It does not authorize sending, implementation, or wider distribution/i, caseId);
  }
});

test("leads a case with the source lifecycle rather than upgrading it", async () => {
  // forge-signal's own overview is draft; specchain's is ready. The portal must
  // report each as the source left it.
  const draft = await render("/library/case/forge-signal", { cookie: await ownerCookie() });
  assert.match(await bodyOf(draft), /Source lifecycle: draft/i);

  const ready = await render("/library/case/specchain", { cookie: await ownerCookie() });
  assert.match(await bodyOf(ready), /Source lifecycle: ready/i);
});

test("renders exact-source reference content behind its rail group", async () => {
  const response = await render("/library/case/forge-signal/reference/extensibility", { cookie: await ownerCookie() });
  assert.equal(response.status, 200);
  const html = await bodyOf(response);
  assert.match(html, /Extensibility guide/i);
  assert.match(html, /Rendered from the exact source file named below/i);
  assert.match(html, /Canonical source/i);
  assert.match(html, /Reference/i);
});

test("derives rail groups from document kind", async () => {
  const response = await render("/library/case/portfolio-review", { cookie: await ownerCookie() });
  const html = await bodyOf(response);
  // portfolio-review declares specification, assessment, and reference kinds.
  // Those must land in the Current state and Reference rail groups.
  const railGroups = [...html.matchAll(/<div class="rail-group"[^>]*><p>([^<]+)<\/p>/g)].map((match) => match[1]);
  assert.deepEqual(railGroups, ["Start here", "Current state", "Reference"]);
  // The shelf vocabulary is reserved. A rail group may never reuse it, or one
  // word means two things on one screen.
  assert.ok(railGroups.every((group) => !["Decisions", "Methods", "Proofs"].includes(group)));
});

test("embeds a source-owned HTML work product as a review object", async () => {
  for (const caseId of ["provenance-labels", "four-questions"]) {
    const response = await render(`/library/case/${caseId}/presentation`, { cookie: await ownerCookie() });
    assert.equal(response.status, 200, caseId);
    const html = await bodyOf(response);
    assert.match(html, /HTML work product/i);
    assert.match(html, /Protected preview/i);
    assert.match(html, /not a substitute for source approval or a recorded decision/i);
    assert.match(html, new RegExp(`/assets/cases/${caseId}/presentation`), caseId);
  }
});

test("shows the mechanical receipt without implying human approval", async () => {
  const response = await render("/library/case/four-questions/provenance", { cookie: await ownerCookie() });
  assert.equal(response.status, 200);
  const html = await bodyOf(response);
  assert.match(html, /Build receipt/i);
  assert.match(html, /It does not approve the source recommendation/i);
  assert.match(html, /The draft has not become a decision/i);
  assert.match(html, /No sponsor disposition is recorded/i);
  assert.match(html, /a52ba9d539de43b5b9360ea3fb2854d312e154f9/);
  assert.match(html, /Files admitted to the build/i);
  // A reader must be able to check a remote pin against a real repository.
  assert.match(html, /remote/i);
});

test("renders the failure-state reference for an unlocked reviewer", async () => {
  const response = await render("/library/experience-states", { cookie: await ownerCookie() });
  assert.equal(response.status, 200);
  const html = await bodyOf(response);
  assert.match(html, /Restricted/i);
  assert.match(html, /Missing/i);
  assert.match(html, /Stale/i);
  assert.match(html, /Draft/i);
  assert.match(html, /These are product states, not decorative badges/i);

  const locked = await render("/library/experience-states");
  assert.ok(isRedirect(locked));
});

test("an unknown case is not found rather than silently empty", async () => {
  const response = await render("/library/case/no-such-case", { cookie: await ownerCookie() });
  assert.equal(response.status, 404);
});
