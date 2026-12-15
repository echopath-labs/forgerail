# Progressive Adoption


> Publication status is recorded by npm and the versioned GitHub Release. Exact-version commands below apply only after publication is confirmed. The exact shared Core passed bounded Cursor IDE evidence review on 2026-12-02. Coverage is limited to the shared project-local route. Release checks and authorization still apply.

> This guide accompanies ForgeRail 0.3.0. Confirm availability through npm and the versioned GitHub Release.

ForgeRail separates **installation**, **availability**, **project adoption**, and **execution approval**. Installing the Plugin exposes guidance to the Agent; it does not edit workspace instructions, create durable state, enable Capability Packs, or authorize external effects.

This guide accompanies the `0.3.0` / `v0.3.0` release line. Follow the [npm installation guide](installation.md) and explicitly load the packaged Skills. npm installation does not register a native Plugin; any binding that requires native discovery must have that prerequisite verified separately.

Start with Plugin Only. Move up only when repeated evidence shows that a small durable project binding is more useful than asking explicitly each time.

## Level 0 — Plugin Only

This is the default and recommended first experience. The workspace remains unchanged while these five Skills are available:

- `$forgerail` for bounded engineering guidance;
- `$forgerail-practice-customization` for reviewing rules, editing revisions and applying or withdrawing confirmed selections.
- `$forgerail-workspace-diagnosis` for a read-only project picture;
- `$workspace-health-review` for an independent health review;
- `$architecture-convergence-audit` for duplicated-capability and ownership review.

Use Plugin Only for occasional diagnosis, unfamiliar repositories, early experimentation, and any project whose existing instructions are already sufficient.

## Level 1 — Lightweight Adoption

Use this level only when repeated ForgeRail use justifies a small, reviewable project binding.

- A single-host project may add one versioned managed block when its adapter supports that mode.
- A multi-host project, or a single host whose adapter supports only thin references, uses `FORGERAIL.md` as a portable Adoption Contract plus thin host bindings.
- Existing project instructions, specifications, ADRs, CI, and documentation remain authoritative in their own domains.

The optional planner is read-only:

```bash
# Default: resolve only registered hosts detected in this workspace.
npx --yes @echopath-labs/forgerail@0.3.0 adoption-plan --workspace . --selection all-detected

# Explicit subset chosen from the validated Host Adapter Registry.
npx --yes @echopath-labs/forgerail@0.3.0 adoption-plan --workspace . --host codex

# Every adapter in the current validated registry.
npx --yes @echopath-labs/forgerail@0.3.0 adoption-plan --workspace . --selection all-available
```

Read-only diagnosis never follows links inside the selected workspace. It reads only bounded regular `package.json` and registered Host binding files, with a 4 MiB per-file limit; opened paths are revalidated against the canonical workspace before content is consumed. Unsafe, changed, non-regular, or oversized entries are reported as unavailable evidence for human review. A Markdown record practice is reported only when a safely confined well-known directory contains at least one bounded regular `.md` file; enumeration is capped at 4,096 entries, and empty, oversized, linked, or non-regular evidence is not treated as an ADR practice.

The active Agent may translate a request such as “only Codex”, “all Agents used by this project”, or “all currently available adapters” into these deterministic modes. ForgeRail Core does not guess instruction paths, template names, or how to treat an existing unmanaged binding: detection targets, binding targets, binding templates, and that existing-content policy belong to versioned Host Adapters. Omitting both `--host` and `--selection` defaults to `all-detected`; if no registered host is detected, the planner asks for an explicit host or `all-available` instead of guessing. For human review, the plan records the mode and one `hostSelection.hosts` map keyed by each resolved adapter ID; it does not duplicate Host identity in requested/resolved arrays.

