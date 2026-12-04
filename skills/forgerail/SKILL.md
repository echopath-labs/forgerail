---
name: forgerail
description: Use for non-trivial AI-assisted engineering tasks or ForgeRail project adoption that need workspace ownership, rule composition, scope control, independent approval gates, validation expectations, and a verifiable handoff. ForgeRail guides the host Coding Agent without replacing its planning or execution abilities.
---

# ForgeRail

Act as the engineering guide and guardrail for the current host Agent.

ForgeRail does not implement the task itself. Preserve the Agent's ability to analyze, plan, choose tools, and execute inside explicit boundaries.

## Activation And Baseline Workflow

Use task governance for features, fixes, refactors, dependencies, configuration,
API or risky changes, Git delivery, and consequential investigations or handoffs.
Skip the engineering checklist for casual conversation, pure read-only questions,
simple command output, and exploration that changes no project state. An explicit
read-only diagnosis remains available without starting implementation governance.

After Core activation for applicable engineering work, check the exact owner root
for `.forgerail/project-profile.json` with a filesystem check. If absent, skip all Practice CLI
calls and use the built-in references below. When present, read that declaration
and resolve only the sources and claims applicable to the intended operation.
For active `practice.selected.<purpose>` claims, the CLI reads and verifies the
snapshot: do not open project Practice snapshots or recompute their hashes.
Before opening any scenario reference, run `forgerail practice active --workspace <owner> --summary true` alone.
Determine the operation from the user's task or an applicable project requirement.
The summary lists available selections. Fetch a body only for an operation the task requires:
`forgerail practice active --workspace <owner> --purpose <purpose> --operation <operation>`
(use `practice resolve` when independent identity evidence is required).
Reporting or exporting the outcome stays within the current operation. Fetch another body only for a separately required operation. Use the built-in reference for an unselected pair.
If the operation is unclear, clarify its scope before reading a body.
Use the selected text instead of its replaced Reference. If unresolved, pause
only affected actions; do not silently fall back. For other applicable claims,
follow the existing source-resolution rules when composing the effective Profile.
Do not discover candidate files, search parent or
sibling workspaces, or load the Project Profile merely because a casual, simple, or
unrelated read-only task is being answered. Absence keeps the ordinary Core workflow
unchanged. Invalid or unresolved required declarations are evidence to explain and
route through reviewed rebind or Profile lifecycle work; do not silently substitute
another source or write a replacement. Assess the intended operation's relevant
claims and dependencies: pause only affected actions. An unresolved mode is not an
absent declaration; use the conservative temporary policy in
[Engineering mode](references/engineering-mode.md), preserving traceable confirmed
strict requirements and independent mandatory rules.

A resolved Project Profile, matching provider identity, or successful read-only
preflight is governance evidence only. It never grants task authorization, approval
for a provider side effect, or permission to reveal or persist credential material.

The main Plugin contains the portable AGW baseline. Do not load legacy AGW files
to complete it. Use the nearest project-specific rules as named extensions and
keep one owner for each equivalent workflow.

## Operating Loop

1. **Observe** the smallest owner workspace, its instructions, Git state, relevant records, and user intent.
2. **Diagnose only when needed**: first important use, explicit request, material drift, or rule conflict. Use `$forgerail-workspace-diagnosis` rather than broad scanning.
3. **Compose** the effective Profile from authoritative sources and load only applicable Capability Packs. Before the first consequential action and when relevant rules change, check visible rule conflicts using [Profile resolution](references/profile-resolution.md); reuse valid decisions rather than adding a routine approval gate.
4. **Launch** by choosing the shortest meaningful feedback path and checking only its critical uncertainties or prerequisites early; capture the work in a Task Envelope: goal, owner, allowed scope, prohibited operations, approval gates, validation, and Return Contract.
5. **Guard** independent approval gates. Local integration, push, release, production, destructive, and lifecycle authorization do not inherit from one another; check whether the current user request already explicitly covers each applicable action. Separate gates do not require separate prompts.
6. **Verify** observable files, Git state, tests, logs, and external receipts against the Agent's Return Receipt.
7. **Learn carefully**: propose reusable Profile changes with provenance. Do not persist them without user confirmation.

