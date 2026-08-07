import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const TEST_PASSPHRASE = "work library test phrase";
const TEST_CLIENT_PHRASES = { tools: "tools test phrase", applied: "applied test phrase" };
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

let cachedAuthenticatedCookie;
async function authenticatedCookie() {
  if (cachedAuthenticatedCookie) return cachedAuthenticatedCookie;
  const response = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase: TEST_PASSPHRASE }).toString(),
  });
  assert.equal(response.status, 303);
  cachedAuthenticatedCookie = response.headers.get("set-cookie")?.split(";", 1)[0];
  assert.ok(cachedAuthenticatedCookie);
  return cachedAuthenticatedCookie;
}

async function signedCookie(expiresAt, scopes = "*") {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(TEST_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(`work-library-session.${expiresAt}.${scopes}`));
  const signature = [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `work-library-session=${expiresAt}.${scopes}.${signature}`;
}

const scopedCookies = new Map();
async function scopedCookie(scope) {
  if (scopedCookies.has(scope)) return scopedCookies.get(scope);
  const response = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase: TEST_CLIENT_PHRASES[scope] }).toString(),
  });
  assert.equal(response.status, 303);
  const cookie = response.headers.get("set-cookie")?.split(";", 1)[0];
  assert.ok(cookie);
  scopedCookies.set(scope, cookie);
  return cookie;
}

test("renders the protected front door without exposing the library", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>Private access — Work Library<\/title>/i);
  assert.match(html, /The decision first\. The proof one step away\./i);
  assert.match(html, /phrase is shared separately/i);
  assert.doesNotMatch(html, new RegExp(TEST_PASSPHRASE, "i"));
  // No case title leaks to an unauthenticated reader.
  assert.doesNotMatch(html, /Specchain|Forge Signal|Four Questions/i);
});

test("builds one Worker-first Cloudflare deployment", async () => {
  const config = JSON.parse(await readFile(new URL("../dist/server/wrangler.json", import.meta.url), "utf8"));
  assert.equal(config.name, "work-library-pattern");
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.assets.binding, "ASSETS");
  assert.equal(config.assets.directory, "../client");
  assert.equal(config.workers_dev, true);
  // The demo publishes on workers.dev only; no custom domain is claimed.
  assert.ok(!config.routes || config.routes.length === 0);
});

test("accepts only the configured runtime passphrase and signs the inner session", async () => {
  const wrongPassphrase = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase: "review" }).toString(),
  });
  assert.equal(wrongPassphrase.status, 303);
  assert.equal(new URL(wrongPassphrase.headers.get("location"), "http://localhost").pathname, "/");
  assert.equal(new URL(wrongPassphrase.headers.get("location"), "http://localhost").searchParams.get("error"), "passphrase");

  const currentPassphrase = await render("/api/unlock", {
    method: "POST",
    origin: "https://work-library.example",
    body: new URLSearchParams({ passphrase: TEST_PASSPHRASE, next: "/methods/specchain" }).toString(),
  });
  assert.equal(currentPassphrase.status, 303);
  assert.equal(new URL(currentPassphrase.headers.get("location"), "http://localhost").pathname, "/methods/specchain");
  assert.match(currentPassphrase.headers.get("set-cookie") ?? "", /work-library-session=\d+\.\*\.[0-9a-f]{64}/i);
  assert.match(currentPassphrase.headers.get("set-cookie") ?? "", /HttpOnly/i);
  assert.match(currentPassphrase.headers.get("set-cookie") ?? "", /SameSite=Lax/i);
  assert.match(currentPassphrase.headers.get("set-cookie") ?? "", /Secure/i);
});

