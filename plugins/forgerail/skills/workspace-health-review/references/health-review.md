# Workspace Health Review Reference

Use this reference to perform a workspace-level governance health review (and, only after explicit user approval, a non-destructive convergence pass).

The goal is not to collect every document. The goal is to identify whether a human or agent can safely understand, verify, change, and resume work in the workspace without silent drift, broken consumer loops, or version-line regressions.

## Review Areas

### 1. Workspace Boundary

Check whether the repository or workspace boundary is clear.

Look for:

- `.git/`, worktree boundaries, or nested repositories;
- `AGENTS.md`, `CLAUDE.md`, `.cursor/rules`, `.github/copilot-instructions.md`, or similar agent entries;
- package, service, app, library, plugin, build, CI, or deployment boundaries;
- child workspaces that should own their own instructions or durable records.

Flag risks when:

- the root workspace appears to own details that belong to a child workspace;
- child workspaces have independent build/release behavior but no local agent entry;
- instructions tell agents to read broad parent context before finding the smallest owner.

### 2. Durable Record Health

Review the durable record systems already present. These may include OpenSpec, ADRs, issues, design docs, runbooks, project notes, release notes, or decision records.

Flag risks when:

- important decisions are only in chat history;
- active records have no owner, next step, or status;
- completed records remain active without reason;
- records duplicate each other without references;
- records cannot be used as recovery entry points;
- stale records contradict current code or instructions.

Do not introduce a new durable record system without user approval.

### 3. Agent Instruction Health

Review agent-facing instructions.

Common files include:

- `AGENTS.md`
- `CLAUDE.md`
- `.cursor/rules`
- `.github/copilot-instructions.md`
- `.codex/skills`
- project-specific prompts or playbooks

Flag risks when:

- instructions are too long for routine startup;
- the same rules appear in several files and can drift;
- rules mix general workflow, release safety, project facts, and task-specific history;
- instructions tell agents to mutate durable memory without human approval;
- private or environment-specific operations are described without safety gates.

### 4. Skill And Rule Load

Estimate whether the workspace loads too many rules or skills by default.

Flag risks when:

- many skills are globally active when only a few are relevant;
- project-specific skills are installed globally;
- large references are loaded for casual or read-only tasks;
- rules are not scoped by task type, workspace, or risk level;
- obsolete skills remain available and compete with newer rules.

### 5. Ownership And Recovery Health

Review whether future humans or agents can resume work.

Healthy workspaces usually answer:

- Which workspace owns this behavior?
- Where is the authoritative durable record?
- What is the first file to read?
- Which keywords recover the context?
- What is the next step?
- Which records are active, archived, deprecated, or disposable?

Flag risks when:

- ownership is unclear;
- recovery requires reading many unrelated documents;
- active work has no next step;
- important records have no stable entry point;
- archived or deprecated context still appears as active.

For multi-workspace trees, check whether cross-workspace context has a root
index instead of being duplicated into broad parent docs.

A healthy root index points to child-owned authoritative records and usually
includes:

- owner workspace;
- authoritative record path, such as an OpenSpec change/spec, ADR, issue, doc,
  or runbook;
- first recovery entry;
- fallback search keywords;
- related workspaces;
- current status or lifecycle;
- last verification point.

Flag risks when:

- the root workspace stores detailed child-workspace investigation evidence;
- child OpenSpec, ADR, issue, or doc records contain details but no root index
  points to them;
- root index paths still point to archived or moved active changes;
- root index entries have no fallback keywords or last verification point;
- recovery would require reading broad parent history instead of one child
  authoritative record plus a small index.

### 6. Context Drift And Context Debt

Context drift means instructions, docs, records, and code no longer agree.

Context debt means accumulated context makes future work slower, riskier, or more expensive.

Examples:

- old decisions still appear authoritative;
- root docs duplicate child docs;
- multiple rules describe different branch or release behavior;
- stale active changes remain after completion;
- onboarding requires reading too many files before doing safe work.

### 7. Multi-Line Git Topology And Version-Line Integrity

Do not rely solely on `git status` in the main checkout. Inspect the real physical topology and release lines:

