<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Work Library — a reading portal whose documents live in other repositories, pinned to exact commits. Beside the title, a build receipt shows a source commit and separates what the import proves from what it does not prove.">
</p>

A team writes a strategy memo, a decision record, an audit. Six months later
nobody can tell which version a reader saw, whether the draft was ever approved,
or which parts were evidence and which were a first guess.

The usual fix is a wiki, and a wiki takes ownership of the content. The moment it
does, the source loses control of its own lifecycle. A draft becomes a page. A
page becomes the truth.

**This portal holds no documents.** Every page it renders comes from another Git
repository, pinned to an exact 40-character commit. The source keeps the content,
the evidence, the lifecycle, and the clearance. The portal owns only admission,
presentation, access, and routes. It cannot promote a draft, because it does not
have one.

This repository is a working demonstration of that contract. It builds and runs
against four real pinned commits with no credentials.

```bash
npm install
npm run dev
```

<img src="./assets/readme/section-how-it-works.svg" width="100%" alt="Section: how publication works">

<p align="center">
  <img src="./assets/readme/pipeline.svg" width="100%" alt="Four stages: the source repository declares the exact files it will publish; this repository pins that source to a 40-character commit; a push opens a pull request moving the pin and merging it is what publishes; the build verifies the pin, stages declared files only, and emits a receipt.">
</p>

Each source repository declares a manifest naming the exact files it is willing
to publish and how each should render:

```yaml
# work-library.publication.yml — in the SOURCE repository
case_id: specchain
catalog:
  title: Specchain
  question: Where should structured agent implementation begin?
publication:
  status: draft
  clearance: internal
outputs:
  - id: library-role
    type: decision-record
    status: ready
    artifact: docs/work-library-record.md
projections:
  - id: decision
    output: library-role
    render_as: executive-decision
    route: /
exclude:
  - assets/**
```

This repository names that manifest and pins the commit:

```yaml
# sources.yml — in THIS repository
- id: specchain
  repository: https://github.com/nino-chavez/specchain.git
  ref: c269d4cee0c6b801322e2db51a091c2d1c01c9e9
  expected_commit: c269d4cee0c6b801322e2db51a091c2d1c01c9e9
  manifest: work-library.publication.yml
```

At build time the adapter fetches the ref, hard-fails unless the pinned commit is
reachable and equal to `expected_commit`, stages only the declared files, and
writes one receipt per case.

Pushing to a source repository changes nothing on the site. A push dispatches to
`bump-source-pin.yml`, which opens a pull request moving that one pin. Merging
that pull request is the publication event. The review a wiki removes is the
review this design keeps.

<img src="./assets/readme/section-reader.svg" width="100%" alt="Section: what a reader gets">

Three shelves, chosen by the reader's job rather than by topic.

| Shelf | The question it answers | The boundary it keeps |
|---|---|---|
| **Decisions** | What should we do or authorize next? | A recommendation is not proof. |
| **Methods** | How can this work be produced or checked again? | A method cannot make weak evidence true. |
| **Proofs** | What did a bounded test establish? | One result does not authorize a program. |

Every case carries its source lifecycle, its exact commit, and an authority
boundary stating what it does not authorize. Each has a build receipt listing
every file admitted — and saying plainly what the import did *not* establish.
That second half is the part most systems leave out, so it is rendered on the
page rather than buried in a footnote.

Shelves are a presentation layer this repository owns. They change no source's
manifest, lifecycle, or clearance, and every case keeps its source-backed URL.

**Access is scoped, and a scope is not a classification.** A shared phrase creates
an eight-hour signed session gating both dynamic routes and source-owned static
assets. Every source carries a `client` slug; a scoped phrase unlocks only that
slug's cases. Routes redirect, assets 404, and shelf listings filter — a scoped
reader cannot see that other work exists. A second phrase entered mid-session
widens the session instead of replacing it. The slug is an access scope, not a
customer, and it is never rendered.

<img src="./assets/readme/section-limits.svg" width="100%" alt="Section: what it deliberately does not do">

The list is the point. A system that only advertises its capabilities is telling
you half of what you need.

- The shared phrase **does not identify a person** and does not support
  one-person revocation. It is a shared secret with an expiry, not an identity
  system.
- A build receipt proves a commit matched a pin. It says **nothing about whether
  the content is correct**, and nothing about whether any human approved it.
- Reader-audit records in `reader-audits/` bind an agent walk to the exact files
  reviewed. **An agent walk is not human approval**, and each record says so in
  its own `reviewedBy` field.
- The reader contract in `reader-contract.json` is checked by a walk, not by a
  compiler. It constrains what reviewers look for; it does not enforce itself.
- Every case here is `status: draft`, `clearance: internal`,
  `human_validation: pending`. **Nothing in this demo is an approved document**,
  and the portal will not tell you otherwise.
- Search, comments, editing, and named-user access are not built.

<img src="./assets/readme/section-why.svg" width="100%" alt="Section: why this exists">

I already had a methodology for this. It didn't cover the part that broke.

Blueprint runs one initiative end to end. Research feeds the strategy documents,
the documents plan the prototype, the prototype validates the plan. It declares
which artifacts each reader actually needs, and ships them. Then the initiative
ends. Nothing in it says what happens to those artifacts in month seven.