test("refuses an off-site redirect target after unlock", async () => {
  const response = await render("/api/unlock", {
    method: "POST",
    body: new URLSearchParams({ passphrase: TEST_PASSPHRASE, next: "https://example.test/steal" }).toString(),
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/library");
});

test("fails closed without runtime secrets", async () => {
  const response = await render("/", { env: { ASSETS: TEST_ENV.ASSETS } });
  assert.equal(response.status, 503);
  assert.match(await response.text(), /access is unavailable/i);
});

test("rejects forged, expired, and caller-supplied authentication state", async () => {
  const forgedCookie = await render("/library", { cookie: "work-library-preview=open" });
  assert.ok([302, 303, 307, 308].includes(forgedCookie.status));

  const expiredCookie = await render("/library", { cookie: await signedCookie(Date.now() - 1_000) });
  assert.ok([302, 303, 307, 308].includes(expiredCookie.status));

  const spoofedHeader = await render("/library", { headers: { "x-work-library-authenticated": "1" } });
  assert.ok([302, 303, 307, 308].includes(spoofedHeader.status));

  // A caller cannot widen its own scope by supplying the header the worker sets.
  const spoofedScope = await render("/methods/specchain", {
    cookie: await scopedCookie("applied"),
    headers: { "x-work-library-scopes": "*" },
  });
  assert.equal(spoofedScope.status, 303);
  assert.equal(spoofedScope.headers.get("location"), "/library");
});

test("clears the inner session on lock", async () => {
  const lock = await render("/api/lock", { method: "POST", cookie: await authenticatedCookie() });
  assert.equal(lock.status, 303);
  assert.match(lock.headers.get("set-cookie") ?? "", /work-library-session=;/i);
  assert.match(lock.headers.get("set-cookie") ?? "", /Max-Age=0/i);
});

test("redirects protected routes when the review cookie is missing", async () => {
  const response = await render("/library");
  assert.ok([302, 303, 307, 308].includes(response.status));
  assert.equal(new URL(response.headers.get("location"), "http://localhost").pathname, "/");
});

test("runs the session gate before source-owned presentation assets", async () => {
  const assetPath = "/assets/cases/provenance-labels/presentation/index.html";
  const locked = await render(assetPath);
  assert.ok([302, 303, 307, 308].includes(locked.status));
  assert.equal(new URL(locked.headers.get("location"), "http://localhost").pathname, "/");

  const unlocked = await render(assetPath, { cookie: await authenticatedCookie() });
  assert.equal(unlocked.status, 200);
  assert.equal(await unlocked.text(), `asset:${assetPath}`);
  assert.match(unlocked.headers.get("cache-control") ?? "", /private, no-store/i);
});

test("renders the job-based library front door for an unlocked reviewer", async () => {
  const response = await render("/library", { cookie: await authenticatedCookie() });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /private, no-store/i);
  // React interleaves comment markers around interpolations; compare on text.
  const html = (await response.text()).replace(/<!-- -->/g, "");
  assert.match(html, /Start with what you need to know/i);
  assert.match(html, /Decisions/i);
  assert.match(html, /What should we do or authorize next/i);
  assert.match(html, /2 cases/i);
  // A shelf holding one case reads "1 case", not "1 cases".
  assert.match(html, /1 case</i);
  assert.doesNotMatch(html, /1 cases/i);
  assert.match(html, /Methods/i);
  assert.match(html, /How can this kind of work be produced or checked again/i);
  assert.match(html, /Proofs/i);
  assert.match(html, /What did a bounded test, prototype, or prior establish/i);
  assert.match(html, /The source stays in charge/i);
  assert.match(html, /Counts help navigation. They are not a measure of value/i);
});

test("renders every case exactly once across the three reader-job shelves", async () => {
  const expectations = {
    decisions: ["Specchain", "Forge Signal"],
    methods: ["Put Provenance Labels on AI Research"],
    proofs: ["The Chiropractor's Four Questions"],
  };

  const rendered = new Map();
  for (const [shelf, titles] of Object.entries(expectations)) {
    const response = await render(`/library/${shelf}`, { cookie: await authenticatedCookie() });
    assert.equal(response.status, 200, shelf);
    const html = await response.text();
    for (const title of titles) {
      assert.match(html, new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), `${title} missing from ${shelf}`);
      rendered.set(title, (rendered.get(title) ?? 0) + 1);
    }
  }
  assert.equal(rendered.size, 4);
  assert.ok([...rendered.values()].every((count) => count === 1));
});

