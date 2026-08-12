# Work Library — the pattern, without the work

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Work Library — a reading portal whose documents live in other repositories, pinned to exact commits. Beside the title, a build receipt shows a source commit and separates what the import proves from what it does not prove.">
</p>

This is a publication system for knowledge work that lives in git repositories.
It imports every case and exact file declared by a pinned source registry, then
groups them by the reader's job: Decisions, Methods, or Proofs. It runs as a
single Cloudflare Worker behind a shared passphrase.

**The client work is deliberately absent.** This repository is a sanitized
sibling of a private one. The private library carries real engagements, and none
of that content — no case, no client name, no source repository — appears here.
What is here is the machinery, and the machinery is the argument. The demo
sources are the author's own tools, pinned at real commits, so the provenance
claims can be checked rather than illustrated.

## The contract

<img src="./assets/readme/pipeline.svg" width="100%" alt="Four stages: the source repository declares the exact files it will publish; this repository pins that source to a 40-character commit; a push opens a pull request moving the pin and merging it is what publishes; the build verifies the pin, stages declared files only, and emits a receipt.">

- **Content never lives in the portal.** Every source is pinned to a
  40-character commit. The adapter hard-fails on mismatch.
- **The import is all-or-nothing.** One unreachable source blocks the build
  rather than publishing a partial library.
- **Merging a pull request is what publishes.** Pushing to a source repository
  does nothing on its own. `bump-source-pin.yml` opens a PR that moves a pin;
  merging it triggers `deploy-library.yml`. That gate is the interesting design
  decision, and it is fully visible in those two files.
- **Every case carries an immutable receipt** and a `/provenance` route a reader
  can check against a real commit.
- **The source keeps its lifecycle.** A draft renders as a draft. The portal
  never promotes a recommendation into an approval.

## Run

```bash
npm install
npm run dev
```

`npm run dev` runs the import first. The Worker fails closed — without its
secrets every route answers `503 Work Library access is unavailable`. In
development they come from a `.dev.vars` file at the repository root, which is
gitignored and which you create yourself:

```
WORK_LIBRARY_PASSPHRASE=any phrase you like
WORK_LIBRARY_SESSION_SECRET=at least 32 characters of random hex
WORK_LIBRARY_CLIENT_PHRASES={"personal":"one phrase","nc-demos":"another"}
```

`WORK_LIBRARY_CLIENT_PHRASES` is optional; without it only the primary
passphrase works and it opens everything. In production all three are Cloudflare
Worker secrets. None of them are ever committed or printed by the portal.

### It will not build for you, and that is the contract working

Two of the seven demo sources are private repositories. Because the import is
all-or-nothing, a reader who cannot clone them does not get five cases and two
gaps — they get a hard failure at import, and `npm test` fails with it.

| Case | Source repository | Visibility |
|---|---|---|
| `forge-signal` | `nino-chavez/forge-signal` | public |
| `forge-site` | `nino-chavez/forge-site` | public |
| `specchain` | `nino-chavez/specchain` | public |
| `provenance-labels` | `nino-chavez/nc-demos` | public |
| `four-questions` | `nino-chavez/nc-demos` | public |
| `iphone-dictation` | `nino-chavez/ios-dictation-design` | **private** |
| `portfolio-review` | `nino-chavez/ninochavez-portfolio-review` | **private** |

Checked 2026-08-12 with `gh repo list nino-chavez --json name,visibility`.

So: this repository is readable as source by anyone, and buildable end-to-end
only by the account that can read those two.

You can run the five public cases by deleting the `iphone-dictation` and
`portfolio-review` entries from `sources.yml` and their ids from
`app/lib/shelves.ts`. The build and the portal then work — but seven tests fail,
because `tests/rendered-html.test.mjs` asserts the full seven-case set: the pin
map, the shelf counts, the per-case routes, and the scope-denial list all name
those two cases. Trim them there too, or expect a red suite.

That is not a rough edge to apologise for. The tests assert an exact case set at
exact commits on purpose; a suite that stayed green while the library lost two
cases would not be testing the thing this repository exists to demonstrate.

## Validate

```bash
npm run lint
npm test
```

`npm test` imports the pinned sources, creates a production build, and exercises
the session gate, client-scoped leakage, clearance, lifecycle, missing-file,
no-overwrite, reproducibility, and recovery behaviour.

`docs/ONTOLOGY.md` defines what the library organizes and presents: the case
topology, the document `kind` vocabulary manifests declare, and how case rail
groups derive from kind. `docs/DEPLOY-AUTOMATION.md` covers the publish loop.

`reader-contract.json` defines the five reader encounters. The records in
`reader-audits/` bind an agent walk to the exact copy sources reviewed, and each
one states the formula for its own `sourceDigest` so a reader can recompute it.
Renew a record only after walking the changed surface. These records are agent
output. They do not represent human approval.

## Reading the code

| Question | File |
|---|---|
| What does a source have to declare? | `sources.yml`, and any source's `work-library.publication.yml` |
| How is a source admitted, and what blocks it? | `scripts/lib/blueprint-adapter.mjs` |
| What gates access, and where? | `worker/index.ts` |
| How does a pin move, and what publishes? | `.github/workflows/` |
| What does each document kind mean? | `docs/ONTOLOGY.md` |

## Deliberate limits

This is the section worth reading. It is a catalog of what the system does not
do.

- The shared phrase creates an eight-hour signed session and gates dynamic
  routes and source-owned static assets. It does not identify a person or
  support one-person revocation.
- Access is client-scoped. Every source in `sources.yml` carries a `client`, and
  the Worker secret `WORK_LIBRARY_CLIENT_PHRASES` maps client slugs to their own
  phrases. A client phrase unlocks only that client's cases — routes, case
  assets, and shelf listings all filter; the primary phrase unlocks every
  client, and a second phrase entered mid-session widens the session instead of
  replacing it. Scoped phrases still do not identify a person.
- A `client` slug is an access scope, not a customer. It is never rendered. Use
  a one-case slug when a single case must be shareable on its own without
  exposing the rest of that scope's shelf.
- **Only one of the two adapters is exercised against a live pinned source.**
  All seven demo sources use the plain Git manifest adapter. The Blueprint
  account adapter is real and is covered by fixtures in
  `tests/blueprint-adapter.test.mjs`, but every Blueprint-shaped source in the
  private library is client work and none of it is here. Treat "two adapters" as
  proven by tests, not by this demo.
- **No demo case is large enough to need work areas.** The navigation scaling
  contract in `docs/ONTOLOGY.md` (flat to 12 projections, sections required past
  24) is implemented and enforced by the adapter, but the largest demo case
  projects seven files. That path is untested by this demo.
- `collection: commerce` in `sources.yml` is not an employer name. It is the
  collection slug those seven pinned manifests already declare as acceptable,
  and it is the only value all seven accept. It cannot be changed here without
  failing validation, because a pinned commit's declared vocabulary is not
  editable after the fact. Routes do not derive from it — the portal owns its
  own route prefix (`CASE_ROUTE_PREFIX` in the adapter). This is the pin
  contract being inconvenient in exactly the way it is supposed to be.
- The presentation surfaces remain draft review objects inside an unratified,
  protected-preview projection.
- Deploy is dormant. The workflows skip with a notice until credentials exist,
  and have never been run with them. See `docs/DEPLOY-AUTOMATION.md`.
- Search, comments, editing, named-user access, and deeper domain collections
  remain deferred.
- Decisions, Methods, and Proofs are a reversible portal presentation layer.
  They do not change source manifests, lifecycle, clearance, or case routes.