Producing work and distributing it are different problems. Blueprint is a
pipeline; this is the shelf the pipeline puts things on. Most of what lands on
the shelf, Blueprint never produced. That is why the adapter carrying this demo
is `git-manifest` and not `blueprint` — a source has to be able to publish
without adopting anything.

### I stopped sending documents

Somewhere this year I stopped attaching HTML reports and memos to messages. I
started having Claude build an artifact, or Codex stand up a small site, and
sending the link instead. A rendered page beats an attachment — it can hold a
diagram, a live prototype, and the evidence behind a number in one place.

But every one of those was a separate URL with its own lifetime. Nothing
connected them and nothing outlived the conversation that produced it. A
colleague's internal knowledge base for data enrichment was the counter-example:
somewhere the work accumulated instead of scattering. I wanted that for my own
work. A poor man's second brain, in a repo I control.

### I built the fixture before I had the word for it

Yesterday I published an essay splitting a definition I'd been using since
March. A jig, I wrote then, is something an agent builds for me — a script, a
template, a workflow. That covers one direction. The one I had never named runs
the other way:

> A jig is shape. Nothing about the zone catalog detects a violation, because a
> violation has no representation.
>
> — [The Cut You'll Make Twice](https://ninochavez.co/blog/the-cut-youll-make-twice)

The manifest is that. There is no code path here that checks whether a file was
allowed to publish, because an undeclared file has no representation in a
projection. You cannot ask for it. It has no route.

I built this portal on 2 August and published that definition on 6 August. The
vocabulary arrived four days after the thing it describes.

### Reinventing the wheel is now cheap enough to be a real option

There is genuine overlap with Notion, NotebookLM, and the agent-native knowledge
tools that keep arriving. Most teams should buy one. I am not arguing that a
weekend of coding agents beats a product organization.

What I wanted was narrower than what they sell. Content stays in the repository
that owns it. The lifecycle stays with the author. Presentation is mine to
change.

Every one of those tools works by ingesting the document, and a tool that holds
the document holds the lifecycle. The repository that produced the thing loses
standing to say it was never approved. That is the trade, and it is a fair one
for most teams. It was the wrong one for me.

That is the whole build-versus-buy argument. It only works because coding agents
made personal, just-in-time software cheap. Reinventing the wheel is a real
option now, when the existing wheel is the wrong shape.

Cheap to build is not the same as cheap to own. I named that risk in
[Open Kitchen](https://ninochavez.co/blog/open-kitchen): open your own kitchen
because nobody let you into theirs, and you do not automatically become open —
you become the chef.

So the test for this repository is not whether it works for me. It is whether
someone can fork it, point `sources.yml` at their own repositories, and get a
working library without asking me anything. Nobody has done that yet. Until
somebody does, this is one cook's shelf with the door propped open.

## Running the tests

```bash
npm run lint
npm test
```

`npm test` builds from the pinned sources and then exercises the portal through
its real Worker entry point — session forgery, expiry, scope leakage, asset
gating, declared-file limits, lifecycle preservation, and reproducible receipts.
`tests/blueprint-adapter.test.mjs` drives the adapter against fixture
repositories it builds and commits on the fly, including the path-escape and
undeclared-file cases that must fail closed.

## Two adapters

`git-manifest` reads the manifest shown above — the shape any repository can
adopt without changing how it works. `blueprint` additionally reads a Blueprint
actor-output account, for repositories already using that methodology.

The four pinned demo sources all use `git-manifest`. The `blueprint` adapter is
exercised by the fixture tests rather than by a pinned source, because the
Blueprint-shaped sources this was built against are private.

## What is not here

This is the machinery, extracted. The original portal serves client and employer
work, and none of that content is in this repository, its history, or its issues.
The four sources pinned here are public repositories of the author's own tools,
chosen so the demo builds for anyone who clones it.

Note what that phrasing does *not* claim. Content arrives at build time from
those repositories, so "no client content in this repository" would be a weaker
statement than it sounds. Every one of the 17 projected files was read, and a
fifth source was dropped because its projected README listed named client
engagements — a leak no grep of this tree would ever have found. If you fork
this and point it at your own sources, audit the projected files, not the repo.

## Layout

| Path | What it holds |
|---|---|
| `sources.yml` | Every source, pinned to an exact commit |
| `scripts/lib/blueprint-adapter.mjs` | Fetch, verify the pin, stage declared files, emit a receipt |
| `worker/index.ts` | Session gate, scope resolution, asset protection |
| `app/library/` | The three reader-job shelves |
| `app/methods/[caseId]/` | Case, reference documents, presentation, build receipt |
| `reader-contract.json` | Per-surface reader, job, plainness, and deny terms |
| `reader-audits/` | What was walked, when, by what, and what it does not establish |
| `.github/workflows/` | Pin-bump pull request, then deploy on merge |

## One known fragility

All four demo sources pin `fetch_ref: codex/work-library-publication`, a working
branch in each source repository. The pinned commit is what gets imported, but
the adapter has to fetch that ref to reach it. If a branch is deleted, the
all-or-nothing import fails the build for everyone — not just for the one case.
That is the correct behaviour and an inconvenient demo dependency at the same
time.