test("keeps the collection route as a protected compatibility redirect", async () => {
  const response = await render("/methods", { cookie: await authenticatedCookie() });
  assert.ok([302, 303, 307, 308].includes(response.status));
  assert.equal(new URL(response.headers.get("location"), "http://localhost").pathname, "/library/decisions");
});

test("renders every case from its pinned source with the authority boundary intact", async () => {
  const cases = [
    ["forge-signal", /between agent-assisted research and governed publication/i],
    ["specchain", /structured agent implementation begin/i],
    ["provenance-labels", /what an AI-assisted recommendation actually knows/i],
    ["four-questions", /re-derived from its actual sources/i],
  ];

  for (const [caseId, expected] of cases) {
    const response = await render(`/methods/${caseId}`, { cookie: await authenticatedCookie() });
    assert.equal(response.status, 200, caseId);
    const html = await response.text();
    assert.match(html, expected, caseId);
    assert.match(html, /Authority boundary/i, caseId);
    assert.match(html, /does not authorize sending, implementation, or wider distribution/i, caseId);
  }
});

test("embeds source-owned HTML work products inside their canonical cases", async () => {
  for (const caseId of ["provenance-labels", "four-questions"]) {
    const response = await render(`/methods/${caseId}/presentation`, { cookie: await authenticatedCookie() });
    assert.equal(response.status, 200, caseId);
    const html = await response.text();
    assert.match(html, new RegExp(`src="/assets/cases/${caseId}/presentation/index\\.html"`, "i"), caseId);
    assert.match(html, /not a substitute for source approval/i, caseId);
  }
});

test("two cases can come from one repository at one commit through different manifests", async () => {
  const revision = /a52ba9d539de/i;
  for (const caseId of ["provenance-labels", "four-questions"]) {
    const response = await render(`/methods/${caseId}/provenance`, { cookie: await authenticatedCookie() });
    assert.equal(response.status, 200, caseId);
    const html = await response.text();
    assert.match(html, revision, caseId);
    assert.match(html, /Source transport<\/span><strong>remote/i, caseId);
  }
});

test("shows the mechanical receipt without implying human approval", async () => {
  const response = await render("/methods/specchain/provenance", { cookie: await authenticatedCookie() });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /One exact Git revision produced this case/i);
  assert.match(html, /6(?:<!-- -->)? declared files passed the allowlist/i);
  assert.match(html, /c269d4cee0c6/i);
  assert.match(html, /Source transport<\/span><strong>remote/i);
  // The receipt reports what the import proved and, separately, what it did not.
  assert.match(html, /Authority check<\/span><strong>pending/i);
  assert.match(html, /The draft has not become a decision/i);
  assert.match(html, /No sponsor disposition is recorded/i);
  assert.match(html, /does not approve the source recommendation/i);
});

test("renders exact-source reference content and names the file it came from", async () => {
  const response = await render("/methods/specchain/reference/audit-playbook", { cookie: await authenticatedCookie() });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /specchain\/docs\/audit-playbook\.md/i);
  assert.match(html, /c269d4cee0c6/i);
});

test("renders a multi-document reference library across its declared projections", async () => {
  const routes = [
    ["source", /README\.md/i],
    ["execution-profiles", /specchain\/docs\/execution-profiles\.md/i],
    ["audit-playbook", /specchain\/docs\/audit-playbook\.md/i],
    ["worked-example", /examples\/user-profile\/README\.md/i],
    ["skills", /docs\/recommended-skills\.md/i],
  ];
  for (const [route, expected] of routes) {
    const response = await render(`/methods/specchain/reference/${route}`, { cookie: await authenticatedCookie() });
    assert.equal(response.status, 200, route);
    assert.match(await response.text(), expected, route);
  }
});

