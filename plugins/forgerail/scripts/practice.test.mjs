import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  mkdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const cli = fileURLToPath(new URL("./forgerail.mjs", import.meta.url));
function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "fr-practice-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const library = join(base, "private");
  function invoke(command, options = {}, valid = true) {
    const args = command.split(" ").concat(Object.entries(options).flatMap(([k, v]) => ["--" + k, v]));
    const r = spawnSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
      env: { ...process.env, DO_NOT_TRACK: "1" },
    });
    assert.equal(r.status, valid ? 0 : 1, r.stdout + r.stderr);
    return JSON.parse(r.stdout);
  }
  function file(name, text) {
    const path = join(base, name);
    writeFileSync(path, typeof text === "string" ? text : JSON.stringify(text));
    return path;
  }
  function owner(name) {
    const workspace = join(base, name);
    mkdirSync(workspace);
    const identity = {
      schemaVersion: "1.0",
      workspaceIdentityId: "workspace:" + name,
      canonicalRootLocator: workspace,
      boundaryClaims: [
        {
          providerId: "git",
          kind: "repository",
          identity: "repository:" + name,
          observedAt: "2026-01-01T00:00:00Z",
        },
      ],
      observedAt: "2026-01-01T00:00:00Z",
    };
    return { workspace, "workspace-identity": file(name + "-identity.json", identity) };
  }
  function apply(action, options) {
    const preview = invoke("practice " + action, options);
    return invoke("practice " + action, { ...options, apply: preview.planDigest });
  }
  return { base, library, file, owner, invoke, apply };
}

test("original guidance is pinned, isolated by operation and owner, and retractable", (t) => {
  const { base, library, file, owner, invoke, apply } = fixture(t);
  const a = owner("alpha"),
    b = owner("bravo");
  const scope = { ...a, operation: "feature.change" };
  const id = "local.feature-spec";
  const options = {
    library,
    id,
    purpose: "feature-spec",
    title: "Feature specifications",
    applicability: "Functional changes",
    file: file("guide.md", "Use the accepted feature specification."),
  };
  const first = invoke("practice import", options);
  const selection = { ...scope, library, id, revision: first.revision };
  const preview = invoke("practice adopt", selection);
  invoke("practice adopt", { ...selection, ...b, apply: preview.planDigest }, false);
  const receipt = apply("adopt", selection);
  const improved = invoke("practice edit", {
    id,
    library,
    base: first.revision,
    file: file("draft.md", "PRIVATE-DRAFT-SENTINEL"),
  });
  invoke("practice edit", { id, library, base: first.revision, title: "stale" }, false);
  assert.equal(invoke("practice inspect", { library, id }).revision, improved.revision);
  assert.ok(
    invoke("practice diff", { library, id, base: first.revision, revision: improved.revision }).changes
      .markdown
  );
  assert.equal(invoke("practice resolve", { ...scope, operation: "docs.read" }).status, "unselected");
  assert.equal(invoke("practice resolve", { ...scope, ...b }).status, "unselected");
  const denied = invoke("practice resolve", { ...scope, id: "unknown" }, false);
  assert.ok(!JSON.stringify(denied).includes(improved.revision));
  rmSync(library, { recursive: true });
  const effective = invoke("practice resolve", scope);
  assert.equal(effective.practices[0].revision, first.revision);
  assert.ok(!JSON.stringify(effective).includes("PRIVATE-DRAFT-SENTINEL"));
  const snapshot = join(a.workspace, preview.snapshot.path);
  writeFileSync(snapshot, "PRIVATE-DRAFT-SENTINEL");
  const bad = invoke("practice resolve", scope, false);
  assert.equal(bad.status, "unresolved");
  assert.equal(bad.reason, "source-drift");
  assert.equal(bad.declaredRevision, first.revision);
  assert.ok(!JSON.stringify(bad).includes("SENTINEL"));
  rmSync(snapshot);
  assert.equal(invoke("practice resolve", scope, false).reason, "source-missing");
  writeFileSync(snapshot, preview.snapshot.text);
  apply("withdraw", {
    ...scope,
    purpose: options.purpose,
    "creation-receipt": file("receipt.json", receipt),
  });
  assert.equal(invoke("practice resolve", scope).status, "unselected");
  symlinkSync(base, library);
  invoke("practice create", options, false);
});

