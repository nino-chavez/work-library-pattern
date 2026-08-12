import { getCaseById, libraryCases, type LibraryCase } from "@/app/lib/content";

export type ShelfSlug = "decisions" | "methods" | "proofs";

export type ShelfDefinition = {
  slug: ShelfSlug;
  label: string;
  shortLabel: string;
  question: string;
  useWhen: string;
  boundary: string;
  caseIds: readonly string[];
};

export const shelves: readonly ShelfDefinition[] = [
  {
    slug: "decisions",
    label: "Decisions",
    shortLabel: "Decide",
    question: "What should we do or authorize next?",
    useWhen: "You need a direction, a bounded next step, or a clear reason not to make a broader commitment yet.",
    boundary: "A recommendation is not proof. Each case keeps its evidence limits and unresolved authorization visible.",
    caseIds: [
      "iphone-dictation",
    ],
  },
  {
    slug: "methods",
    label: "Methods",
    shortLabel: "Reuse",
    question: "How can this kind of work be produced or checked again?",
    useWhen: "You need a reusable way to frame, create, review, or govern similar work.",
    boundary: "A method can make work more traceable. It cannot make weak evidence true or authorize a decision.",
    caseIds: [
      "forge-signal",
      "forge-site",
      "specchain",
      "provenance-labels",
      "four-questions",
    ],
  },
  {
    slug: "proofs",
    label: "Proofs",
    shortLabel: "Verify",
    question: "What did a bounded test, prototype, or prior establish?",
    useWhen: "You need to inspect a narrow result and understand how far its conclusion may travel.",
    boundary: "One positive result supports the next test. It does not authorize a program, platform, or universal standard.",
    caseIds: [
      "portfolio-review",
    ],
  },
] as const;

const allAssignments = shelves.flatMap((shelf) => shelf.caseIds);
const knownCaseIds = new Set(libraryCases.map((item) => item.caseId));
const duplicateAssignments = allAssignments.filter((caseId, index) => allAssignments.indexOf(caseId) !== index);
const missingAssignments = libraryCases.filter((item) => !allAssignments.includes(item.caseId)).map((item) => item.caseId);
const unknownAssignments = allAssignments.filter((caseId) => !knownCaseIds.has(caseId));

if (duplicateAssignments.length || missingAssignments.length || unknownAssignments.length) {
  throw new Error(
    `Invalid shelf assignment. Duplicate: ${duplicateAssignments.join(", ") || "none"}; missing: ${missingAssignments.join(", ") || "none"}; unknown: ${unknownAssignments.join(", ") || "none"}.`,
  );
}

export function getShelf(slug: string) {
  return shelves.find((shelf) => shelf.slug === slug);
}

export function getCasesForShelf(shelf: ShelfDefinition): LibraryCase[] {
  return shelf.caseIds.map((caseId) => getCaseById(caseId)).filter((item): item is LibraryCase => Boolean(item));
}

export function getShelfForCase(caseId: string) {
  return shelves.find((shelf) => shelf.caseIds.includes(caseId));
}