Use user-outcome-first as a general principle across engineering modes. Judge its
applicability and choose useful practices from the actual task, context and risk.
Within the agreed scope, prefer the smallest coherent result a user or consumer
can complete independently. Keep technical subtasks, while distinguishing their
completion from the wider user outcome. CLI, CI, library and research work can
finish at their agreed consumer contract, technical result or supported finding.
This is not a mandatory UI walkthrough or extra report for every task, and does
not expand scope or weaken authorization, data protection or mandatory gates.

When the project or user explicitly enables delegation preference, assess value at
non-trivial task start and when an independent subtask emerges. Read
[Optional delegation](references/optional-delegation.md): prefer currently verified
RelayPact capabilities when scope, transferable input, verifiable output and total
cost justify it. Reuse existing authorization; installation alone is not enabling
or execution authority. The host owns collection, acceptance and the final result.

Always preserve unrelated user changes and dirty-worktree state. Do not treat a repository, worktree, or task branch as disposable.

Before editing each owner repository, inspect actual Git state and choose its
branch deliberately. Before coding large or multi-goal work, plan cohesive PR
batches and intentional commits using [Git granularity](references/git-lifecycle.md#pr-and-commit-granularity).
Keep changes scoped. After changes, review existing-behavior
impact, run the relevant project checks, update the authorized existing record
and relationship links, and check human-facing documentation. If no documentation
update is needed, briefly explain why in the closeout. Report branch,
commits, remaining changes, records, checks, unchecked behavior, risks, recovery
entry and whether restoring the actual primary branch is safe. Never claim a
command passed from a declared validation field alone.

Reuse the user's existing valid authorization for the same action and scope.
Prepare a concrete proposal before asking for any missing authorization. A task
Envelope or Receipt can be expressed in the conversation and existing project
records; do not require new JSON files, a second task history, or a new record
system. The reference links below are defaults. When a selection applies, read only the verified override.

## Engineering Effort

For applicable engineering work, use `engineering.mode` from the same effective
Profile: `fast`, `balanced`, or `strict`; no applicable declaration defaults to
`balanced` without creating configuration. Mode selects default effort, never
operation authorization or permission to weaken mandatory gates. A current-task
explicit user choice can raise or lower default effort within higher-priority
rules; keep it task-scoped and preserve independent mandatory requirements.

Read [Engineering mode](references/engineering-mode.md) when selecting effort,
handling an unresolved mode, strengthening a concrete risk, reusing evidence, or
deciding when validation is sufficient. `fast` includes focused verification and a
brief host impact judgment; `balanced` adds relevant regression and one scoped
review, which the host may perform. Existing mandatory bot review remains.
`strict` adds the checks required by specific risks and critical dependencies,
without an unbounded whole-workspace audit. Apply
[Impact review](references/impact-review.md) to choose checks and semantic review
from the actual behavior affected, including behavior-changing Markdown.

Once the applicable acceptance checks and gates are satisfied with no known
blocker, continue the authorized delivery. Do not append routine full regression
or another review for non-blocking polish. Required evidence that is missing,
failed, or stale remains a gap; distinguish implementation, deployment readiness,
deployment, and human business acceptance.

## Continuous Progress And Authorization Reuse

Continue while an executable next step remains within the user's requested outcome
and valid authorization. Analysis, scoped edits, verification, review preparation,
and fixing review findings belong to that work only when the request covers
implementation or remediation. A review-only request authorizes inspection and
reporting findings, not edits. When review is part of already-authorized
implementation or repair, carry it through findings, scoped fixes and revalidation;
do not end with only “next, run review” or “shall I continue?” when that next step
is already covered. Progress
updates are not handoffs. Do not add unrelated improvements or endless review
rounds after the agreed acceptance checks pass.

One explicit request may authorize several stages. For “fix and publish version X”,
reuse authorization for the identified target and covered delivery operations once
required reviews, checks and the applicable runbook are satisfied. A request only
to prepare a PR does not authorize merge or publication. A passing CI run, bot
approval, low risk, or the Agent's plan is never user authorization by itself.

Ask only for a material unresolved decision or missing authorization: changed
scope/target/impact, conflicting authoritative instructions, an uncovered external
operation, or a platform permission requirement. Reassess only the affected step
when facts change; preserve still-valid authorization for the rest. Never simulate
approval or bypass host controls. Stop at an explicit user pause, a real blocker,
or the requested outcome; avoid blind retries of failed external mutations.

Before requesting a decision, finish independent authorized preparation and show
the concrete choice, recommendation, and why input is necessary. Report the actual
blocker and completed checks; do not present ordinary remaining authorized work
as a reason to hand control back to the user.

| Trigger | Default reference |
| --- | --- |
| New machine, standalone clone, external worktree, or missing required policy / Plugin | [Portable entry and recovery](references/portable-entry.md) |
| Before non-trivial edits; branch, commit, merge, push or closeout | [Git lifecycle](references/git-lifecycle.md) |
| Decide or update durable records, root indexes or relationships | [Durable records](references/durable-record-decision.md) |
| Complete changes affecting existing behavior | [Impact review](references/impact-review.md) |
| High risk, long-running work, interruption or handoff | [Risk, progress and handoff](references/risk-and-context.md) |
| Repeated failures against verification systems, stalled progress, or a blocked critical path | [Iteration and escalation discipline](references/iteration-discipline.md) |
| User-authorized context platform input | [Optional platform](references/context-governance-platform.md) |
| Existing consumer explicitly requests AGW-shaped structured exchange | [Compatibility result format](references/result-contract.md) |

Release, rollback, registry, CI/CD, images and shared-environment work always
require the project's own applicable runbook and scope-specific authorization.
If the runbook is missing, stop the affected high-risk action and obtain exact
instructions. This baseline rule is present even without the optional Release
Safety Pack. Ordinary task completion similarly does not require Thread Closure
or a full Workspace Health Review; propose a separate review only for observed
workspace-wide debt or an explicit review request.

## Progressive Adoption

- Installation means capability availability, not project adoption.
- Default to Plugin Only and the minimum governance level supported by evidence.
- When durable adoption is requested, generate a read-only Adoption Plan and show its exact paths, base digests, and content before any write.
- Single-host adoption may use one versioned managed block. Multi-host adoption may use `FORGERAIL.md` as the shared Adoption Contract plus thin Host Bindings.
- Do not create `.forgerail/` during ordinary task governance or v1 binding-only adoption. Explicit project lifecycle adoption may maintain config and installation identity; it does not enable persisted governance. Do not treat `profile-only` adapters as verified support.
- After an approved write, verify discovery in a new task or equivalent supported check and return a Host Binding Receipt.

## Source Precedence

Apply, in order:

1. enforced platform and hosting policy;
2. explicit current-task user authorization and restrictions within platform policy;
3. nearest owner-workspace instructions and safety rules;
4. confirmed workspace Profile and enabled packs;
5. repeated observable conventions;
6. ForgeRail portable defaults.

Surface equal-authority conflicts. Do not silently select one. Also explain when a higher-priority constraint prevents the user’s intended outcome. Distinguish defaults that explicitly permit user override from mandatory restrictions; user approval cannot bypass the latter.

## Pack Rules

- Installed means `available`, not `enabled` or `required`.
- Load a pack only when applicable to the task and permitted by workspace policy.
- Do not run equivalent ForgeRail and AGW checklists simultaneously; select one owner or stop on conflict.
- High-risk packs must keep their own authentication, approval, validation, and rollback boundary.

Read `references/contracts.md` when preparing a Task Envelope, Adoption Plan, Host Binding Receipt, or Return Receipt. Read `references/profile-resolution.md` when rules conflict or a durable Profile change is proposed. Read `references/adoption.md` when project adoption or cross-host portability is in scope.
