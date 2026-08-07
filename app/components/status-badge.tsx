import type { DocumentState } from "@/app/lib/content";

const labels: Record<DocumentState | "prototype", string> = {
  ready: "Ready for review",
  conditional: "Conditional planning",
  draft: "Draft",
  superseded: "Superseded",
  prototype: "Prototype",
};

export function StatusBadge({ state }: { state: DocumentState | "prototype" }) {
  return <span className={`status-badge status-${state}`}>{labels[state]}</span>;
}
