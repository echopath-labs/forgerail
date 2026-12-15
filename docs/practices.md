# Practice CLI (0.3.0)

A maintainer keeps reusable variants in a personal managed Markdown library (`library.json`, human-readable `drafts/<id>.md` + `drafts/<id>.meta.json`, and immutable `revisions/<id>/<sha256>.json` snapshots protected by SHA-256 optimistic locking). A project adopts a fixed revision for one purpose and operation. Ordinary tasks read project-owned sources through the existing project entry or Core Skill single-source override. Running existing ForgeRail commands requires no library or new configuration.

Run `forgerail practice overview` in a project or ask `$forgerail-practice-customization` to inspect it. The default personal library is ~/.forgerail/practices. Adopt and withdraw default to the current workspace and prepare local identity evidence. Use `--operations op1,op2` to preview a batch. Show the full diff and wait for explicit confirmation, then repeat with `--apply PLAN_DIGEST`. Adopt saves private receipts for later withdrawal. Explicit identity and receipt inputs remain available.

Review `profileDiff` for the entire batch and `changes` for each operation. For Git flow, `namingBefore` and `namingAfter` show effective prefixes, including higher-priority rules. A null value means unresolved. Removing a custom purpose leaves that operation unselected.

Operations apply in order. Before changing the project, ForgeRail saves a private prepared receipt. A prepared receipt can support withdrawal of a matching profile even after interruption. It does not establish that the write completed. If a batch stops, keep the receipts, check `practice overview` and follow any project recovery instructions. Preview the remaining changes or withdrawal and request confirmation again.

## Author a revision

Run `forgerail practice help` for the available actions. Use canonical absolute paths. Choose a private, owner-only library directory outside Git worktrees (on macOS, resolve temporary directory aliases first). The parent must exist. On POSIX systems, the CLI enforces owner-only directory/file modes (`0700`/`0600`) and rejects symlinks or hardlinks; on Windows, non-symlink regular file and worktree-exclusion checks apply. No experimental SQLite module is required.

When editing a manually changed draft, inspect its current revision and working text. Pass the returned `workingDigest` as `--working-digest` alongside `--base` and `--file` to save a continuation. A change to either the revision or the observed text causes a conflict. Studio supplies this digest when you load an external edit.

```sh
forgerail practice standards
forgerail practice standard --id standard.impact-review
forgerail practice derive --library "$LIB" --id team.git --parent standard.git-flow \
  --base "$STANDARD_REVISION" --file "$GUIDE_MD" --naming "$NAMING_JSON"
forgerail practice create --library "$LIB" --id team.spec --purpose feature-spec \
  --title "Feature specifications" --applicability "Feature changes" --file "$GUIDE_MD"
forgerail practice edit --library "$LIB" --id team.spec --base "$OLD_REVISION" --file "$UPDATED_MD"
forgerail practice diff --library "$LIB" --id team.spec --base "$OLD_REVISION" --revision "$NEW_REVISION"
```

`forgerail practice standard` without `--id` defaults to `standard.git-flow` for compatibility. Official standards currently expose 9 packaged scenarios directly from their authoritative references without duplicating them: `standard.git-flow`, `standard.durable-record`, `standard.impact-review`, `standard.iteration-discipline`, `standard.engineering-mode`, `standard.risk-and-context`, `standard.optional-delegation`, `standard.workspace-health`, and `standard.architecture-audit`. The catalog lists recommended operation identifiers in `operations`; `defaultOperation` is the first suggestion. Each adoption still binds one exact operation, including custom identifiers. Each entry also carries localized display metadata and non-overridable guardrail summaries for human-facing browsing.

Each successful save also fixes an immutable revision. Read the revision from the response. Use `list --library` or `inspect --library … --id …` on the management side. Use `import` with the same inputs as `create` to record an imported document. Markdown instructions and links are inert. For Git Flow, inspect the standard revision for the complete naming object. Each task type has a list of literal prefixes. For feature-spec maintenance, the guide can name the authoritative versioned specification, explain how to identify an approved delta, and specify how to update the current entry after acceptance. Each team owns these decisions.

