# ForgeRail 0.3.0 release notes

Open Studio to edit visually, or tell Codex or Cursor “Use `$forgerail-practice-customization` to show the project overview and preview our ADR policy for the selected operations.” Both workflows use the same Markdown library and project pins for editing, batch adoption and withdrawal.

Publication status is recorded by npm and the versioned GitHub Release. Source metadata, a local package archive and passing static checks do not establish publication or installation in a consumer project.

Visual Workbench for Customizing Coding Agent Engineering Constraints, Guidelines & ADR Policies — Built on 9 Official Engineering Baselines, Extensible with Team Purposes, and Routed per Project & Operation.

Run `forgerail studio` from an adopted workspace to connect automatically. Project Overview shows effective revisions across operations. Create a team purpose, compare the proposed rules for each selected operation, then pin the revision or withdraw it from the project. The Web and Electron apps share the same editor.

On 2026-12-02 three fresh Cursor Agent sessions exercised the default, customized and read-only routes on the exact shared Core. The customized task required a discoverable candidate CLI. See [host acceptance](adoption.md#host-support).

Install only after confirming exact-version publication:

```sh
npm install --global @echopath-labs/forgerail@0.3.0
forgerail validate
forgerail init --workspace .
```

The final command previews a plan. Existing projects require an explicitly reviewed update; npm installation alone does not prove discovery or native Plugin activation and does not create a Host Binding Receipt. `.forgerail/` holds installation metadata rather than persistent task governance. Install and discover each external Capability Pack separately.

## Maintainer release procedure

Preparation does not authorize public integration, tag creation, publication or lifecycle changes. Validate the final source and installed archive on Node.js 22 and 24 with `npm run test:maintainer`; the accepted Core digest must continue to match the final source. The [current runbook](release.md) governs any later authorized execution, including staged npm publishing and personal owner approval.

The public candidate is an ordinary child of the observed remote `main`. Prepare branch `release/0.3.0` from that observed baseline through the source-owned projection. Any required correction is an ordinary source-first successor commit; do not rewrite approved history. The Draft PR base and publication comparison baseline remain bound to the observed remote `main` until revalidated against any concurrent changes.

Request an actual Agent bot review before merge, preferring Codex and otherwise the configured team bot. CI and self-review do not replace it. Resolve accepted findings and ensure the review covers the final head; if neither bot is available, ask the owner how to proceed. The merged public `main` tree must equal the final approved projection tree before authorized release execution.

`remote_integration_approval` covers the concrete public PR and merge; `release_approval` covers the exact tag `v0.3.0`, staged npm package `@echopath-labs/forgerail@0.3.0` with public access and npm `latest`, and matching stable GitHub Release. Stage upload is not publication: verify the staged metadata and downloaded archive against the approved bytes, then the owner personally completes web approval and 2FA. The Agent never approves on the owner's behalf. Registry readback and an anonymous download must match the approved archive before claiming publication. One explicit request may cover multiple gates when it names the exact actions; each gate requires authorization for its exact target and actions.

`lifecycle_change_approval` is separate: this release does not retire AGW or migrate active consumers. Do not unpublish an existing version or move an immutable release tag. Use a separately approved corrective release if necessary. Directory submission remains deferred and unapproved.
