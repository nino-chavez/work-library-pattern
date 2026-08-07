import Link from "next/link";
import { StatusBadge } from "@/app/components/status-badge";
import { getDocument, shortRevision, type LibraryCase } from "@/app/lib/content";

export function CaseCard({ item }: { item: LibraryCase }) {
  const canonical = getDocument("/", item);
  const sourceStatus = canonical?.sourceStatus ?? item.presentation?.sourceStatus ?? "unknown";
  const state = item.publicationState === "draft" ? "draft" : "ready";

  return (
    <Link href={item.caseBase} className="case-card">
      <div className="case-card-visual" aria-hidden="true">
        <span>{item.publicationState}</span>
        <strong>{item.catalog.title}</strong>
        <i>{item.catalog.subtitle}</i>
      </div>
      <div className="case-card-copy">
        <p className="card-kicker">{item.catalog.family_label ?? item.catalog.subtitle} · Protected review</p>
        <h3>{item.catalog.question}</h3>
        <p>{item.catalog.summary}</p>
        <dl className="case-meta">
          <div><dt>Source lifecycle</dt><dd>{sourceStatus}</dd></div>
          <div><dt>Publication</dt><dd><StatusBadge state={state} /></dd></div>
          <div><dt>Source version</dt><dd><code>{shortRevision(item)}</code></dd></div>
        </dl>
        <span className="text-link">Open the source-backed case <span aria-hidden="true">→</span></span>
      </div>
    </Link>
  );
}

