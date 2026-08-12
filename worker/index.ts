/** Cloudflare Worker entry point for the Work Library. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import accessMap from "../app/generated/access-map.json";

interface Env {
  ASSETS: Fetcher;
  WORK_LIBRARY_PASSPHRASE?: string;
  WORK_LIBRARY_SESSION_SECRET?: string;
  /** JSON object mapping client slug -> passphrase, e.g. {"personal":"...","nc-demos":"..."}. */
  WORK_LIBRARY_CLIENT_PHRASES?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

const SESSION_COOKIE = "work-library-session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;
const AUTHENTICATED_HEADER = "x-work-library-authenticated";
const SCOPES_HEADER = "x-work-library-scopes";
const ALL_SCOPES = "*";
const SCOPE_SEPARATOR = "~";
const caseClients = accessMap as Record<string, string>;
const encoder = new TextEncoder();

function secrets(env: Env) {
  const passphrase = env.WORK_LIBRARY_PASSPHRASE?.trim() ?? "";
  const sessionSecret = env.WORK_LIBRARY_SESSION_SECRET?.trim() ?? "";
  return passphrase && sessionSecret.length >= 32 ? { passphrase, sessionSecret } : null;
}

function clientPhrases(env: Env): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(env.WORK_LIBRARY_CLIENT_PHRASES ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const entries = Object.entries(parsed as Record<string, unknown>)
      .filter(([client, phrase]) => /^[a-z0-9-]+$/.test(client) && typeof phrase === "string" && phrase.trim().length > 0)
      .map(([client, phrase]) => [client, (phrase as string).trim()] as const);
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function bytesToHex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  return Uint8Array.from(hex.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}

async function sign(secret: string, value: string) {
  return bytesToHex(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(value)));
}

async function verify(secret: string, value: string, signature: string) {
  const bytes = hexToBytes(signature);
  if (!bytes) return false;
  return crypto.subtle.verify("HMAC", await hmacKey(secret), bytes, encoder.encode(value));
}

async function passphraseMatches(supplied: string, expected: string, sessionSecret: string) {
  const expectedSignature = await sign(sessionSecret, expected);
  return verify(sessionSecret, supplied, expectedSignature);
}

