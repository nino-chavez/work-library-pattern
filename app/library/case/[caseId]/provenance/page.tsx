import { notFound } from "next/navigation";
import { getCaseById, getReceiptByCaseId, shortRevision } from "@/app/lib/content";

export default async function GenericProvenancePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const item = getCaseById(caseId);
  const receipt = getReceiptByCaseId(caseId);
  if (!item || !receipt) notFound();

  return (
    <main className="document-page receipt-page">
      <header className="document-header"><div><p className="eyebrow">Source and build</p><h1>Build receipt</h1><p>This proves which files entered the protected preview. It does not approve the source recommendation.</p></div><div className="document-state"><span className="status-badge status-ready">Import passed</span><span>Source authority unchanged</span></div></header>
      <section className="receipt-boundary">
        <div><p className="eyebrow">What this proves</p><h2>One exact Git revision produced this case.</h2><ul><li>{item.receipt.artifactCount} declared files passed the allowlist.</li><li>The source commit resolved and matched the pin.</li><li>Every projected output kept its source lifecycle.</li></ul></div>
        <div><p className="eyebrow">What this does not prove</p><h2>The draft has not become a decision.</h2><ul><li>No sponsor disposition is recorded.</li><li>No implementation is authorized.</li><li>No wider audience is approved.</li></ul></div>
      </section>
      <section className="receipt-facts" aria-label="Build facts">
        <div><span>Source commit</span><code>{receipt.source_commit}</code></div><div><span>Receipt ID</span><code>{receipt.receipt_id}</code></div>
        <div><span>Source transport</span><strong>{receipt.source_transport}</strong></div><div><span>Source adapter</span><strong>{receipt.source_adapter}</strong></div>
        <div><span>Publication state</span><strong>{receipt.publication_state}</strong></div><div><span>Authority check</span><strong>{receipt.source_account_state}</strong></div>
        <div><span>Manifest hash</span><code>{receipt.source_manifest_sha256}</code></div>
      </section>
      <section className="receipt-projections"><div className="section-intro"><p className="eyebrow">Exact projection</p><h2>Files admitted to the build</h2><p>Only source-declared files appear in this case.</p></div><div className="receipt-table" role="table" aria-label="Projected files">{receipt.projections.map((projection) => <div className="receipt-row" role="row" key={projection.projection}><div role="cell"><strong>{projection.projection}</strong><code>{projection.artifact}</code></div><div role="cell"><span>{projection.render_as}</span><small>{projection.source_status} · {projection.clearance}</small></div></div>)}</div></section>
      <footer className="document-provenance"><div><span>Bound source revision</span><code>{shortRevision(item)}</code></div><div><span>Generated</span><code>{receipt.generated_at}</code></div><div><span>Verdict</span><strong>{receipt.verdict}</strong></div></footer>
    </main>
  );
}