Every proposal must show the current and proposed level, exact target paths and content, base digests, each write's `approvalSha256`, required confirmation, verification steps, support status, and non-actions. ForgeRail deliberately has no `apply-adoption` command. The Agent shows the proposal and waits for a human decision. Node-based integrations must retain the approved `approvalSha256` separately from the mutable proposal, then pass it as the third argument to `applyApprovedAdoptionWrite()` from `scripts/lib/adoption.mjs` so the canonical workspace path plus opened directory identity, destination, operation, marker, content, confinement, no-follow open, file identity and base digest are revalidated against one immutable snapshot at write time. Apply accepts only `create`, `append-managed-block`, or `replace-managed-block`, even when another operation is covered by a syntactically valid digest. Replacing the directory at the same path invalidates the approval. If a post-install check fails after replacing an existing binding, ForgeRail atomically renames the retained original inode directly over the verified installed candidate; it preserves recovery evidence and returns the original failure when safe restoration is impossible. The Agent verifies discovery in a new task and returns a Host Binding Receipt.

If safe automatic rollback is impossible because concurrent content now occupies the approved target, ForgeRail keeps the original binding as a same-directory `.forgerail-<random>.bak` file and includes its project-relative path in the error. Compare that file with the current target, restore only the intended content through a new reviewed operation, and delete the recovery file only after confirming recovery. ForgeRail never treats the retained file as a successful write.

### Subset plans and received plans

Only selected hosts enter strict write planning. Other registered bindings are inspected through the same bounded, no-follow reader used by diagnosis: known managed bindings contribute to the observed current level and are listed as retained; unreadable entries are explicitly unknown and never block the selected-host plan. `currentLevel` describes readable workspace evidence, while `proposedLevel` and writes apply only to the selection. A `no-change` proposal does not remove an unselected binding. Selecting a subset does not consolidate other hosts' rules; review the coexistence warning before approving a new shared contract.

Before approving or applying **any** write from a received plan, validate the complete plan with `validateContract("adoption-plan", plan)`. Per-write approval digests do not replace that check. The runtime rejects case-folded duplicates, ancestor/descendant write targets and Host targets conflicting with reserved `FORGERAIL.md`; JSON Schema alone cannot compare arbitrary paths across entries. Thin-reference templates must name the exact shared `FORGERAIL.md` inside their managed block. This is a structural reference check, not proof that an Agent obeyed the instruction.

A supported Cursor shared-Core plan includes a snapshot of `AGENTS.md`, both project/package Core digests, and the base/applied digest of any referenced `FORGERAIL.md`. For a received Cursor `no-change` plan, call `verifyCursorNoChangePlan(workspace, plan)` from `scripts/lib/adoption.mjs` before accepting its existing-binding claim; this rechecks the workspace, referenced contract and current package Core without writing. For shared-contract writes that omit the Cursor Rule, the first approved write binds the observed contract baseline and every later write binds the applied contract digest; a covered `AGENTS.md` write must preserve applicable Core and contract pointers in its final rendered content. If any bound source changes, generate and review a new plan.

## Level 2 — Persisted Governance

Persisted machine-consumed ForgeRail state is deferred beyond 0.3.0. It should be considered only when important evidence cannot be represented coherently through existing project sources, such as repeated cross-host conflicts or genuinely machine-enforced policy.

ForgeRail does not create `.forgerail/` at this level today. A future design must define ownership, precedence, migration, recovery, and deletion before enabling it.

## Host support

This table describes ForgeRail 0.3.0. The historical 0.1.6 package still labels Cursor `profile-only`; its adapter status is not rewritten by the successor release.

| Host | Native target | Adapter status | Verification boundary |
| --- | --- | --- | --- |
| Codex | `AGENTS.md` | `supported` | Registry status retained; native Plugin activation is unverified. Verify the selected loading route and approved binding in a fresh task |
| Claude Code | `CLAUDE.md` | `profile-only` | Target and thin binding are modeled; end-to-end activation is not claimed |
| Cursor IDE Agent | Shared `AGENTS.md` plus `.agents/skills/forgerail/SKILL.md`; `.cursor/rules/forgerail.mdc` fallback | `supported` for the exact tested shared Core tree; Rule fallback remains `profile-only` | Released 0.1.7 used the 2026-09-26 Cursor Desktop Agents 3.22.7 acceptance and Core digest `00f8af0e805cd66a4fc034a35fc76ce9b0c4d1d235d511a12e49cb3b167574fc`. The unchanged shared Core was accepted for 0.1.8 on 2026-09-30 with two separate Cursor IDE Agent 3.22.12 sessions: the engineering task loaded the active Project Profile and declared policy source and changed only the allowed file; the unrelated read-only task produced no Profile, policy, validation, provider or file-change activity. Its accepted Core digest is `297b42258a137190c1fca64941821a15cffef6f4202f40d1ef88a89d0823e6ec`. Cursor Rule-only IDE behavior remains unverified. Verify each adopted project in a fresh session; Cloud Agent and full CLI engineering behavior remain unverified |

