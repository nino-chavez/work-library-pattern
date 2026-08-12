import library from "@/app/generated/library.json";
import receipts from "@/app/generated/receipts.json";

export type DocumentState = "ready" | "conditional" | "draft" | "superseded";

export type DocumentGroup =
  | "Start here"
  | "Needs a decision"
  | "Current state"
  | "Evidence"
  | "Plan the work"
  | "Run the work"
  | "Reference"
  | "History";

export type DocumentRegister = "lay" | "practitioner";

export type LibrarySection = {
  id: string;
  label: string;
  summary: string;
  entry: string;
};

export type LibraryDocument = {
  id: string;
  route: string;
  kind: string;
  group: DocumentGroup;
  state: DocumentState;
  sourceStatus: "draft" | "ready" | "issued";
  humanValidation: string;
  label: string;
  navLabel: string;
  source: string;
  output: string;
  renderAs: string;
  register: DocumentRegister;
  section: string | null;
  content: string;
};

export type LibraryPresentation = {
  id: string;
  label: string;
  navLabel: string;
  route: string;
  asset: string;
  source: string;
  sourceStatus: "draft" | "ready" | "issued";
  state: DocumentState;
  humanValidation: string;
  register: DocumentRegister;
  section: string | null;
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
  navigation: {
    sections: LibrarySection[];
  } | null;
  receipt: {
    id: string;
    verdict: string;
    projectionCount: number;
    artifactCount: number;
  };
  presentation: LibraryPresentation | null;
  presentations?: LibraryPresentation[];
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

export function caseRoute(route: string, item: LibraryCase) {
  return route === "/" ? item.caseBase : `${item.caseBase}${route}`;
}

export function getDocument(route: string, item: LibraryCase) {
  return item.documents.find((document) => document.route === route);
}

export function getPresentations(item: LibraryCase) {
  return item.presentations ?? (item.presentation ? [item.presentation] : []);
}

export function getPresentation(route: string, item: LibraryCase) {
  return getPresentations(item).find((presentation) => presentation.route === route);
}

export function documentRouteForSource(sourceHref: string, item: LibraryCase) {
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

export function documentAssetForSource(sourceHref: string, documentSource: string, item: LibraryCase) {
  const source = resolveSourceRelativePath(sourceHref, documentSource);
  return source ? item.assets?.find((asset) => asset.source === source)?.asset : undefined;
}

export function shortRevision(item: LibraryCase) {
  return item.sourceRevision.slice(0, 12);
}

export function caseMonogram(item: LibraryCase) {
  return item.catalog.title.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
}
