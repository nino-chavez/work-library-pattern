import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarkdownDocument } from "@/app/components/markdown-document";
import { StatusBadge } from "@/app/components/status-badge";
import { caseRoute, getCaseById, getDocument, getPresentations, shortRevision } from "@/app/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ caseId: string }> }): Promise<Metadata> {
  const { caseId } = await params;
  return { title: getCaseById(caseId)?.catalog.title ?? "Case" };
}

export default async function GenericCasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const item = getCaseById(caseId);
  if (!item) notFound();
  const decision = getDocument("/", item);
  const sourceStatus = decision?.sourceStatus ?? item.presentation?.sourceStatus;
  const state = decision?.state ?? item.presentation?.state;
  const sections = item.navigation?.sections ?? [];
  const presentations = getPresentations(item);
  if (!sourceStatus || !state) notFound();

  return (
    <main className="document-page generic-decision-page">
      <header className="document-header">
        <div><p className="eyebrow">Source-backed work product</p><h1>{item.catalog.question}</h1><p>{item.catalog.summary}</p></div>
        <div className="document-state"><StatusBadge state={state} /><span>Source lifecycle: {sourceStatus}</span></div>
      </header>
      <div className={`lifecycle-notice notice-${state}`}><strong>Authority boundary</strong><span>This protected preview preserves the source&apos;s {sourceStatus} state. It does not authorize sending, implementation, or wider distribution.</span></div>
      {sections.length > 0 ? (
        <section className="work-area-index" aria-labelledby="work-area-heading">
          <header>
            <p className="eyebrow">Choose by job</p>
            <h2 id="work-area-heading">Open the part of the work you need.</h2>
            <p>Each work area keeps the same source version and review boundary. Returning readers can skip the full case and resume in the relevant area.</p>
          </header>
          <div className="work-area-grid">
            {sections.map((section) => {
              const pageCount =
                item.documents.filter((document) => document.section === section.id).length
                + presentations.filter((presentation) => presentation.section === section.id).length;
              return (
                <Link className="work-area-card" href={caseRoute(section.entry, item)} key={section.id}>
                  <span>{section.label}</span>
                  <p>{section.summary}</p>
                  <small>{pageCount} {pageCount === 1 ? "page" : "pages"}</small>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
      {decision ? <MarkdownDocument content={decision.content} libraryCase={item} documentSource={decision.source} /> : null}
      {!decision && item.presentation ? <div className="presentation-notice"><strong>{item.presentation.label}</strong><span>The source publishes this case as a self-contained HTML work product.</span><Link href={`${item.caseBase}${item.presentation.route}`}>Open the work product →</Link></div> : null}
      <footer className="document-provenance"><div><span>Canonical source</span><code>{decision?.source ?? item.presentation?.source}</code></div><div><span>Source version</span><code>{shortRevision(item)}</code></div><div><span>Source lifecycle</span><strong>{sourceStatus}</strong></div></footer>
    </main>
  );
}