- Compare `git worktree list --porcelain` against every physical subdirectory under `.worktrees/` (or the repository's worktree container).
- Flag **nested independent clones** (a subdirectory whose `.git` is a directory rather than a worktree pointer file, or whose `origin` chains to a local parent checkout), **stray non-Git artifact/trial directories** mixed into `.worktrees/`, and stale `prunable` worktree registrations.
- Check whether the primary checkout is sitting on a stale feature branch behind `origin/main`, and check recent file `mtime` across active worktrees so active work is not missed.
- Compare private `main`, independent release branches, public projections/mirrors, and published versions. Flag **version-line inversions**: for example, a P0/P1 security or privacy fix remaining uncommitted or unmerged in a side worktree while `main` keeps the old version number and merges next-version features or raised runtime requirements.
- For every dirty worktree, build an explicit **unique-asset inventory** separating already-merged leftovers from unique uncommitted code, docs, or evidence before proposing any cleanup.

### 8. End-to-End Consumer Loop And Rule-Extraction Fidelity

When the workspace ships Agent-facing capabilities, CLI tools, rules, or summarized playbooks, verify real consumption instead of trusting unit tests or pre-wired fixtures alone:

- **Trace five consumer breakpoints**:
  1. *Natural discovery*: Does the normal entry (`SKILL.md`, `AGENTS.md`, or consumer entrypoint) route to the capability without the user naming internal commands?
  2. *Invocation friction*: Does task-side usage require pre-creating synthetic identity files, long flag chains, or non-obvious arguments?
  3. *Single-source override*: When a project customizes a default rule or scenario, is there a clear short-circuit so old and new guidance do not enter context together and fight?
  4. *Verification honesty*: Separate deterministic checks from prose guidance, and distinguish configured, read, executed, and verified states.
  5. *Startup context budget*: Prefer a compact summary/index on startup and load full guidance only when triggered.
- **Check management vs consumer balance**: Flag premature heavy infrastructure (databases, desktop GUIs, multi-language polish) built before the core consumer loop passes an unprompted blind test.
- **Audit summarized or translated AI rules against their authoritative source**: Verify that compression did not sand off sharp negative constraints (stopping conditions, anti-overengineering brakes, prohibitions on inferring end-to-end success from isolated components, anti-log-dumping hygiene, prohibitions on preparatory busywork to avoid blockers, and formatting-as-semantics warnings).
- **Spot-check critical code edges and real test runs**: Inspect error/override/rollback branches and run representative checks to observe actual runtime behavior, skips, and execution time.

## Non-Destructive Isolation Convergence Protocol (Only After Explicit Approval)

Apply this protocol **only after** the read-only review is reported and the user explicitly authorizes convergence:

1. **Freeze dirty states without data loss**: Keep existing dirty directories intact and publish a per-directory disposition table for unique uncommitted assets before touching anything.
2. **Start from one clean official worktree**: Run `git fetch --prune`, prune only broken metadata (`git worktree prune`), and create a single clean convergence branch via `git worktree add` from the verified primary baseline; verify local Git author/committer identity.
3. **Deliver cohesive batches by risk**:
   - Batch 1: Backport missing P0/P1 security, privacy, or integrity fixes first.
   - Batch 2: Fix concrete code defects and close consumer-loop friction or single-source override gaps.
   - Batch 3: Record review findings, unique-asset inventories, and restored AI anti-pattern guardrails.
   - Batch 4: Codify recurrence prevention (read-only hygiene checks, unprompted blind-test harnesses, concise `AGENTS.md` guardrails, and a clear next-turn handoff brief).
4. **Respect acceptance gates without shortcutting**: If a change invalidates a release-pinned runtime acceptance hash (such as a fresh-session Core digest), do not blindly refresh the hash; isolate the change as a reviewable patch plus blind-test harness so the convergence branch stays green until real acceptance runs.
5. **Keep external authorizations separate**: Report commits, executed checks, unchecked scope, and recovery entry; list push, PR, merge, release, publish, and old-directory deletion as explicit actions awaiting separate approval.

## Anti-Pattern Guardrails And Stopping Conditions (AI Guardrails)

- **Do not treat a clean main checkout or green unit tests as workspace health**: Hidden nested clones, unmerged security fixes, and broken consumer discovery often live outside the main branch.
- **Do not claim natural Agent compliance from prompted or pre-wired fixtures**: A test whose prompt or `AGENTS.md` feeds internal commands or custom rules proves tool execution only, not natural discovery or adherence.
- **Do not paper over a broken consumer loop by adding management or UI features**: Freeze GUI/storage expansion until the core consumer loop passes an unprompted blind test.
- **Do not overwrite, stash, or delete pre-existing dirty worktrees to force cleanliness**: Inventory unique assets first and wait for explicit cleanup authorization.
- **Do not expand a read-only review into edits, commits, pushes, or releases**: Stop after reporting evidence and proposed actions unless implementation or convergence is explicitly authorized.
- **Stop at sufficient evidence**: Once findings are grounded in concrete paths/checks (or authorized convergence batches pass validation and handoff artifacts are recorded), stop without launching unbounded audits or unrelated refactors.

## Scoring Guidance

Default to a categorical status: `Healthy`, `Watch`, `Risky`, or `Critical`.
Use that status as the primary communication surface.

A numeric score is optional. Include one only when the report also shows the
method, evaluated signals, and evidence supporting the result. Never invent a
precise score merely to fill a template.

When a numeric score is useful, use it as a communication tool, not as fake
precision.

Suggested scale:

- `85-100`: Healthy. Minor cleanup only.
- `65-84`: Watch. Some debt or unclear ownership exists.
- `40-64`: Risky. Recovery or safe agent work is likely degraded.
- `0-39`: Critical. Governance is unclear enough to block safe scaling.

Always explain the score with concrete evidence.

## Recommendation Levels

- `P0`: Must address before high-risk work, release, or large refactor.
- `P1`: Should address soon to reduce recovery cost or agent error.
- `P2`: Useful cleanup or documentation improvement.

Separate observations from proposed modifications. If a recommendation changes files, label it as requiring approval.

## Additional ForgeRail Signals And Routing

Also report these as recurring Health signals when bounded evidence exists:

- stale or unclaimed worktrees and worktrees whose recovery owner is unknown;
- active specification records that conflict with delivered behavior or remain active after completion;
- stale governance links, superseded ADR references, and generated artifacts that drift from their declared source;
- declared CI topology that differs from provider-observed topology, while keeping unavailable provider evidence unavailable;
- compatibility, test, or abstraction growth whose current consumer and recovery value are unclear;
- runner qualification evidence made stale by a relevant configuration or trust-boundary change.

Health observes recurring drift, debt, orphaning, and recovery cost. It does not
discover the workspace from scratch, mint authority, evaluate a protected
transition, or decide that an implementation layer is redundant. Route those
questions to Workspace Diagnosis, ForgeRail Core, or an explicitly invoked
architecture convergence audit respectively.

Prefer categorical status. Recommendations are:

- `P0`: blocks high-risk work or safe recovery;
- `P1`: should be corrected soon;
- `P2`: useful cleanup.

Every proposed modification must name its target and state that approval is required.