function cookieValue(request: Request, name: string) {
  const match = (request.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match?.[1] ?? null;
}

function validScopeToken(token: string) {
  return token === ALL_SCOPES || token.split(SCOPE_SEPARATOR).every((scope) => /^[a-z0-9-]+$/.test(scope));
}

/** Returns the session's scope token ("*" or "a~b"), or null without a valid session. */
async function sessionScopes(request: Request, sessionSecret: string) {
  const value = cookieValue(request, SESSION_COOKIE);
  if (!value) return null;
  const [expiry, scopes, signature, ...rest] = value.split(".");
  if (!expiry || !scopes || !signature || rest.length > 0) return null;
  const expiresAt = Number(expiry);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
  if (!validScopeToken(scopes)) return null;
  const valid = await verify(sessionSecret, `${SESSION_COOKIE}.${expiresAt}.${scopes}`, signature);
  return valid ? scopes : null;
}

function scopeGrants(scopeToken: string, client: string) {
  return scopeToken === ALL_SCOPES || scopeToken.split(SCOPE_SEPARATOR).includes(client);
}

function mergeScopes(existing: string | null, granted: string) {
  if (granted === ALL_SCOPES || existing === ALL_SCOPES) return ALL_SCOPES;
  const merged = new Set(existing ? existing.split(SCOPE_SEPARATOR) : []);
  merged.add(granted);
  return [...merged].sort().join(SCOPE_SEPARATOR);
}

/**
 * Case id for client-gated paths: /library/case/<caseId>[/...] pages and
 * /assets/cases/<caseId>/... assets.
 *
 * The `case/` segment is load-bearing. Matching `^/library/([^/]+)` instead
 * would return the shelf slug, `caseClients[...]` would be undefined, and every
 * case page would render 200 for every session — access control off, nothing
 * visibly broken.
 */
function gatedCaseId(pathname: string) {
  const page = pathname.match(/^\/library\/case\/([^/]+)/);
  if (page) return page[1];
  const asset = pathname.match(/^\/assets\/cases\/([^/]+)\//);
  return asset ? asset[1] : null;
}

function safeNext(value: FormDataEntryValue | string | null) {
  const candidate = String(value ?? "");
  try {
    const url = new URL(candidate, "https://work-library.local");
    const permitted = url.pathname === "/library" || url.pathname.startsWith("/library/");
    if (url.origin === "https://work-library.local" && permitted) return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    // Fall through to the safe library default.
  }
  return "/library";
}

function redirect(location: string, status = 303, headers?: HeadersInit) {
  return new Response(null, { status, headers: { location, "cache-control": "no-store", ...headers } });
}

function sessionCookie(expiresAt: number, scopes: string, signature: string, secure: boolean) {
  return `${SESSION_COOKIE}=${expiresAt}.${scopes}.${signature}; Max-Age=${SESSION_TTL_SECONDS}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function expiredSessionCookie(secure: boolean) {
  return `${SESSION_COOKIE}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function isPublicPath(pathname: string) {
  return pathname === "/" ||
    pathname === "/work-library-social.png" ||
    pathname.startsWith("/_next/") ||
    (pathname.startsWith("/assets/") && !pathname.startsWith("/assets/cases/"));
}

function isStaticAssetPath(pathname: string) {
  return pathname === "/work-library-social.png" || pathname.startsWith("/assets/");
}

function withAuthenticationState(request: Request, scopes: string | null) {
  const headers = new Headers(request.headers);
  headers.delete(AUTHENTICATED_HEADER);
  headers.delete(SCOPES_HEADER);
  if (scopes) {
    headers.set(AUTHENTICATED_HEADER, "1");
    headers.set(SCOPES_HEADER, scopes);
  }
  return new Request(request, { headers });
}

function privateResponse(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const configuredSecrets = secrets(env);
    const secure = url.protocol === "https:";

    if (url.pathname === "/api/lock") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      return redirect("/", 303, { "set-cookie": expiredSessionCookie(secure) });
    }

    if (!configuredSecrets) {
      return new Response("Work Library access is unavailable.", { status: 503, headers: { "cache-control": "no-store" } });
    }

    if (url.pathname === "/api/unlock") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const form = await request.formData();
      const next = safeNext(form.get("next"));
      // Trim to match the configured side: env values are trimmed at read, and a
      // mobile keyboard's trailing autocomplete space rejects a correct phrase.
      const supplied = String(form.get("passphrase") ?? "").trim();

      let granted: string | null = null;
      if (await passphraseMatches(supplied, configuredSecrets.passphrase, configuredSecrets.sessionSecret)) {
        granted = ALL_SCOPES;
      } else {
        for (const [client, phrase] of Object.entries(clientPhrases(env))) {
          if (await passphraseMatches(supplied, phrase, configuredSecrets.sessionSecret)) {
            granted = client;
            break;
          }
        }
      }
      if (!granted) return redirect(`/?error=passphrase&next=${encodeURIComponent(next)}`);

      // Additive: a second phrase widens the existing session instead of replacing it.
      const existing = await sessionScopes(request, configuredSecrets.sessionSecret);
      const scopes = mergeScopes(existing, granted);
      const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
      const signature = await sign(configuredSecrets.sessionSecret, `${SESSION_COOKIE}.${expiresAt}.${scopes}`);
      return redirect(next, 303, { "set-cookie": sessionCookie(expiresAt, scopes, signature, secure) });
    }

    const scopes = await sessionScopes(request, configuredSecrets.sessionSecret);
    if (!scopes && !isPublicPath(url.pathname)) {
      const next = safeNext(`${url.pathname}${url.search}`);
      return redirect(`/?next=${encodeURIComponent(next)}`);
    }

    if (scopes) {
      const caseId = gatedCaseId(url.pathname);
      const client = caseId ? caseClients[caseId] : undefined;
      if (client && !scopeGrants(scopes, client)) {
        if (url.pathname.startsWith("/assets/")) {
          return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
        }
        return redirect("/library");
      }
    }

    const authenticatedRequest = withAuthenticationState(request, scopes);

    if (isStaticAssetPath(url.pathname)) {
      const response = await env.ASSETS.fetch(authenticatedRequest);
      return scopes && !isPublicPath(url.pathname) ? privateResponse(response) : response;
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      const response = await handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
      return privateResponse(response);
    }

    const response = await handler.fetch(authenticatedRequest, env, ctx);
    return scopes && !isPublicPath(url.pathname) ? privateResponse(response) : response;
  },
};

export default worker;