test("task Skill lookups select only the intended operation under a shared purpose", (t) => {
  const { library, file, owner, invoke, apply } = fixture(t);
  const project = owner("scoped");
  const routes = [
    ["forgerail", "impact-review"],
    ["workspace-health-review", "workspace-health"],
    ["architecture-convergence-audit", "architecture-audit"],
  ];
  for (const [skill, purpose] of routes) {
    const skillText = readFileSync(new URL(`../skills/${skill}/SKILL.md`, import.meta.url), "utf8");
    const route = skillText.match(/`forgerail practice active --workspace <owner> --purpose ([^`]+)`/);
    assert.ok(route, skill);
    const tokens = route[1].trim().split(/\s+/);
    assert.deepEqual(tokens, [skill === "forgerail" ? "<purpose>" : purpose, "--operation", "<operation>"]);
    const lookup = operation => invoke("practice active", { workspace: project.workspace, purpose, operation });
    const parent = "standard." + purpose;
    const base = invoke("practice standard", { id: parent }).revision;
    for (const operation of ["change.alpha", "change.bravo"]) {
      assert.equal(lookup(operation).status, "unselected");
      const id = `team.${purpose}.${operation}`;
      const revision = invoke("practice derive", {
        library, id, parent, base, file: file(id + ".md", operation),
      }).revision;
      apply("adopt", { ...project, operation, library, id, revision });
    }
    for (const operation of ["change.alpha", "change.bravo"]) {
      const result = lookup(operation);
      assert.equal(result.status, "selected");
      assert.deepEqual(result.practices.map(item => item.content.markdown), [operation]);
    }
  }
});

test("Git Flow variants feed the native before and after branch check", (t) => {
  const { library, file, owner, invoke, apply } = fixture(t);
  const standard = invoke("practice standard");
  for (const [name, prefix, other] of [
    ["alpha", "feat/", "feature/"],
    ["bravo", "feature/", "feat/"],
  ]) {
    const { workspace, ...identity } = owner(name);
    function git(...args) {
      const r = spawnSync("git", ["-C", workspace, ...args], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
    }
    git("init", "-q", "-b", "main");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "fixture"
    );
    const scope = { workspace, ...identity, operation: "git.branch.create" };
    const naming = { prefixes: { ...standard.content.naming.prefixes, feature: [prefix] } };
    const id = "local." + name;
    const record = invoke("practice derive", {
      library,
      id,
      parent: standard.content.id,
      base: standard.revision,
      naming: file(name + "-naming.json", naming),
      file: file(name + ".md", "Use the selected project branch policy."),
    });
    const opts = { ...scope, id, library, revision: record.revision };
    const review = invoke("practice adopt", opts);
    assert.deepEqual(review.changes[0].namingBefore, standard.content.naming);
    assert.deepEqual(review.changes[0].namingAfter, naming);
    invoke("practice adopt", {...opts, apply:review.planDigest});
    assert.deepEqual(invoke("practice resolve", scope).practices[0].content.naming, naming);
    const activeGitFlow = invoke("practice active", { workspace, purpose: "git-flow" });
    assert.equal(activeGitFlow.status, "selected");
    assert.equal(activeGitFlow.practices[0].overrideMode, "replace-reference");
    assert.equal(activeGitFlow.practices[0].replacesReference, "references/git-lifecycle.md");
    assert.deepEqual(activeGitFlow.practices[0].content.naming, naming);
    const options = {
      ...scope,
      target: "repository:" + name,
      phase: "before",
      "task-type": "feature",
      intent: "create",
      checkout: "true",
    };
    const before = invoke("branch-check", { ...options, branch: prefix + "check" });
    invoke("branch-check", { ...options, branch: other + "check" }, false);
    git("switch", "-qc", prefix + "check");
    const after = invoke("branch-check", {
      ...options,
      branch: prefix + "check",
      phase: "after",
      before: file(name + "-before.json", before),
    });
    assert.equal(after.valid, true);
  }
});

test("upgrades and scoped withdrawal preserve the other selection and independent revisions", (t) => {
  const { library, file, owner, invoke, apply } = fixture(t);
  const project = owner("delta");
  const scope = { ...project, operation: "feature.change" };
  const other = { ...project, operation: "spec.review" };
  const opts = {
    library,
    id: "local.spec",
    purpose: "feature-spec",
    title: "Spec",
    applicability: "Feature changes",
  };
  invoke("practice import", { ...opts, file: file("guide.json", { command: "ignored" }) }, false);
  const first = invoke("practice create", { ...opts, file: file("guide.md", "use v1") });
  const install = (scope, r) => apply("adopt", { ...scope, library, id: opts.id, revision: r });
  const created = install(scope, first.revision);
  install(other, first.revision);
  const next = invoke("practice edit", {
    library,
    id: opts.id,
    base: first.revision,
    file: file("new.md", "use v2"),
  });
  install(scope, next.revision);
  assert.equal(invoke("practice resolve", other).practices[0].revision, first.revision);
  assert.equal(invoke("practice resolve", scope).practices[0].revision, next.revision);
  apply("withdraw", { ...other, purpose: opts.purpose });
  assert.equal(invoke("practice resolve", other).status, "unselected");
  invoke("practice withdraw", { ...scope, purpose: opts.purpose }, false);
  apply("withdraw", { ...scope, purpose: opts.purpose, "creation-receipt": file("receipt.json", created) });
  assert.equal(invoke("practice inspect", { library, id: opts.id }).revision, next.revision);
});

test("applicable owner constraints outrank conflicting practice values; equal authority is explicit", (t) => {
  const { owner, invoke, apply } = fixture(t);
  const p = owner("omega"),
    scope = { ...p, operation: "git.branch.create" };
  const std = invoke("practice standard");
  const adopted = apply("adopt", { ...scope, id: std.content.id, revision: std.revision });
  assert.ok(adopted.creationReceipt);
  const profilePath = join(p.workspace, ".forgerail/project-profile.json");
  const profile = JSON.parse(readFileSync(profilePath));
  const naming = { prefixes: { ...std.content.naming.prefixes, feature: ["owner/"] } };
  const body = JSON.stringify({ naming });
  writeFileSync(join(p.workspace, "owner-rule.json"), body);
  profile.sources.push({
    sourceId: "source:owner",
    sourceKind: "ownership",
    locator: "owner-rule.json",
    requiredness: "required",
    expectedSha256: createHash("sha256").update(body).digest("hex"),
  });
  profile.claims.push({
    claimId: "claim:owner",
    sourceId: "source:owner",
    ruleKey: "git.branch.naming",
    operationIds: [scope.operation],
    sourcePointer: { kind: "json-pointer", pointer: "/naming" },
    normalizedValue: naming,
  });
  writeFileSync(profilePath, JSON.stringify(profile));
  const preview = invoke("practice adopt", { ...scope, id: std.content.id, revision: std.revision });
  assert.deepEqual(preview.higherPriorityNaming.prefixes, naming.prefixes);
  const withdrawal = invoke("practice withdraw", {...scope, purpose:"git-flow"});
  for (const plan of [preview, withdrawal]) {
    assert.deepEqual(plan.changes[0].namingBefore, naming);
    assert.deepEqual(plan.changes[0].namingAfter, naming);
    assert.deepEqual(plan.changes[0].higherPriorityNaming.sources, ["source:owner"]);
  }
  const effective = invoke("practice resolve", scope).practices[0];
  assert.equal(effective.status, "naming-overridden");
  assert.deepEqual(effective.effectiveNaming, naming);
  assert.equal(effective.content.markdown, std.content.markdown);
  assert.equal(effective.replacesReference, "references/git-lifecycle.md");
  assert.equal(effective.overrideMode, "replace-reference");
  profile.sources.at(-1).sourceKind = "structured-profile";
  writeFileSync(profilePath, JSON.stringify(profile));
  assert.equal(invoke("practice resolve", scope, false).reason, "rule-conflict");
  const removal = invoke("practice withdraw", {...scope, purpose:"git-flow"});
  assert.equal(removal.changes[0].before, std.content.markdown);
  assert.equal(removal.changes[0].namingBefore, null);
  assert.deepEqual(removal.changes[0].namingAfter, naming);
  invoke("practice withdraw", {...scope, purpose:"git-flow", apply:removal.planDigest});
  const summary = invoke("practice overview", {workspace:p.workspace});
  assert.deepEqual(summary.active.branchPrefixes[scope.operation], naming.prefixes);
});

test("official scenarios expose single-source overrides via lightweight active lookup and remain retractable after upgrade", (t) => {
  const { library, file, owner, invoke, apply } = fixture(t);
  const standards = invoke("practice standards");
  assert.deepEqual(
    standards.map((entry) => entry.id),
    [
      "standard.git-flow",
      "standard.durable-record",
      "standard.impact-review",
      "standard.iteration-discipline",
      "standard.engineering-mode",
      "standard.risk-and-context",
      "standard.optional-delegation",
      "standard.workspace-health",
      "standard.architecture-audit",
    ]
  );
  for (const entry of standards) {
    assert.ok(entry.displayNameZh && entry.summaryZh);
    assert.ok(Array.isArray(entry.customizableZh) && entry.customizableZh.length > 0);
    assert.ok(Array.isArray(entry.guardrailsZh) && entry.guardrailsZh.length > 0);
    assert.ok(["core", "pack"].includes(entry.category));
  }
  const officialHealth = invoke("practice standard", { id: "standard.workspace-health" });
  assert.equal(officialHealth.content.purpose, "workspace-health");
  assert.match(officialHealth.content.markdown, /Multi-Line Git Topology And Version-Line Integrity/);
  assert.match(officialHealth.content.markdown, /Anti-Pattern Guardrails And Stopping Conditions/);

  const officialImpact = invoke("practice standard", { id: "standard.impact-review" });
  assert.equal(officialImpact.content.purpose, "impact-review");

  const project = owner("gamma");
  const unadopted = invoke("practice active", { workspace: project.workspace, purpose: "impact-review" });
  assert.equal(unadopted.status, "unselected");
  assert.equal(unadopted.identityVerification, "declared-profile-local");

  const customV1 = invoke("practice derive", {
    library,
    id: "team.impact-review",
    parent: "standard.impact-review",
    base: officialImpact.revision,
    file: file("impact-v1.md", "Always run the project consumer regression entrypoint first."),
  });
  const scope = { ...project, operation: "behavior.impact-review" };
  const created = apply("adopt", {
    ...scope,
    library,
    id: "team.impact-review",
    revision: customV1.revision,
  });
  assert.ok(created.creationReceipt);

  // Agent can check active overrides cheaply with --summary true, then fetch one purpose on trigger.
  const summaryV1 = invoke("practice active", { workspace: project.workspace, summary: "true" });
  assert.equal(summaryV1.status, "selected");
  assert.equal(summaryV1.summaryOnly, true);
  assert.equal(summaryV1.practices.length, 1);
  assert.equal(summaryV1.practices[0].purpose, "impact-review");
  assert.equal(summaryV1.practices[0].replacesReference, "references/impact-review.md");
  assert.equal(summaryV1.practices[0].content, undefined);

  // Agent can read the active override without pre-creating a workspace-identity file.
  const activeV1 = invoke("practice active", { workspace: project.workspace, purpose: "impact-review" });
  assert.equal(activeV1.status, "selected");
  assert.equal(activeV1.practices.length, 1);
  assert.equal(activeV1.practices[0].revision, customV1.revision);
  assert.equal(activeV1.practices[0].overrideMode, "replace-reference");
  assert.equal(activeV1.practices[0].replacesReference, "references/impact-review.md");
  assert.match(activeV1.practices[0].content.markdown, /consumer regression entrypoint/);

  // Upgrade to v2, then withdraw the final Practice-managed Profile using the original creationReceipt.
  const customV2 = invoke("practice edit", {
    library,
    id: "team.impact-review",
    base: customV1.revision,
    file: file("impact-v2.md", "Run consumer regression and verify exit code."),
  });
  apply("adopt", {
    ...scope,
    library,
    id: "team.impact-review",
    revision: customV2.revision,
  });
  const activeV2 = invoke("practice active", { workspace: project.workspace, purpose: "impact-review" });
  assert.equal(activeV2.practices[0].revision, customV2.revision);

  // Tampered snapshot must fail unresolved instead of falling back silently.
  const snapshotPath = join(project.workspace, activeV2.practices[0].source);
  const originalSnapshot = readFileSync(snapshotPath, "utf8");
  writeFileSync(snapshotPath, "TAMPERED");
  const drifted = invoke("practice active", { workspace: project.workspace, purpose: "impact-review" }, false);
  assert.equal(drifted.status, "unresolved");
  assert.equal(drifted.reason, "source-drift");
  writeFileSync(snapshotPath, originalSnapshot);

  apply("withdraw", {
    ...scope,
    purpose: "impact-review",
    "creation-receipt": file("gamma-receipt.json", created),
  });
  assert.equal(
    invoke("practice active", { workspace: project.workspace, purpose: "impact-review" }).status,
    "unselected"
  );

  // Also verify standard.workspace-health derivation and single-source override metadata.
  const customHealth = invoke("practice derive", {
    library,
    id: "team.workspace-health",
    parent: "standard.workspace-health",
    base: officialHealth.revision,
    file: file("health-custom.md", "Check freeze tag and keep read-only boundaries."),
  });
  const healthScope = { ...project, operation: "workspace.health-review" };
  apply("adopt", {
    ...healthScope,
    library,
    id: "team.workspace-health",
    revision: customHealth.revision,
  });
  const activeHealth = invoke("practice active", { workspace: project.workspace, purpose: "workspace-health" });
  assert.equal(activeHealth.status, "selected");
  assert.equal(activeHealth.practices[0].overrideMode, "replace-reference");
  assert.equal(
    activeHealth.practices[0].replacesReference,
    "skills/workspace-health-review/references/health-review.md"
  );
  assert.match(activeHealth.practices[0].content.markdown, /Check freeze tag/);

  // Verify the 4 newly added official standards derive, adopt, and expose exact replacesReference.
  for (const [stdId, customId, purpose, op, expectedRef] of [
    ["standard.engineering-mode", "team.eng-mode", "engineering-mode", "engineering.mode", "references/engineering-mode.md"],
    ["standard.risk-and-context", "team.risk", "risk-and-context", "risk.handoff", "references/risk-and-context.md"],
    ["standard.optional-delegation", "team.delegation", "optional-delegation", "delegation.assess", "references/optional-delegation.md"],
    ["standard.architecture-audit", "team.arch-audit", "architecture-audit", "architecture.audit", "skills/architecture-convergence-audit/references/engineering-paradigm.md"],
  ]) {
    const std = invoke("practice standard", { id: stdId });
    assert.equal(std.content.purpose, purpose);
    assert.equal(std.catalog.id, stdId);
    assert.ok(std.catalog.displayNameZh && std.catalog.guardrailsZh.length > 0);
    const derived = invoke("practice derive", {
      library,
      id: customId,
      parent: stdId,
      base: std.revision,
      file: file(`${customId}.md`, `# Custom ${purpose}\n\nFollow team override.\n`),
    });
    apply("adopt", { ...project, operation: op, library, id: customId, revision: derived.revision });
    const looked = invoke("practice active", { workspace: project.workspace, purpose });
    assert.equal(looked.status, "selected");
    assert.equal(looked.practices[0].overrideMode, "replace-reference");
    assert.equal(looked.practices[0].replacesReference, expectedRef);
  }
});

