---
name: workspace-health-review
description: Use for periodic or requested workspace health reviews focused on durable records, agent instructions, skills, rules, ownership, multi-line Git topology, version boundaries, end-to-end consumer gaps, stale context, context drift, context debt, and recovery risks. Use before large refactors, releases, onboarding, or cleanup. Do not use for implementation or release execution.
---

# Workspace Health Review

Review whether the workspace remains maintainable, recoverable, and safe for Agents.

This is the first built-in ForgeRail Capability Pack and preserves the established `workspace-health-review` identity. It remains independently invokable and defaults to Analyze First.

## Boundaries

- Analyze First means read-only inspection and a report. Do not modify files,
  delete rules, implement features, execute releases, archive records, rewrite
  Skills, or change Agent instructions without approval for that action and scope.
  Reuse valid existing approval; a review request alone does not authorize repairs.
- Never overwrite, clean, reset, or discard unrelated user changes or dirty
  worktrees. When authorized convergence is later requested, isolate work in a
  clean official worktree and preserve existing dirty directories until explicitly
  approved for archival or cleanup.
- Follow the smallest owner workspace and distinguish project extensions from portable findings.
- Do not require ForgeRail Core to be invoked first.
- Do not start a full review merely because Core is active. Keep health separate
  from implementation, release execution and task-level completion.
- Default to standalone repository evidence. Load
  [optional platform guidance](references/context-governance-platform.md) only
  when the user has enabled that source. Unavailable history stays unavailable.
- Never initialize a record system during a review. Respect project extensions,
  label their findings separately, and surface material conflicts.
- Read the smallest relevant evidence set. Do not bulk-read archives, generated
  files, dependencies, private data or unrelated child repositories. If an
  excluded source becomes necessary, identify the specific scope and reason first.
- Security, read-only, dirty-worktree preservation, and external-action
  authorization boundaries above cannot be relaxed by any custom Practice text.

## Single-Source Practice Override

Before loading the built-in health reference below, check the exact owner root
for `.forgerail/project-profile.json`. If that active declaration contains a
`practice.selected.workspace-health` claim, run
`forgerail practice active --workspace <owner> --purpose workspace-health --operation <operation>`
for the intended operation (normally `workspace.health-review`). Clarify ambiguous scope first.
Use `practice resolve` when independent workspace identity evidence is required. When it returns `selected`, follow its verified guidance in place of
the built-in `references/health-review.md` rather than loading both sources
together. If the selected practice source is missing, drifted, or conflicting,
report `unresolved` for that override and do not silently fall back to the
built-in default. When absent or `unselected`, use the built-in reference below.

## Review

1. Map workspace, physical worktree/Git topology, and child ownership boundaries.
2. Inventory existing Agent entries, record systems, Skills, docs, rules, version/release lines, and recovery surfaces.
3. Review durable-record health, instruction duplication, default context load, ownership, recovery, multi-line topology and version-boundary drift, end-to-end consumer loop gaps, rule-extraction fidelity, and debt.
4. Use categorical status: `Healthy`, `Watch`, `Risky`, or `Critical`. Use a number only with an explained method and evidence.
5. Return path-based P0/P1/P2 findings and separate observations from proposed modifications.
6. Recommend ForgeRail Profile, Practice, or pack changes only as candidates requiring confirmation; keep read-only assessment strictly separate from any later authorized non-destructive convergence.

Read [health signals](references/health-review.md) (unless superseded by a
verified `workspace-health` Practice above) for detailed review areas, AI
anti-pattern guardrails, and the non-destructive convergence protocol, and read
[the report template](references/report-template.md) when producing the review.
The report must cover inventory, durable records, instructions, Skill load,
ownership, recovery and root indexes, multi-line topology/version integrity,
consumer-loop and rule-fidelity checks where applicable, lifecycle, drift, debt,
prioritized path-based evidence, proposed actions and next review. A numeric
score is optional and needs its method and evidence.

Read [the result contract](references/result-contract.md) only for an explicitly
requested machine-readable report or approved structured exchange. Keep the
human-readable report as the default. Identify the actual ForgeRail provider;
do not imply the legacy AGW Plugin executed. Use the host-discovered namespaced
Skill identity if another Plugin or project has the same short name.
