import { notFound } from "next/navigation";
import { StatusBadge } from "@/app/components/status-badge";
import { getCaseById } from "@/app/lib/content";

export default async function GenericPresentationPage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const item = getCaseById(caseId);
  const presentation = item?.presentation;
  if (!item || !presentation) notFound();

  return (
    <main className="presentation-page">
      <header className="document-header"><div><p className="eyebrow">HTML work product</p><h1>{presentation.label}</h1><p>Embedded from one exact source projection. Work Library preserves the source lifecycle.</p></div><div className="document-state"><StatusBadge state={presentation.state} /><span>Source lifecycle: {presentation.sourceStatus}</span></div></header>
      <div className="presentation-notice"><strong>Protected preview.</strong><span>This work product is not a substitute for source approval or a recorded decision.</span><a href={presentation.asset} target="_blank" rel="noreferrer">Open full screen ↗</a></div>
      <div className="presentation-frame"><iframe src={presentation.asset} title={presentation.label} allow="fullscreen" /></div>
    </main>
  );
}