ForgeRail 0.1.10 Core acceptance: the user exercised two fresh isolated Cursor IDE sessions on 2026-10-22 against Core `3c75fcfd8f11317e0b2ff40878ef86d87d12b4be61b2df4654328f96de7a5a9a`; bounded evidence review completed on 2026-10-23. Original transcripts show engineering Skill/Profile/declared-policy reads, branch-check before/create/after calls, scoped implementation, testing calls and impact judgment; the unrelated read-only transcript contains only one README Read. A retained before observation passed. Independent current immutable-input/Git/file/test checks and an after comparison passed; these reruns do not reconstruct missing original tool-result bodies. Cursor version and original model are unknown. The session also read extra references and initially looked for policy at an incorrect path before using the declared source, so this does not certify minimal effort or every guidance clause. Acceptance covers this exact shared Core route only; Rule fallback, Cloud Agent and broad CLI behavior retain their prior boundaries. Earlier 2026-10-20 acceptance for Core `bc188e56d4753a295b90e1e6ad422366a1b41aa83fef3999bac0340ec2c539b5` with Cursor IDE 3.25.6 / Claude Opus 5.5 High remains historical and does not identify the new sessions.

Inherited ForgeRail 0.1.12 Core acceptance (2026-10-30): exact Core `003e26034a9cb7d0650f7ace6a5ff48f65ddaa6f0546b419f003c04bdb29faa8` passed bounded review of three user-run fresh isolated Cursor IDE sessions: a programmatic page entry repair, a library repair and read-only continuation. Agent-authored reports and retained command outputs were compared with independent Git/file/Core and functional checks. Complete tool transcripts were not supplied; read order, absence of unrecorded actions and the exact priority of a reported host browser rule were not independently audited. Cursor version and tier are unknown; Grok 4.7 is reported self-description. Real-browser and human acceptance were not performed. Only the shared `AGENTS.md` plus exact local Core route is accepted; Rule fallback, CLI, Cloud and other hosts are not upgraded. Existing projects do not upgrade automatically; publication status is recorded by npm and the versioned GitHub Release.

On 2026-12-02 fresh Cursor Agent sessions exercised the shared project-local Core 3a2175e4625063dd04ea7f0638168572f30bf937915087385eac8835da447e32. The default group read the built-in impact review. The adopted group requested the summary and then only the applicable impact-review body. The read-only group read the README and Core without a Practice query or scenario reference. Acceptance covers this shared IDE route with the candidate CLI available for the adopted task.

ForgeRail 0.1.15 development-track Core acceptance (2026-11-28): three fresh Cursor IDE 3.32.10 Agent sessions (reported model Gemini 4 Neon) exercised the shared AGENTS.md and exact project-local Core `1ba70e6458b18304c6f7839f96efa47401313e7017e1e83486d450a7029f0c68` (separate from the 0.1.14 release line). The control used the built-in impact review; the adopted project retrieved the summary before its selected purpose and ran its consumer check. The read-only task read the project README. Session-authored records were checked against fixture Git state, Core identity and independent behavior tests. This bounded acceptance covers the shared IDE entry only.

Default `all-detected` planning includes Cursor when the matching shared `AGENTS.md`/Core route is present, even without a `.cursor` directory. Received plans may carry shared Cursor coverage only when the multi-host contract omits the Cursor Rule; the contract write must come first and a covered `AGENTS.md` update last.