test("serves only declared files — an undeclared source path is not routable", async () => {
  // Real files in the source repositories that no manifest projects.
  const undeclared = [
    "/methods/specchain/reference/CLAUDE.md",
    "/methods/forge-signal/reference/src/index.ts",
  ];
  for (const path of undeclared) {
    const response = await render(path, { cookie: await authenticatedCookie() });
    assert.equal(response.status, 404, path);
  }
});

// Path escape out of a case-owned asset root is blocked at import time, where
// the guard lives: see "blocks an asset path that escapes the case-owned asset
// root" in blueprint-adapter.test.mjs. A URL-level test cannot reach it — the
// Request constructor normalises "../" before the worker is ever called.

test("a client-scoped phrase unlocks only its own scope's cases", async () => {
  const cookie = await scopedCookie("applied");
  assert.match(cookie, /\.applied\./);

  const ownCase = await render("/methods/four-questions", { cookie });
  assert.equal(ownCase.status, 200);
  assert.match(await ownCase.text(), /The Chiropractor's Four Questions/i);

  const foreignCase = await render("/methods/specchain", { cookie });
  assert.equal(foreignCase.status, 303);
  assert.equal(foreignCase.headers.get("location"), "/library");

  // A foreign asset 404s rather than redirecting, so it cannot be probed.
  const foreignAsset = await render("/assets/cases/specchain/presentation/index.html", { cookie });
  assert.equal(foreignAsset.status, 404);
});

test("a scoped session lands on its own work, in reading order, and nothing else", async () => {
  const cookie = await scopedCookie("applied");
  const landing = await render("/library", { cookie });
  assert.equal(landing.status, 200);
  const html = await landing.text();

  assert.match(html, /2(?:<!-- -->)? documents, in the order to read them/i);
  assert.match(html, /Start here/i);
  assert.match(html, /Put Provenance Labels on AI Research/i);
  assert.match(html, /The Chiropractor's Four Questions/i);

  // Not the browsing taxonomy, and no empty shelves.
  assert.doesNotMatch(html, /Start with what you need to know/i);
  assert.doesNotMatch(html, /0(?:<!-- -->)? cases/i);

  // Names no other scope's work.
  assert.doesNotMatch(html, /Specchain|Forge Signal/i);

  // Reading order puts the Methods case before the Proofs case.
  assert.ok(
    html.indexOf("Put Provenance Labels on AI Research") < html.indexOf("The Chiropractor&#x27;s Four Questions") ||
      html.indexOf("Put Provenance Labels on AI Research") < html.indexOf("The Chiropractor's Four Questions"),
    "the Methods case should precede the Proofs case",
  );
});

test("a scoped session sees a filtered shelf", async () => {
  const cookie = await scopedCookie("tools");
  const shelf = await render("/library/decisions", { cookie });
  assert.equal(shelf.status, 200);
  const html = await shelf.text();
  assert.match(html, /Specchain/i);
  assert.doesNotMatch(html, /Put Provenance Labels on AI Research/i);
});

test("the owner phrase still gets the browsing shelves", async () => {
  const html = await (await render("/library", { cookie: await authenticatedCookie() })).text();
  assert.match(html, /Start with what you need to know/i);
  assert.doesNotMatch(html, /documents, in the order to read them/i);
});

test("a second phrase widens the session instead of replacing it", async () => {
  const appliedCookie = await scopedCookie("applied");
  const response = await render("/api/unlock", {
    method: "POST",
    cookie: appliedCookie,
    body: new URLSearchParams({ passphrase: TEST_CLIENT_PHRASES.tools }).toString(),
  });
  assert.equal(response.status, 303);
  assert.match(response.headers.get("set-cookie") ?? "", /\.applied~tools\./);
});

test("legacy two-part session cookies are rejected", async () => {
  const expiresAt = Date.now() + 60_000;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(TEST_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(`work-library-session.${expiresAt}`));
  const signature = [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const legacy = await render("/library", { cookie: `work-library-session=${expiresAt}.${signature}` });
  assert.equal(legacy.status, 303);
});
