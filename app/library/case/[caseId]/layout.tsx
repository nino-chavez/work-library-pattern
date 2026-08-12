import Link from "next/link";
import {
  CaseNavigation,
  type CaseNavigationItem,
} from "@/app/components/case-navigation";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  caseMonogram,
  caseRoute,
  getCaseById,
  getDocument,
  getPresentations,
  scopeGrantsClient,
  shortRevision,
} from "@/app/lib/content";
import { getShelfForCase } from "@/app/lib/shelves";

export default async function GenericCaseLayout({ children, params }: { children: React.ReactNode; params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const item = getCaseById(caseId);
  if (!item) notFound();
  if (!scopeGrantsClient((await headers()).get("x-work-library-scopes"), item.client)) redirect("/library");
  const shelf = getShelfForCase(item.caseId);
  const presentations = getPresentations(item);
  const overview = getDocument("/", item);
  const defaultState = overview?.state ?? presentations[0]?.state ?? (item.publicationState === "draft" ? "draft" : "ready");
  const navigationItems: CaseNavigationItem[] = [
    ...(overview ? [{
      id: "case-overview",
      href: item.caseBase,
      label: "Case overview",
      group: "Start here" as const,
      state: overview.state,
      section: overview.section ?? null,
    }] : []),
    ...presentations.map((presentation) => ({
      id: `presentation-${presentation.id}`,
      href: caseRoute(presentation.route, item),
      label: presentation.navLabel ?? presentation.label,
      group: "Start here" as const,
      state: presentation.state,
      section: presentation.section ?? null,
    })),
    ...item.documents
      .filter((document) => document.route !== "/")
      .map((document) => ({
        id: document.id,
        href: caseRoute(document.route, item),
        label: document.navLabel ?? document.label,
        group: document.group,
        state: document.state,
        section: document.section ?? null,
      })),
  ];
  const sections = (item.navigation?.sections ?? []).map((section) => ({
    id: section.id,
    label: section.label,
    href: caseRoute(section.entry, item),
  }));

  return (
    <div className="dossier-shell">
      <aside className="dossier-rail">
        <Link href={shelf ? `/library/${shelf.slug}` : "/library"} className="back-link">← {shelf?.label ?? "All work"}</Link>
        <div className="dossier-title"><span className="case-monogram">{caseMonogram(item)}</span><div><strong>{item.catalog.title}</strong><small>{sections.length > 0 ? `${sections.length} work areas` : item.catalog.subtitle}</small></div></div>
        <CaseNavigation
          defaultState={defaultState}
          items={navigationItems}
          sections={sections}
        />
        <div className="rail-provenance"><span>Source version</span><code>{shortRevision(item)}</code><small>Built from source · lifecycle preserved</small><Link href={`${item.caseBase}/provenance`}>Inspect build receipt →</Link></div>
      </aside>
      <div className="dossier-main">{children}</div>
    </div>
  );
}
