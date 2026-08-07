import library from "@/app/generated/library.json";
import receipts from "@/app/generated/receipts.json";

export type DocumentState = "ready" | "conditional" | "draft" | "superseded";

export type LibraryDocument = {
  id: string;
  route: string;
  group: "Decide" | "Proof" | "Implications" | "Reference" | "History";
  state: DocumentState;
  sourceStatus: "draft" | "ready" | "issued";
  humanValidation: string;
  label: string;
  source: string;
  output: string;
  renderAs: string;
  content: string;
};

export type LibraryPresentation = {
  id: string;
  label: string;
  route: string;
  asset: string;
  source: string;
  sourceStatus: "draft" | "ready" | "issued";
  state: DocumentState;
  humanValidation: string;
};

export type LibraryAsset = {
  source: string;
  asset: string;
};

export type LibraryCase = {
  schema: string;
  sourceRevision: string;
  sourceState: string;
  sourceAccountState: string;
  publicationState: string;
  caseId: string;
  collection: string;
  client: string;
  caseBase: string;
  catalog: {
    title: string;
    subtitle: string;
    question: string;
    summary: string;
    family?: string;
    family_label?: string;
  };
  receipt: {
    id: string;
    verdict: string;
    projectionCount: number;
    artifactCount: number;
  };
  presentation: LibraryPresentation | null;
  assets: LibraryAsset[];
  documents: LibraryDocument[];
};

export type BuildReceipt = {
  receipt_id: string;
  source_commit: string;
  source_transport: string;
  source_adapter: "blueprint" | "git-manifest";
  source_manifest_sha256: string;
  source_account_sha256: string | null;
  generated_at: string;
  verdict: string;
  publication_state: string;
  source_account_state: string;
  projections: Array<{
    projection: string;
    artifact: string;
    render_as: string;
    source_status: string;
    clearance: string;
    asset_path?: string | null;
  }>;
};

export const libraryCases = (library as { cases: LibraryCase[] }).cases;
export const libraryReceipts = receipts as Record<string, BuildReceipt>;

export function getCaseById(caseId: string) {
  return libraryCases.find((item) => item.caseId === caseId);
}

/**
 * The worker resolves the session's client scopes and forwards them as a
 * header: "*" for the master phrase, or "~"-joined client slugs for
 * client-scoped phrases. Absent or malformed means no client is visible.
 */
export function scopeGrantsClient(scopesHeader: string | null, client: string) {
  if (!scopesHeader) return false;
  return scopesHeader === "*" || scopesHeader.split("~").includes(client);
}

export function visibleCases(scopesHeader: string | null, cases: LibraryCase[] = libraryCases) {
  return cases.filter((item) => scopeGrantsClient(scopesHeader, item.client));
}

export function getReceiptByCaseId(caseId: string) {
  return libraryReceipts[caseId];
}

/**
 * Default case for the helpers below. Every route passes its own case
 * explicitly; this only keeps the helper signatures usable standalone.
 */
export const libraryContent = libraryCases[0];
export const caseBase = libraryContent.caseBase;

export function caseRoute(route: string, item = libraryContent) {
  return route === "/" ? item.caseBase : `${item.caseBase}${route}`;
}

export function getDocument(route: string, item = libraryContent) {
  return item.documents.find((document) => document.route === route);
}

export function getDocumentById(id: string, item = libraryContent) {
  return item.documents.find((document) => document.id === id);
}

export function documentRouteForSource(sourceHref: string, item = libraryContent) {
  const normalized = sourceHref.replace(/^\.\.\//, "").replace(/^\.\//, "").split("#")[0];
  const match = item.documents.find(
    (document) => document.source === normalized || document.source.endsWith(`/${normalized}`),
  );
  return match ? caseRoute(match.route, item) : undefined;
}

function resolveSourceRelativePath(sourceHref: string, documentSource: string) {
  const href = sourceHref.split(/[?#]/, 1)[0];
  if (!href || href.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return undefined;

  const sourceDirectory = documentSource.includes("/")
    ? documentSource.slice(0, documentSource.lastIndexOf("/") + 1)
    : "";
  const resolved: string[] = [];
  for (const segment of `${sourceDirectory}${href}`.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!resolved.length) return undefined;
      resolved.pop();
      continue;
    }
    resolved.push(segment);
  }
  return resolved.join("/");
}

export function documentAssetForSource(sourceHref: string, documentSource: string, item = libraryContent) {
  const source = resolveSourceRelativePath(sourceHref, documentSource);
  return source ? item.assets?.find((asset) => asset.source === source)?.asset : undefined;
}

export function extractBoldField(markdown: string, label: string) {
  const match = markdown.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`, "i"));
  return match?.[1]?.trim() ?? "";
}

export function extractSection(markdown: string, heading: string) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const startMatch = markdown.match(new RegExp(`^## ${escaped}\\s*$`, "m"));
  if (startMatch?.index == null) return "";
  const remainder = markdown.slice(startMatch.index + startMatch[0].length);
  const nextHeading = remainder.search(/^## /m);
  return (nextHeading >= 0 ? remainder.slice(0, nextHeading) : remainder).trim();
}

export function shortRevision(item = libraryContent) {
  return item.sourceRevision.slice(0, 12);
}

export function caseMonogram(item: LibraryCase) {
  return item.catalog.title.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
}
