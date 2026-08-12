import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CaseCard } from "@/app/components/case-card";
import { visibleCases } from "@/app/lib/content";
import { getCasesForShelf, getShelf, shelves } from "@/app/lib/shelves";

export function generateStaticParams() {
  return shelves.map((shelf) => ({ shelf: shelf.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ shelf: string }> }): Promise<Metadata> {
  const { shelf: slug } = await params;
  const shelf = getShelf(slug);
  return { title: shelf?.label ?? "Library" };
}

export default async function ShelfPage({ params }: { params: Promise<{ shelf: string }> }) {
  const { shelf: slug } = await params;
  const shelf = getShelf(slug);
  if (!shelf) notFound();
  const cases = visibleCases((await headers()).get("x-work-library-scopes"), getCasesForShelf(shelf));

  return (
    <main className="collection-page shelf-page">
      <Link href="/library" className="back-link">← All work</Link>
      <header className="collection-heading shelf-heading">
        <div><p className="eyebrow">{cases.length} {cases.length === 1 ? "case" : "cases"} · {shelf.shortLabel}</p><h1>{shelf.label}</h1></div>
        <div className="shelf-intro"><strong>{shelf.question}</strong><p>{shelf.useWhen}</p></div>
      </header>

      <aside className="shelf-boundary"><strong>Keep this boundary</strong><span>{shelf.boundary}</span></aside>

      <section aria-labelledby={`${shelf.slug}-work`}>
        <div className="section-heading"><div><p className="eyebrow">Source-backed work</p><h2 id={`${shelf.slug}-work`}>Choose the case, then inspect its authority.</h2></div></div>
        <div className="case-list">{cases.map((item) => <CaseCard item={item} key={item.caseId} />)}</div>
      </section>

      <footer className="collection-footer">
        <Link href="/library">Return to all work</Link>
        <span>Each case appears on one primary shelf. Shelving is portal presentation; it never changes what a source said or authorized.</span>
      </footer>
    </main>
  );
}

