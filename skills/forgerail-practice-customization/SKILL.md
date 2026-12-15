---
name: forgerail-practice-customization
description: Use when someone asks to view, create, edit, pin or withdraw engineering practices, Git prefixes, guidelines or ADR policies for a project.
---

Run commands in the intended project. Start with `forgerail practice overview`. Inspect official operations, effective revisions, branch prefixes, host binding and personal library. Report unresolved scopes. Both Studio and CLI use the same private Markdown library and project pins.

For a baseline, read `practice standard --id ID`. Use its revision as the base for `practice derive`. Preserve the safety and stopping conditions. For a new purpose such as design-system, use `practice create` with an ID, purpose, title, applicability and Markdown file. Use `practice inspect`, `edit --base` and `diff` to compare revisions. Git naming rules accept a naming JSON file. Keep business ADRs, domain models and change records in their project. The personal library stores the policy for writing them.

Preview `forgerail practice adopt --id ID --revision REV --operations OP1,OP2`. For removal preview `forgerail practice withdraw --purpose PURPOSE --operations OP1,OP2`. Show the person each affected operation, old and new text, revision, branch-prefix changes and any higher-priority rule. Wait for explicit confirmation of that preview. Only then repeat the same command with `--apply PLAN_DIGEST`. If the plan changes or only some operations succeed, inspect the project again and seek confirmation for the remaining changes. Never manually write project profiles or snapshots. Verify the result with overview. Consult the installed docs/practices.md for flags and examples.
