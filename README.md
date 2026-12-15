# ForgeRail v0.3.0

Visual Workbench for Customizing Coding Agent Engineering Constraints, Guidelines & ADR Policies — Built on 9 Official Engineering Baselines, Extensible with Team Purposes, and Routed per Project & Operation.

Open Studio to edit visually, or tell Codex or Cursor “Use `$forgerail-practice-customization` to show the project overview and preview our ADR policy for the selected operations.” Both workflows use the same Markdown library and project pins for editing, batch adoption and withdrawal.

![ForgeRail Studio · Project overview](assets/studio-overview.png)

[简体中文](README.zh-CN.md)

## Why ForgeRail?

Handwritten AGENTS.md and CLAUDE.md files leave teams reconciling copies of the same rule. A static template gives every project the same starting point, even when their branch policies or ADR requirements differ. In Studio, derive a guide, inspect its diff and pin that revision to the operations that use it. Start a blank team practice for topics such as design systems.

## Quickstart

Run in your project directory:

```sh
npm install --global @echopath-labs/forgerail@0.3.0
forgerail studio
```

From a project chat, try “Use $forgerail-practice-customization to inspect the overview and preview our branch prefixes and ADR policy by operation. Wait for my approval before applying.”

Connect a project and personal library in the local Web workbench. Run `forgerail init --workspace .` to preview project adoption. Review the file changes and confirm before running `forgerail init --workspace . --apply <planSha256>` with the digest from the preview. Run `forgerail doctor --workspace .` to inspect the binding. Using an explicit Skill does not require a project-local package.json, node_modules or .forgerail/. After host setup, ask “Use $forgerail to review the scope and verification for this change.”

[Electron Studio](https://github.com/echopath-labs/forgerail/blob/main/studio/README.md)

## Nine official engineering baselines

| Baseline | Source | Example operation |
| --- | --- | --- |
| ForgeRail Git Flow | Core | `git.branch.create` |
| Durable Record Decisions | Core | `record.decide` |
| Existing-Behavior Impact Review | Core | `behavior.impact-review` |
| Iteration And Escalation Discipline | Core | `verification.iterate` |
| Engineering Mode And Effort Selection | Core | `engineering.mode` |
| Risk And Context Discipline | Core | `risk.handoff` |
| Optional Delegation Assessment | Core | `delegation.assess` |
| Workspace Health And Convergence | Pack | `workspace.health-review` |
| Architecture Convergence And Paradigm Audit | Pack | `architecture.audit` |

Adopted team purposes appear separately and can be queried by operation.

## Skills

| Skill | Use it when | Default effect |
| --- | --- | --- |
| `$forgerail` | Starting or governing a non-trivial engineering task | Guidance, scope, approval, and verification boundaries |
| `$forgerail-workspace-diagnosis` | You need a bounded picture of the current workspace | Read-only diagnosis that follows existing habits first |
| `$workspace-health-review` | You want to review recovery, ownership, and governance debt | Independent read-only health review |
| `$forgerail-practice-customization` | Customize guidelines and ADR policies in natural language | Preview, confirm and pin or withdraw |
| `$architecture-convergence-audit` | You need ownership, engineering paradigm or bounded drift assessment | Independent read-only ownership and minimal-boundary audit |

## Verification & Support Matrix

Playwright covers revision editing, batch adoption and withdrawal in Web and Electron Studio. Shared Core evidence for Cursor IDE covers the default, customized and read-only samples from 2026-12-02. Native Plugin activation remains unverified. See the host-specific evidence for other routes.

[Host support](docs/adoption.md) · [Installation](docs/installation.md) · [Release 0.3.0](docs/release-0.3.0.md) · [License](LICENSE)
