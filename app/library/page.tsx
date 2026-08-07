import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { SharedWork } from "@/app/components/shared-work";
import { visibleCases } from "@/app/lib/content";
import { getCasesForShelf, shelves } from "@/app/lib/shelves";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryHome() {
  const scopes = (await headers()).get("x-work-library-scopes");

  // A reader holding one client phrase was sent here for specific work. Give
  // them that work in reading order instead of a browsing taxonomy whose
  // shelves are mostly empty for them. The owner phrase ("*") still gets the
  // shelf grid, which is what a survey of 20+ cases needs.
  if (scopes && scopes !== "*") {
    const groups = shelves
      .map((shelf) => ({ shelf, cases: visibleCases(scopes, getCasesForShelf(shelf)) }))
      .filter((group) => group.cases.length > 0);
    if (groups.length > 0) return <SharedWork groups={groups} />;
  }

  return (
    <main className="library-page">
      <header className="library-hero">
        <p className="eyebrow">Private knowledge work</p>
        <h1>Start with what you need to know.</h1>
        <p>A recommendation, a reusable method, and a bounded proof do different jobs. Choose the job first; the source and limits stay attached to every case.</p>
      </header>

      <section className="shelf-grid" aria-label="Library shelves">
        {shelves.map((shelf, index) => {
          const cases = visibleCases(scopes, getCasesForShelf(shelf));
          return (
            <Link className={`shelf-card shelf-${shelf.slug}`} href={`/library/${shelf.slug}`} key={shelf.slug}>
              <div className="shelf-card-top"><span>0{index + 1}</span><small>{cases.length} {cases.length === 1 ? "case" : "cases"}</small></div>
              <p className="card-kicker">{shelf.shortLabel}</p>
              <h2>{shelf.label}</h2>
              <p className="shelf-question">{shelf.question}</p>
              <div className="shelf-use"><strong>Use this when</strong><p>{shelf.useWhen}</p></div>
              <div className="shelf-examples"><span>Includes</span><p>{cases.slice(0, 3).map((item) => item.catalog.title).join(" · ")}</p></div>
              <span className="text-link">Open {shelf.label.toLowerCase()} <span aria-hidden="true">→</span></span>
            </Link>
          );
        })}
      </section>

      <section className="library-boundary" aria-labelledby="library-boundary-heading">
        <div><p className="eyebrow">The contract</p><h2 id="library-boundary-heading">The source stays in charge.</h2></div>
        <div>
          <p>The portal groups admitted work for readers. It does not rewrite the recommendation, promote a draft, or turn agent output into human approval.</p>
          <dl>
            <div><dt>Source repository</dt><dd>Owns content, evidence, lifecycle, and clearance.</dd></div>
            <div><dt>Work Library</dt><dd>Owns admission, presentation, access, and routes.</dd></div>
            <div><dt>Reader</dt><dd>Sees the current claim, its limit, and the next authorized action.</dd></div>
          </dl>
        </div>
      </section>

      <footer className="collection-footer">
        <Link href="/methods/experience-states">Review missing, restricted, stale, and draft states</Link>
        <span>Counts help navigation. They are not a measure of value.</span>
      </footer>
    </main>
  );
}