test("summary preserves verified selections when an unrelated snapshot drifts", (t) => {
  const { owner, invoke, apply } = fixture(t);
  const project = owner("partial");
  const active = { workspace: project.workspace };
  const summary = { ...active, summary: "true" };
  for (const purpose of ["durable-record", "impact-review"]) {
    const id = "standard." + purpose;
    const { revision } = invoke("practice standard", { id });
    apply("adopt", { ...project, operation: purpose, id, revision });
  }
  const before = invoke("practice active", summary);
  const durable = before.practices.find((p) => p.purpose === "durable-record");
  const impact = before.practices.find((p) => p.purpose === "impact-review");
  const path = join(project.workspace, durable.source);
  writeFileSync(path, "changed");
  const overview = invoke("practice overview", active);
  const affected = overview.baselines.find(item => item.purpose === durable.purpose);
  assert.equal(affected.scopes.find(scope => scope.operation === durable.operation).status, "unresolved");
  const partial = invoke("practice active", summary);
  assert.equal(partial.status, "partial");
  assert.deepEqual(partial.practices, [impact]);
  assert.deepEqual(partial.unresolvedSelections, [{
    purpose: durable.purpose, operation: durable.operation, reason: "source-drift",
    declaredRevision: durable.revision,
  }]);
  assert.equal(invoke("practice active", { ...active, purpose: impact.purpose }).status, "selected");
  assert.equal(invoke("practice active", { ...active, purpose: durable.purpose }, false).reason, "source-drift");
  rmSync(join(project.workspace, impact.source));
  const failed = invoke("practice active", summary, false);
  assert.equal(failed.status, "unresolved");
  assert.deepEqual(failed.practices, []);
  assert.deepEqual(failed.unresolvedSelections.map((x) => x.reason).sort(), ["source-drift", "source-missing"]);
});

