import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { caseMonogram, caseRoute, getCaseById, scopeGrantsClient, shortRevision } from "@/app/lib/content";
import { getShelfForCase } from "@/app/lib/shelves";

const groups = ["Decide", "Proof", "Implications", "Reference", "History"] as const;

export default async function GenericCaseLayout({ children, params }: { children: React.ReactNode; params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const item = getCaseById(caseId);
  if (!item) notFound();
  if (!scopeGrantsClient((await headers()).get("x-work-library-scopes"), item.client)) redirect("/library");
  const shelf = getShelfForCase(item.caseId);

  return (
    <div className="dossier-shell">
      <aside className="dossier-rail">
        <Link href={shelf ? `/library/${shelf.slug}` : "/library"} className="back-link">← {shelf?.label ?? "All work"}</Link>
        <div className="dossier-title"><span className="case-monogram">{caseMonogram(item)}</span><div><strong>{item.catalog.title}</strong><small>{item.catalog.subtitle}</small></div></div>
        <nav aria-label="Case contents">
          {groups.map((group) => {
            const documents = item.documents.filter((document) => document.group === group && document.route !== "/");
            if (group !== "Decide" && documents.length === 0) return null;
            return (
              <div className="rail-group" key={group}>
                <p>{group}</p>
                {group === "Decide" ? <Link href={item.caseBase}>Case overview</Link> : null}
                {group === "Decide" && item.presentation ? <Link href={`${item.caseBase}${item.presentation.route}`}>{item.presentation.label} <span className="nav-state">{item.presentation.state}</span></Link> : null}
                {documents.map((document) => (
                  <Link href={caseRoute(document.route, item)} key={document.id}>{document.label}{document.state !== "ready" ? <span className="nav-state">{document.state}</span> : null}</Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="rail-provenance"><span>Source version</span><code>{shortRevision(item)}</code><small>Built from source · lifecycle preserved</small><Link href={`${item.caseBase}/provenance`}>Inspect build receipt →</Link></div>
      </aside>
      <div className="dossier-main">{children}</div>
    </div>
  );
}