When Cursor is selected and the workspace already has an applicable `AGENTS.md` pointer to `.agents/skills/forgerail/SKILL.md` plus a complete project Core tree matching the package source, the adoption plan records existing lightweight adoption. Numbered Markdown list items with an explicit instruction verb do count as pointers; indented, fenced, parent-traversing or negated examples do not, including prohibitions with intervening adverbs, and a competing `.cursor/skills/forgerail/SKILL.md` prevents shared-Core coverage. For Cursor alone the plan proposes no new file; if `AGENTS.md` also references `FORGERAIL.md`, that contract must be readable. After fresh-session verification, a complete Host Binding Receipt uses `AGENTS.md` as the effective unchanged target; an unchanged referenced contract is represented by equal `contractBaseSha256` and `contractAppliedSha256`, while `changedFiles` remains empty. A multi-host plan keeps the shared contract and other hosts' bindings. It omits the Cursor Rule only if the existing `AGENTS.md` also points to `FORGERAIL.md`; otherwise the proposed Rule links the new contract and the Cursor route remains `profile-only` pending exact IDE verification. When the Rule is omitted, every approved write binds the current `AGENTS.md`, Core tree and shared-contract state and refuses execution if any bound source drifts. Apply its writes in plan order; a selected `AGENTS.md` update is last so earlier writes retain the approved coverage baseline. If the rendered Codex managed-block replacement would remove the only Core pointer, the plan retains a Cursor Rule. If a Cursor Rule already exists, the plan reports it for ownership review without changing it. A missing or mismatched Core is reported, and a Rule cannot activate the Core in its place. The planner does not silently install a second Core or treat file presence as activation.

Unknown hosts need a reviewed Host Adapter before ForgeRail can generate a binding. Every adapter provides a thin-reference projection so `all-detected` and `all-available` can always compose through the shared contract; adapters may additionally provide a managed-block projection for a single explicit Host. Registry validation limits target, detection and template locators to an ASCII-safe portable path alphabet, rejects trailing-dot aliases and Windows device basenames, then case-folds the remaining identities. Binding targets are prefix-free and cannot conflict with reserved `FORGERAIL.md`; every template contains exactly one ordered adapter-owned marker boundary. A Host Adapter projects ForgeRail into a host; it is not ForgeRail Core or a second policy source.

## Capability Packs stay separate

Do not add a Capability Pack to project instructions simply because it is installed. Recommend one only when project evidence calls for that capability. Packs keep independent authentication, approval, validation, rollback, and lifecycle boundaries.

Cross-Workspace Orchestration is for genuine multi-owner, multi-repository, or multi-release coordination with safe dependency waves. It is not a reason to split an ordinary repository into artificial tasks. RelayPact can transport a bounded delegation and EchoPath can support recovery/context; neither is a ForgeRail runtime dependency.

## Completion and removal

A Lightweight Adoption is complete only when:

1. the applied file digest matches the approved plan;
2. supported-host discovery is verified in a new task or equivalent fresh check;
3. deviations are empty or explicitly accepted;
4. the receipt records exactly what changed and did not change.

Uninstalling the Plugin does not silently remove adopted instructions. Revise or remove managed blocks through another exact, reviewed plan so unrelated project content is preserved.

For normal use, begin with the [installation guide](installation.md) and stay at Plugin Only until a real project need appears.

## Repository-local Skill snapshots

Projects that already version local Skills may copy the five unmodified `skills/` trees from an exact, hash-verified npm archive into their existing Skill directory. Preserve LICENSE/NOTICE outside those trees; record the version/archive identity in the existing lock or onboarding record. Point the root instruction file to the local Core Skill, retain project rules, and remove the competing AGW activation only within approved adoption scope. Use existing snapshot/contract checks and verify a fresh session rooted at the project; explicit file loading is sufficient for this route.

This does not activate Pack state machinery or require copying all schemas/adapters. Rollback must include paired instruction files, lock/snapshot records, check scripts and tests, licensing, and adoption-specific navigation/generator edits. Review the fixed adoption diff and later adoption corrections; preserve unrelated later edits instead of resetting the repository.

## Project lifecycle distinction

The v1 binding-only workflow above remains supported. Explicit project snapshot adoption uses a separate [lifecycle contract](project-adoption.md), which may create bounded project installation metadata. It does not activate persisted governance. Published 0.1.4 retains its original behavior.
