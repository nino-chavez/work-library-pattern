import Link from "next/link";
import { StatusBadge } from "@/app/components/status-badge";
import { shortRevision, type LibraryCase } from "@/app/lib/content";
import { type ShelfDefinition } from "@/app/lib/shelves";

/**
 * The landing a scoped reader sees.
 *
 * The three shelves are a browsing structure for someone surveying the whole
 * library. A reader who arrived with a phrase for one piece of work is not
 * browsing — they were sent here for a specific thing, and the shelf grid
 * answers a question they did not ask while showing them empty shelves for
 * work they cannot open. This lists exactly what their phrase opens, in the
 * order it should be read, and says so.
 */
export function SharedWork({
  groups,
}: {
  groups: Array<{ shelf: ShelfDefinition; cases: LibraryCase[] }>;
}) {
  // Flatten to reading order once so the position number is derived, not accumulated.
  const ordered = groups.flatMap(({ shelf, cases }) =>
    cases.map((item) => ({ shelf, item })),
  );
  const total = ordered.length;

  return (
    <main className="shared-work">
      <header className="shared-work-hero">
        <p className="eyebrow">Private knowledge work</p>
        <h1>
          {total === 1
            ? "One document, and what it will and will not tell you."
            : `${total} documents, in the order to read them.`}
        </h1>
        <p>
          Every case keeps its source, its evidence limits, and its
          authorization state attached. Nothing here has been rewritten for
          presentation, and a recommendation is never upgraded into an approval.
        </p>
      </header>

      <ol className="shared-work-list">
        {ordered.map(({ shelf, item }, index) => {
          const position = index + 1;
          return (
            <li key={item.caseId}>
              <Link
                href={item.caseBase}
                className={`shared-work-item shelf-${shelf.slug}`}
              >
                <div className="shared-work-index">
                  <span>{String(position).padStart(2, "0")}</span>
                  {position === 1 ? <em>Start here</em> : null}
                </div>
                <div className="shared-work-body">
                  <p className="card-kicker">
                    {shelf.shortLabel} · {shelf.question}
                  </p>
                  <h2>{item.catalog.title}</h2>
                  <p className="shared-work-question">
                    {item.catalog.question}
                  </p>
                  <p className="shared-work-summary">{item.catalog.summary}</p>
                  <dl className="case-meta">
                    <div>
                      <dt>Publication</dt>
                      <dd>
                        <StatusBadge
                          state={
                            item.publicationState === "draft"
                              ? "draft"
                              : "ready"
                          }
                        />
                      </dd>
                    </div>
                    <div>
                      <dt>Source version</dt>
                      <dd>
                        <code>{shortRevision(item)}</code>
                      </dd>
                    </div>
                  </dl>
                  <span className="text-link">
                    Open the case <span aria-hidden="true">→</span>
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>

      <footer className="shared-work-footer">
        <p>
          <strong>This is everything your passphrase opens.</strong> The library
          holds other work for other readers; none of it is hidden from you by
          accident. If you were told to expect something that is not listed
          here, ask for the phrase that covers it — entering a second phrase
          adds to this session rather than replacing it.
        </p>
      </footer>
    </main>
  );
}
