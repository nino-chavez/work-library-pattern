# How publishing is automated

The two workflows in `.github/workflows/` are the mechanism behind the claim
that merging a pull request — not pushing to a source repository — is what
publishes. They ship dormant: without deploy credentials they skip with a
notice instead of failing, so the repository stays green.

## The loop

1. A source repository pushes publishable changes to its default branch.
2. Its own `notify-work-library.yml` sends a `source-updated` repository
   dispatch here.
3. `bump-source-pin.yml` opens a pull request moving that source's `ref` and
   `expected_commit` in `sources.yml`. It deploys nothing.
4. A human merges the pull request.
5. `deploy-library.yml` builds, tests, and deploys the Worker.

Step 4 is the whole design. Sources carry `access_policy:
owner-protected-preview` and `maximum_clearance: internal`, so a push in a
source repository must not reach a live address on its own. The automation
removes the hand-edited YAML and the laptop deploy. It does not remove the
review.

Step 3 is also why this is a GitHub Actions workflow rather than Cloudflare's
Workers Builds git integration, which is otherwise the recommended default for
deploy-on-push. Workers Builds triggers only on pushes to the one repository
connected to the Worker; the requirement here is a cross-repository trigger, so
a workflow is needed regardless and the deploy lives in the same place.

## What the deploy needs

Three repository secrets, under Settings → Secrets and variables → Actions:

| Secret | Purpose |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Deploy the Worker |
| `CLOUDFLARE_ACCOUNT_ID` | The account owning the Worker |
| `SOURCES_TOKEN` | Clone the private source repositories during the build |

`SOURCES_TOKEN` needs **Contents: Read** on every private repository named in
`sources.yml`. The default `GITHUB_TOKEN` is scoped to this repository alone
and cannot clone the sources.

Each source repository needs one secret of its own — a fine-grained token
scoped to this repository with **Contents: Read and write**, which is the
permission that authorizes `repository_dispatch`.

Also enable, on this repository, Settings → Actions → General → Workflow
permissions: "Read and write permissions" and "Allow GitHub Actions to create
and approve pull requests". Without both, `bump-source-pin.yml` cannot open its
pull request.

## The build is all-or-nothing, and that is visible here

`scripts/import-blueprint-source.mjs` imports every source in one loop and
exits non-zero if any single one fails. A partial import would silently drop
documents from a published library, so one unreachable source blocks the whole
build.

Two of the seven demo sources in `sources.yml` are private repositories. A
reader without access to them does not get five cases and two gaps — they get a
hard failure at import. That is the contract behaving correctly, and it is the
reason `npm test` does not pass for everyone. See the README.

## Unverified

`npm run deploy:cloudflare` is `vinext deploy`, not `wrangler deploy`. Wrangler
reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the environment
and vinext wraps wrangler, so passing them as `env:` should work — but that is
inference, not a tested result. This workflow has never been run with
credentials present. If the first deploy fails to authenticate, replace that
step with `npx wrangler deploy`.
