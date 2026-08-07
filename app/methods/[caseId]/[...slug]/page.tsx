import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarkdownDocument } from "@/app/components/markdown-document";
import { StatusBadge } from "@/app/components/status-badge";
import { getCaseById, getDocument, shortRevision } from "@/app/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ caseId: string; slug: string[] }> }): Promise<Metadata> {
  const { caseId, slug } = await params;
  const item = getCaseById(caseId);
  return { title: item ? getDocument(`/${slug.join("/")}`, item)?.label ?? "Document" : "Document" };
}

export default async function GenericDocumentRoute({ params }: { params: Promise<{ caseId: string; slug: string[] }> }) {
  const { caseId, slug } = await params;
  const item = getCaseById(caseId);
  if (!item) notFound();
  const document = getDocument(`/${slug.join("/")}`, item);
  if (!document) notFound();

  return (
    <main className="document-page">
      <header className="document-header"><div><p className="eyebrow">{document.group}</p><h1>{document.label}</h1><p>Rendered from the exact source file named below. Work Library preserves its source lifecycle.</p></div><div className="document-state"><StatusBadge state={document.state} /><span>Source lifecycle: {document.sourceStatus}</span></div></header>
      {document.state !== "ready" ? <div className={`lifecycle-notice notice-${document.state}`}><strong>Lifecycle</strong><span>This record is available for protected review only. Its source has not authorized a wider release.</span></div> : null}
      <MarkdownDocument content={document.content} libraryCase={item} documentSource={document.source} />
      <footer className="document-provenance"><div><span>Canonical source</span><code>{document.source}</code></div><div><span>Source version</span><code>{shortRevision(item)}</code></div><div><span>Source lifecycle</span><strong>{document.sourceStatus}</strong></div></footer>
    </main>
  );
}