## Adopt, change or withdraw a selection

For explicit identity verification, prepare Workspace Identity evidence with an independently confirmed absolute root. Otherwise the management CLI prepares temporary local evidence. Select the exact operation used by the project. The following example uses `behavior.impact-review` for `impact-review` or `feature.change` for `feature-spec`. Use the project's applicable branch operation for Git Flow.

```sh
forgerail practice adopt --library "$LIB" --id team.spec --revision "$REV" \
  --workspace "$PROJECT" --workspace-identity "$IDENTITY" --operation feature.change
```

Review the proposed owner, project file contents, scope and Profile diff. With project authorization, repeat the same command with `--apply "$PLAN_DIGEST"`. The application result contains the path of its private receipt in the library. An update or rollback uses the same command with a different fixed revision. Withdrawal uses `practice withdraw --workspace "$PROJECT" --workspace-identity "$IDENTITY" --operation feature.change --purpose feature-spec` followed by the same preview/apply sequence. Withdrawal finds the creation receipt in the selected library. To use a separately retained receipt, supply `--creation-receipt "$SAVED_RESULT"`; upgrades and multi-practice withdrawals remain retractable as long as no unmanaged Profile state was added. Manual drift requires owner review. Snapshot files and personal revisions remain available for authorized management.

## Existing Agent entry and single-source override

When a project adopts an override for an official ForgeRail scenario (`git-flow`, `durable-record`, `impact-review`, `iteration-discipline`, `engineering-mode`, `risk-and-context`, `optional-delegation`, `workspace-health`, or `architecture-audit`), the task lookup returns `overrideMode: "replace-reference"` and `replacesReference` so a host reading the active practice knows which built-in reference is superseded instead of loading both sources together. `workspace-health-review/SKILL.md` checks `practice.selected.workspace-health`, `architecture-convergence-audit/SKILL.md` checks `practice.selected.architecture-audit`, and ForgeRail Core routes active `practice.selected.<purpose>` claims through `practice active --summary true` before fetching the triggered purpose and intended operation. ForgeRail does not rewrite the project's instructions automatically.

A summary with both verified and unresolved selections returns `partial` (exit 0).
Only verified entries appear in `practices`; `unresolvedSelections` identifies the affected
purpose, operation and reason. If all matching selections fail, the summary returns
`unresolved` (exit 1). Match both purpose and intended operation before fetching task guidance. A purpose-only query can return bodies for other operations, even when only one revision appears in the summary. Resolve unclear scope before fetching a body.

```sh
# Lightweight summary of active overrides (omits Markdown bodies to save context)
forgerail practice active --workspace "$PROJECT" --summary true

# Lightweight read-only lookup for one triggered scenario (checks Profile + SHA-256 integrity, no identity file required)
forgerail practice active --workspace "$PROJECT" --purpose impact-review --operation behavior.impact-review

# Strict lookup bound to independent workspace identity evidence
forgerail practice resolve --workspace "$PROJECT" --workspace-identity "$IDENTITY" --operation feature.change
```

`selected` supplies applicable content, fixed revision, evidence scope, and—when overriding an official scenario—`overrideMode: "replace-reference"` plus `replacesReference` so the host skips the overridden built-in reference. If higher-priority project naming rules override a Git Flow practice's prefixes, the returned entry marks `status: "naming-overridden"` and `effectiveNaming` while preserving the full Markdown guidance.

`unselected` leaves the existing workflow in effect. An `unresolved` result supplies a bounded reason such as `source-missing`, `source-drift` or `rule-conflict`. When the declaration identifies the affected revision, its digest is included. Recheck the project source or rule before relying on the selection. A successful lookup is evidence of retrieval. Evaluate actual branch operations with the existing branch-check and a specification change against its accepted product requirements.

The task interfaces (`active` and `resolve`) have no library, candidate ID or historical-revision selector. Local shell permissions are controlled by the Host. If access must be technically restricted, isolate the task from the management directory and inactive snapshots using the Host's supported access controls. Returned Markdown is readable guidance, never authorization for side effects.