test("managed Markdown library stores readable drafts, detects manual edits, and rejects legacy SQLite or corrupt metadata", (t) => {
  const { base, library, file, invoke } = fixture(t);
  const created = invoke("practice create", {
    library,
    id: "team.notes",
    purpose: "feature-spec",
    title: "Team Notes",
    applicability: "Feature specs",
    file: file("notes-v1.md", "# Initial Guide\n\nFollow the team checklist.\n"),
  });
  const draftMdPath = join(library, "drafts", "team.notes.md");
  const revJsonPath = join(library, "revisions", "team.notes", `${created.revision}.json`);
  assert.equal(readFileSync(draftMdPath, "utf8"), "# Initial Guide\n\nFollow the team checklist.\n");
  assert.ok(JSON.parse(readFileSync(revJsonPath, "utf8")).id === "team.notes");

  // Clean list entry reports metadata and dirty: false.
  const listedClean = invoke("practice list", { library });
  assert.equal(listedClean.length, 1);
  assert.equal(listedClean[0].id, "team.notes");
  assert.equal(listedClean[0].title, "Team Notes");
  assert.equal(listedClean[0].dirty, false);

  // Direct human edit to drafts/<id>.md is surfaced as dirty and can be committed with --base.
  writeFileSync(draftMdPath, "# Initial Guide\n\nHuman edited directly in IDE.\n", { mode: 0o600 });
  const listedDirty = invoke("practice list", { library });
  assert.equal(listedDirty[0].dirty, true);
  const inspectedDirty = invoke("practice inspect", { library, id: "team.notes" });
  assert.equal(inspectedDirty.draftDirty, true);
  assert.match(inspectedDirty.workingMarkdown, /Human edited directly in IDE/);

  const stale = invoke("practice edit", { library, id: "team.notes", base: created.revision,
    file: file("stale.md", "Unsaved Studio text") }, false);
  assert.match(JSON.stringify(stale), /external Markdown changed/);
  assert.match(readFileSync(draftMdPath, "utf8"), /Human edited directly/);
  const committed = invoke("practice edit", { library, id: "team.notes", base: created.revision, title: "Renamed" });
  assert.notEqual(committed.revision, created.revision);
  assert.match(committed.content.markdown, /Human edited directly in IDE/);
  assert.equal(invoke("practice list", { library })[0].dirty, false);

  // Legacy SQLite library directory without library.json fails with explicit migration diagnostic.
  // Simulate a writer interrupted after Markdown replacement but before metadata promotion.
  const lock = join(library, ".library.lock");
  writeFileSync(lock, JSON.stringify({ pid: process.pid }), { mode: 0o600 });
  writeFileSync(draftMdPath, "interrupted text");
  const blocked = invoke("practice edit", { library, id: "team.notes", base: committed.revision }, false);
  assert.match(JSON.stringify(blocked), /practice library is busy/);
  assert.equal(readFileSync(draftMdPath, "utf8"), "interrupted text");
  rmSync(lock); // fixture owns the lock and knows there is no active writer
  const recovered = invoke("practice edit", { library, id: "team.notes", base: committed.revision });
  assert.equal(recovered.content.markdown, "interrupted text");

  const legacyDir = join(base, "legacy-sqlite-lib");
  mkdirSync(legacyDir, { mode: 0o700 });
  writeFileSync(join(legacyDir, "practices.sqlite"), "SQLite format 3\0", { mode: 0o600 });
  const legacyResult = invoke("practice list", { library: legacyDir }, false);
  assert.match(JSON.stringify(legacyResult), /legacy SQLite/);
});

