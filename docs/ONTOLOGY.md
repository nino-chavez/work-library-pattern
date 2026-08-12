# Work Library ontology

What this project does, produces, organizes, and presents — and the controlled
vocabulary every publication manifest must use. Readers: the operator and any
agent authoring a `work-library.publication.yml` or editing the portal.

The mechanical owner of the vocabulary is `scripts/lib/blueprint-adapter.mjs`
(`DOCUMENT_KINDS`, `KIND_GROUP`, `LEGACY_RENDERER_KIND`). This document is the
semantic owner: it says what each value means and when to use it. If the two
disagree, fix the adapter — a manifest author reads this file, not the code.

## What the project does

Work Library takes finished or in-flight knowledge work that lives in git
repositories and presents it, unmodified, to authorized readers. It is a
projection system, not a CMS: every rendered page is an exact file at an exact
commit, with lifecycle, clearance, and human-validation state carried alongside
rather than stripped. Grouping and shelving are reversible presentation; they
never change what a source said or what it is authorized to do.

## What it produces

- **A case** per source: catalog entry, rendered documents, optional
  presentation, provenance page.
- **An immutable build receipt** per import: which files, from which commit,
  under which clearance. Receipts are append-only.
- **A generated content bundle** (`app/generated/`) the portal renders from.
  Never edited by hand.

## What it organizes (the topology)

```
Source repo (pinned commit, client scope)          — sources.yml
  └─ publishes one Case via work-library.publication.yml
       ├─ catalog        what the case is about (title, question, summary)
       ├─ outputs        units of produced work + lifecycle/clearance/assurance
       ├─ navigation     optional work areas for a case too large to scan flat
       ├─ projections    exact file → route + title + nav label + kind + section
       └─ receipt        immutable provenance of each import

Portal (this repo)
  ├─ Shelves            reader jobs ACROSS cases: Decisions / Methods / Proofs
  │                     (app/lib/shelves.ts — hand-curated, reversible)
  ├─ Work areas         bounded subjects WITHIN a large case (source-owned)
  ├─ Case rail groups   document roles WITHIN the active work area (derived from kind)
  └─ Client scopes      access boundaries; never rendered
```

Three navigation layers exist and they must not share words. A **shelf**
answers "which reader job brought you to this case." A **rail group** answers
"which part of the case's argument is this document." The shelf vocabulary
(Decisions, Methods, Proofs) is reserved; no rail group may reuse it.
A **work area** answers "which bounded subject inside this case am I working
on." It appears only when a flat case would become a memory test.

**The classification owner for a document is `kind` on its projection.**
`outputs.type` remains a free-form work-product descriptor the adapter does not
interpret. `render_as` is a renderer choice only (markdown document, HTML
presentation, static asset); it no longer implies grouping, audience, or state.

## The three axes of a document

The pre-2026-08 schema crammed three independent properties into `render_as`,
which is why "executive-brief" put status reports under a DECIDE heading. The
axes are:

1. **kind** — what the artifact is. Declared per projection; vocabulary below.
2. **register** — who it is written for (`lay` or `practitioner`). Declared
   per projection when it differs from the lay default. The portal renders
   practitioner status as metadata instead of forcing "(technical)" into titles
   and navigation.
3. **standing** — what authority it carries. Derived from the output's
   lifecycle (`draft` / `ready` / `issued`), with two declarable overrides on
   the projection: `standing: conditional` (only applies after an authorization
   that has not happened) and `standing: superseded` (kept for the record).

## Document kinds

Sixteen kinds. The vocabulary was derived by classifying a real corpus of
roughly 140 documents, not designed in the abstract; that corpus is private and
is not part of this repository. The test sentence decides borderline cases: if
the document does two of these jobs, split it or classify by the job the reader
would open it for.

