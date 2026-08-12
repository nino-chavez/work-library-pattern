import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarkdownDocument } from "@/app/components/markdown-document";
import { StatusBadge } from "@/app/components/status-badge";
import { getCaseById, getDocument, getPresentation, shortRevision } from "@/app/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ caseId: string; slug: string[] }> }): Promise<Metadata> {
  const { caseId, slug } = await params;
  const item = getCaseById(caseId);
  const route = `/${slug.join("/")}`;
  return { title: item ? getPresentation(route, item)?.label ?? getDocument(route, item)?.label ?? "Document" : "Document" };
}

export default async function GenericDocumentRoute({ params }: { params: Promise<{ caseId: string; slug: string[] }> }) {
  const { caseId, slug } = await params;
  const item = getCaseById(caseId);
  if (!item) notFound();
  const route = `/${slug.join("/")}`;
  const presentation = getPresentation(route, item);
  if (presentation) {
    return (
      <main className="presentation-page">
        <header className="document-header"><div><p className="eyebrow">HTML work product</p><h1>{presentation.label}</h1><p>Embedded from one exact source projection. Work Library preserves the source lifecycle.</p></div><div className="document-state"><StatusBadge state={presentation.state} /><span>Source lifecycle: {presentation.sourceStatus}</span>{presentation.register === "practitioner" ? <span>Technical reference</span> : null}</div></header>
        <div className="presentation-notice"><strong>Protected preview.</strong><span>This work product is not a substitute for source approval or a recorded decision.</span><a href={presentation.asset} target="_blank" rel="noreferrer">Open full screen ↗</a></div>
        <div className="presentation-frame"><iframe src={presentation.asset} title={presentation.label} allow="fullscreen" /></div>
      </main>
    );
  }
  const document = getDocument(route, item);
  if (!document) notFound();

  return (
    <main className="document-page">
      <header className="document-header"><div><p className="eyebrow">{document.group}</p><h1>{document.label}</h1><p>Rendered from the exact source file named below. Work Library preserves its source lifecycle.</p></div><div className="document-state"><StatusBadge state={document.state} /><span>Source lifecycle: {document.sourceStatus}</span>{document.register === "practitioner" ? <span>Technical reference</span> : null}</div></header>
      {document.state !== "ready" ? <div className={`lifecycle-notice notice-${document.state}`}><strong>Lifecycle</strong><span>This record is available for protected review only. Its source has not authorized a wider release.</span></div> : null}
      <MarkdownDocument content={document.content} libraryCase={item} documentSource={document.source} />
      <footer className="document-provenance"><div><span>Canonical source</span><code>{document.source}</code></div><div><span>Source version</span><code>{shortRevision(item)}</code></div><div><span>Source lifecycle</span><strong>{document.sourceStatus}</strong></div></footer>
    </main>
  );
}