test('default personal library and workspace share reviewed batch selections with Studio', async t => {
  const { base, owner, file } = fixture(t);
  const { workspace } = owner('app');
  const env = { ...process.env, HOME: base, USERPROFILE: base, DO_NOT_TRACK: '1', FORGERAIL_TELEMETRY: '0' };
  function run(action, options = {}) {
    const args = Object.entries(options).flatMap(([key,value]) => ['--' + key, value]);
    const result = spawnSync(process.execPath, [cli, 'practice', action, ...args], {cwd: workspace, env, encoding:'utf8'});
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return JSON.parse(result.stdout);
  }
  const listing = spawnSync(process.execPath, [cli, 'practice', 'list'], {cwd:base, env, encoding:'utf8'});
  assert.equal(listing.status, 0, listing.stdout + listing.stderr);
  assert.deepEqual(JSON.parse(listing.stdout), []);
  const library = join(base, '.forgerail', 'practices');
  const { createStudio } = await import('./lib/studio-service.mjs');
  const studio = createStudio({ workspace, library });
  t.after(() => studio.close());
  assert.equal(run('overview').baselines.length, 9);
  const standard = run('standard', {id:'standard.durable-record'});
  const guidance = file('guide.md', 'Record review decisions in the project ADR log.');
  const variant = run('derive', {parent:standard.content.id, base:standard.revision, id:'team.adr', file:guidance});
  assert.ok(variant.revision);
  const created = run('create', {id:'team.design', purpose:'design-system', title:'Design tokens', applicability:'Components', file:guidance});
  const operations = 'feature.change,fix.change';
  const adopt = {id:'team.design', revision:created.revision, operations};
  const preview = run('adopt', adopt);
  assert.deepEqual(preview.changes.map(item => item.operation), operations.split(','));
  assert.equal(run('overview').customPractices.length, 0);
  const applied = run('adopt', {...adopt, apply:preview.planDigest});
  assert.equal(readFileSync(join(workspace, '.forgerail/project-profile.json'), 'utf8'), preview.profileDiff.after);
  const {statSync} = await import('node:fs');
  for (const receipt of applied.receiptPaths) {
    if (process.platform !== 'win32') assert.equal(statSync(receipt).mode & 0o777, 0o600);
  }
  const status = await studio.handlers.get('studio:workspaceStatus')();
  assert.deepEqual(status.active.practices, run('overview').customPractices);
  const withdraw = {purpose:'design-system', operations};
  const creation = applied.receiptPaths.find(path => JSON.parse(readFileSync(path)).creationReceipt);
  const receiptBytes = readFileSync(creation);
  rmSync(creation);
  const refused = spawnSync(process.execPath, [cli, 'practice', 'withdraw', '--purpose', withdraw.purpose, '--operations', operations], {cwd:workspace, env});
  assert.equal(refused.status, 1);
  assert.equal(run('overview').customPractices.length, 2);
  writeFileSync(creation, receiptBytes, {mode:0o600});
  const removal = run('withdraw', withdraw);
  assert.equal(removal.changes.length, 2);
  assert.equal(removal.profileDiff.after, null);
  run('withdraw', {...withdraw, apply:removal.planDigest});
  assert.equal(run('overview').customPractices.length, 0);
});