| kind | test: "this document exists to …" |
|---|---|
| `decision` | ask for, or record, a decision |
| `proposal` | price a specific commitment and ask for it |
| `questions` | put open questions to a named party |
| `brief` | orient a reader — why the case exists and what to read |
| `status` | snapshot what is true as of a date |
| `assessment` | inspect a thing against a bar and report findings |
| `analysis` | say what data or observations mean |
| `evidence` | record claim-by-claim how assertions were checked |
| `receipt` | record a mechanical capture or build, without argument |
| `plan` | sequence future work |
| `guidance` | tell a role what it owns when work proceeds |
| `procedure` | give steps to follow (checklist, runbook, playbook) |
| `specification` | bind the shape of a system to build |
| `method` | describe a reusable way of working |
| `reference` | hold source material for lookup |
| `history` | preserve lineage or superseded work |

## Rail groups (derived, one table, adapter-owned)

| rail group | reader's question | kinds |
|---|---|---|
| Start here | what is this, where do I begin | `brief` (+ case overview and presentation links) |
| Needs a decision | what am I being asked to approve | `decision` `proposal` `questions` |
| Current state | what is true today | `status` `assessment` `analysis` |
| Evidence | why should I believe it | `evidence` `receipt` |
| Plan the work | what would happen after a yes | `plan` |
| Run the work | what do I own while it is running | `guidance` `procedure` |
| Reference | what the work rests on | `specification` `method` `reference` |
| History | what came before | `history` |

Groups render only when non-empty. Group names are lay register (case rails are
lay surfaces per `reader-contract.json`); they are portal presentation and may
be renamed without touching any source manifest.

## Navigation scaling contract

Navigation complexity belongs to the source manifest because the source knows
which pages answer one subject. The portal enforces the upper bound.

- Up to 12 navigable projections may remain flat.
- From 13 through 24, review whether work areas make the case faster to resume.
  A flat case is still allowed when its labels and argument remain scannable.
- More than 24 navigable projections must declare at least two
  `navigation.sections`. Every navigable projection names exactly one
  `section`, and every section names a projected `entry` route.
- No section may exceed 24 items. If it does, the source question is still too
  broad and should be divided before publication.

The full page title lives in `label`. A sectional case must give every
navigable projection a `nav_label`; flat legacy cases may continue to use the
full title. A nav label is unique within the area where it appears, no longer
than 48 characters, and omits dates, lifecycle suffixes, and audience suffixes.
Those facts remain explicit in page metadata. The rail shows a lifecycle badge
only when a page differs from the case default; repeated identical badges add
noise without adding state.

## Legacy manifests

Manifests that predate `kind` declare only `render_as`. The adapter maps them
with `LEGACY_RENDERER_KIND` so unmigrated sources keep building:

| legacy `render_as` | mapped kind | note |
|---|---|---|
| `executive-decision` | `decision` | |
| `executive-brief` | `brief` | least-wrong: briefs were the catch-all; migrate to fix |
| `strategy-memo` | `decision` | preserves current placement; many are really `plan` |
| `evidence-register` | `evidence` | |
| `functional-guidance` | `guidance` | keeps implied `conditional` standing |
| `reference-document` | `reference` | |
| `reference-history` | `history` | keeps implied `superseded` standing |
| `case-history` | `history` | |

New manifests must declare `kind` and use `render_as` only for
`markdown-document` (the default), `html-presentation`, or `static-asset`.

The demo sources show both states, which is the point of keeping the legacy
mapping: `forge-signal`, `forge-site`, `specchain`, and `portfolio-review`
declare `kind` on their projections. `iphone-dictation`, `provenance-labels`,
and `four-questions` predate the field and render through
`LEGACY_RENDERER_KIND`. Nothing was rewritten at the source to make the demo
tidy — a pinned commit cannot be edited after the fact, which is the contract,
not an inconvenience.

## Rejected alternatives

- **Patch the renderer→group mapping and add more renderers.** Keeps kind,
  audience, and standing fused in one field; the next case recreates the
  misfiling that motivated this document.
- **Reclassify portal-side per document (as shelves do per case).** Reversible,
  but it gives document classification two owners — the manifest and the portal
  — and every source push would need a portal edit to stay honest. Shelving is
  one judgment per case; classifying documents is one per document, and
  documents outnumber cases by more than an order of magnitude.