test('receipt storage gates project writes and interrupted adoption stays retractable', t => {
  const { library, owner, invoke, file } = fixture(t);
  const { workspace } = owner('recovery');
  const standard = invoke('practice standard', {id: 'standard.durable-record'});
  const adopt = { workspace, library, id: standard.content.id, revision: standard.revision,
    operations: 'record.decide,record.update' };
  const preview = invoke('practice adopt', adopt);
  const fault = file('fault.mjs', `
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const write = fs.writeFileSync;
    fs.writeFileSync = (path, ...args) => {
      if (typeof path === 'string' && /adoption-[a-f0-9-]+[.]json$/.test(path) && process.env.FAIL_AT === 'prepare')
        throw Error('receipt ENOSPC');
      if (typeof path === 'string' && path.endsWith('.json.tmp') && path.includes('adoption-')) {
        if (process.env.FAIL_AT === 'interrupt') process.exit(77);
        throw Error('finalization ENOSPC');
      }
      return write(path, ...args);
    };
    syncBuiltinESMExports();
  `);
  function attempt(stage) {
    return spawnSync(process.execPath, ['--import', pathToFileURL(fault).href, cli, 'practice', 'adopt',
      ...Object.entries(adopt).flatMap(([key,value]) => ['--' + key, value]), '--apply', preview.planDigest],
      {encoding:'utf8', env:{...process.env, FAIL_AT:stage}});
  }
  assert.match(attempt('prepare').stdout, /Applied 0\/2.*receipt ENOSPC/);
  assert.throws(() => readFileSync(join(workspace, '.forgerail/project-profile.json')), /ENOENT/);
  assert.throws(() => readFileSync(join(workspace, preview.snapshot.path)), /ENOENT/);
  for (const stage of ['interrupt','finalize']) {
    const failed = attempt(stage);
    if (stage === 'interrupt') assert.equal(failed.status, 77);
    else assert.match(failed.stdout, /Applied 1\/2.*finalization ENOSPC/);
    const active = invoke('practice active', {workspace, summary:'true'});
    assert.deepEqual(active.practices.map(p => p.operation), ['record.decide']);
    const withdraw = {workspace, library, purpose:'durable-record', operation:'record.decide'};
    const plan = invoke('practice withdraw', withdraw);
    assert.equal(plan.profileDiff.after, null);
    invoke('practice withdraw', {...withdraw, apply: plan.planDigest});
  }
});
