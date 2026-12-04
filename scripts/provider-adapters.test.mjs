import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";
import { classifyProjectProfileInspection, createProviderObservationBudget, observeProjectProfileBindings, providerAdapterRegistry } from "./lib/provider-adapters.mjs";
import { containsInlineSecret, validateContract } from "./lib/contracts.mjs";
import { loadProjectProfile } from "./lib/project-profile.mjs";
import { resolveEffectiveProfileV2 } from "./lib/composition.mjs";

const observedAt = "2026-09-27T00:00:00Z";
const workspace = () => realpathSync(mkdtempSync(resolve(tmpdir(), "forgerail-provider-")));
function write(root, path, content) { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), content); }
function declaration(binding) {
  return { schemaVersion: "1.0", profileId: "profile:test", workspaceIdentityId: "workspace:test", workspaceRelationshipIds: binding.locator.kind === "related-workspace-file" ? [binding.locator.workspaceRelationshipId] : [], sources: [{ sourceId: "source:policy", sourceKind: "instructions", locator: "AGENTS.md", requiredness: "required", expectedSha256: null }], claims: [{ claimId: "claim:actor", sourceId: "source:policy", sourcePointer: { kind: "markdown-heading", heading: "## Policy" }, ruleKey: "provider.actor", normalizedValue: "expected-user", operationIds: binding.operationIds }], resourceBindings: [{ ...binding, expectedIdentityClaimIds: ["claim:actor"], requiredness: "required" }] };
}
function context(root, executionContextIdentityId = "execution:test") {
  return { schemaVersion: "1.0", executionContextIdentityId, workspaceIdentityId: "workspace:test", subjectId: "subject:test", entrypoint: { entrypointId: "entrypoint:inspect", kind: "local-command", locator: "forgerail project-profile-inspect", digest: null }, invocationRoot: root, executor: { executorId: "forgerail", kind: "local-process" }, runner: { runnerId: "local", trustClass: "local-observed" }, toolIdentities: ["forgerail:0.1.7"], providerIdentities: [], dependencies: [], observedAt, sanitized: true };
}
const base = { bindingId: "binding:actor", purpose: "Observe the authenticated actor without mutation." };

test("provider registry is separate, bounded, and read-only", () => {
  assert.deepEqual(Object.keys(providerAdapterRegistry).sort(), ["git-ssh", "github-cli-api", "npm-registry"]);
  for (const adapter of Object.values(providerAdapterRegistry)) { assert.equal(adapter.readOnly, true); assert.ok(adapter.operations.length); assert.ok(adapter.locatorKinds.length); }
});

test("resource bindings reject operations outside the selected adapter registry", () => {
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["github.pull-request"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const result = validateContract("project-profile-declaration", value);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("unsupported by github-cli-api")));
});

test("declaration validation enforces operation bounds and identity-claim applicability", () => {
  const binding = { ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "provider-native", providerId: "npm", coordinates: { registry: "https://registry.npmjs.org" } } };
  const mismatched = declaration(binding);
  mismatched.claims[0].operationIds = ["git.push"];
  const mismatchResult = validateContract("project-profile-declaration", mismatched);
  assert.equal(mismatchResult.valid, false);
  assert.ok(mismatchResult.errors.some((error) => error.includes("does not apply to binding operations")));
  const oversized = declaration(binding);
  oversized.resourceBindings = [];
  oversized.claims[0].operationIds = Array.from({ length: 65 }, (_, index) => `operation.${index}`);
  const oversizedResult = validateContract("project-profile-declaration", oversized);
  assert.equal(oversizedResult.valid, false);
  assert.ok(oversizedResult.errors.some((error) => error.includes("at most 64 items")));
});

test("local-only and unrelated operation inspection performs no provider calls", () => {
  const root = workspace(); let calls = 0;
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const local = observeProjectProfileBindings({ workspace: root, declaration: value, run() { calls++; }, observedAt });
  const unrelated = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "release.publish", targetId: "release:v1", executionContextIdentity: context(root), run() { calls++; }, observedAt });
  assert.equal(calls, 0); assert.equal(local.providerCalls, 0); assert.equal(unrelated.bindings[0].status, "not-applicable");
});

test("GitHub API and Git SSH identities stay independent and wrong actors remain visible", () => {
  const root = workspace(); const calls = [];
  const bindings = [
    { ...base, bindingId: "binding:github", providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } },
    { ...base, bindingId: "binding:ssh", providerId: "git", adapterId: "git-ssh", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "git", coordinates: { hostAlias: "github-work" } } },
  ];
  const value = declaration(bindings[0]); value.resourceBindings.push({ ...bindings[1], expectedIdentityClaimIds: ["claim:actor"], requiredness: "required" });
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:one", executionContextIdentity: context(root), observedAt, run(command, args) { calls.push([command, ...args]); return command === "gh" ? { status: 0, stdout: "expected-user\n", stderr: "" } : { status: 1, stdout: "", stderr: "Hi other-user! You've successfully authenticated, but GitHub does not provide shell access.\n" }; } });
  assert.equal(result.providerCalls, 2); assert.equal(result.bindings[0].status, "matched"); assert.equal(result.bindings[1].status, "wrong-actor");
  assert.equal(result.observations[0].identity.actorId, "expected-user"); assert.equal(result.observations[1].identity.actorId, "other-user");
  assert.deepEqual(calls[0], ["gh", "api", "user", "--hostname", "github.com", "--jq", ".login"]); assert.deepEqual(calls[1], ["ssh", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-T", "git@github-work"]);
});

test("npm sentinel credentials are temporary, never arguments or observations, and permission stays unverified", () => {
  const root = workspace(); const sentinel = "npm_SENTINEL_SECRET_12345678901234567890"; let configPath;
  const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "environment-variable", name: "FORGERAIL_TEST_NPM_TOKEN" } });
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(root), environment: { FORGERAIL_TEST_NPM_TOKEN: sentinel, NPM_TOKEN: "ambient-token", NPM_CONFIG_GLOBALCONFIG: "/ambient/npmrc" }, observedAt, run(command, args, options) { configPath = options.env.NPM_CONFIG_USERCONFIG; assert.equal(command, "npm"); assert.ok(readFileSync(configPath, "utf8").includes(sentinel)); assert.equal(options.env.FORGERAIL_TEST_NPM_TOKEN, undefined); assert.equal(options.env.NPM_TOKEN, undefined); assert.equal(options.env.NPM_CONFIG_GLOBALCONFIG, undefined); assert.notEqual(options.cwd, root); assert.ok(!args.join(" ").includes(sentinel)); return { status: 0, stdout: "expected-user\n", stderr: sentinel }; } });
  assert.equal(existsSync(configPath), false); assert.equal(JSON.stringify(result).includes(sentinel), false); assert.equal(result.bindings[0].status, "matched");
  assert.equal(result.observations[0].capabilities.find((item) => item.capability === "authority-observation").state, "unknown");
  assert.equal(result.bindings[0].targetPermission, "unverified");
});

test("npm temporary credential material is removed on provider error and interruption", () => {
  for (const mode of ["error", "interruption"]) {
    const root = workspace(); let configPath;
    const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "environment-variable", name: "FORGERAIL_TEST_NPM_TOKEN" } });
    const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(root), environment: { FORGERAIL_TEST_NPM_TOKEN: "npm_SENTINEL_CLEANUP_12345678901234567890" }, observedAt, run(_command, _args, options) { configPath = options.env.NPM_CONFIG_USERCONFIG; if (mode === "interruption") throw new Error("simulated interruption"); return { status: 1, stdout: "", stderr: "provider error" }; } });
    assert.equal(existsSync(configPath), false); assert.equal(result.bindings[0].status, "unresolved");
  }
});

for (const signalName of ["SIGINT", "SIGTERM", "SIGHUP"]) test(`npm temporary credentials are removed when the observing process receives ${signalName}`, async () => {
  const root = workspace();
  const marker = resolve(root, "config-path.txt");
  const childScript = resolve(root, "signal-observer.mjs");
  const moduleUrl = new URL("./lib/provider-adapters.mjs", import.meta.url).href;
  writeFileSync(childScript, `import { renameSync, writeFileSync } from "node:fs";\nimport { spawnSync } from "node:child_process";\nimport { observeProjectProfileBindings } from ${JSON.stringify(moduleUrl)};\nconst observedAt = ${JSON.stringify(observedAt)};\nconst root = ${JSON.stringify(root)};\nconst marker = ${JSON.stringify(marker)};\nconst declaration = ${JSON.stringify(declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "environment-variable", name: "FORGERAIL_TEST_NPM_TOKEN" } }))};\nconst executionContextIdentity = ${JSON.stringify(context(root))};\nobserveProjectProfileBindings({ workspace: root, declaration, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity, environment: { FORGERAIL_TEST_NPM_TOKEN: "npm_SIGNAL_SENTINEL_12345678901234567890" }, observedAt, run(_command, _args, options) { writeFileSync(marker + ".tmp", options.env.NPM_CONFIG_USERCONFIG); renameSync(marker + ".tmp", marker); spawnSync(process.execPath, ["-e", ${JSON.stringify("const fs = require('node:fs'); const timer = setInterval(() => { if (fs.existsSync(process.argv[1])) clearInterval(timer); }, 10)")}, marker + ".release"]); return { status: 0, stdout: "expected-user\\n", stderr: "" }; } });\n`);
  const child = spawn(process.execPath, [childScript], { stdio: "ignore" });
  const exit = new Promise((resolveExit, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolveExit({ code, signal }));
  });
  let configPath, result;
  try {
    for (let attempt = 0; attempt < 200 && !existsSync(marker); attempt++) await new Promise((resolveWait) => setTimeout(resolveWait, 10));
    assert.equal(existsSync(marker), true);
    configPath = readFileSync(marker, "utf8");
    assert.equal(existsSync(configPath), true);
    child.kill(signalName);
  } finally {
    // Release and reap the observer even if its readiness assertion failed.
    writeFileSync(marker + ".release", "done");
    result = await exit;
  }
  assert.equal(result.signal, signalName);
  assert.equal(existsSync(configPath), false);
});

test("missing explicit credentials never fall back to ambient npm authentication", () => {
  const root = workspace(); let calls = 0;
  const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "environment-variable", name: "FORGERAIL_TEST_NPM_TOKEN" } });
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(root), environment: { NPM_TOKEN: "npm_AMBIENT_12345678901234567890" }, observedAt, run() { calls++; return { status: 0, stdout: "expected-user\n", stderr: "" }; } });
  assert.equal(calls, 0);
  assert.equal(result.bindings[0].status, "unresolved");
});

test("npm setup failures remove temporary state before returning an unresolved observation", () => {
  const root = workspace(); let calls = 0;
  const before = new Set(readdirSync(tmpdir()).filter((name) => name.startsWith("forgerail-npm-observe-")));
  const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "provider-native", providerId: "npm", coordinates: { registry: "not-a-url" } } });
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(root), environment: {}, observedAt, run() { calls++; } });
  const created = readdirSync(tmpdir()).filter((name) => name.startsWith("forgerail-npm-observe-") && !before.has(name));
  assert.equal(calls, 0);
  assert.deepEqual(created, []);
  assert.equal(result.bindings[0].status, "unresolved");
});

test("credential-like provider output and target values are never retained or hashed", () => {
  const root = workspace(); const sentinel = "npm_SENTINEL_OUTPUT_12345678901234567890";
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repository:owner/name", executionContextIdentity: context(root), observedAt, run() { return { status: 0, stdout: `${sentinel}\n`, stderr: sentinel }; } });
  assert.equal(result.bindings[0].status, "unresolved"); assert.equal(JSON.stringify(result).includes(sentinel), false);
  assert.throws(() => observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: sentinel, executionContextIdentity: context(root), observedAt, run() {} }), /unsafe/);
});

test("a provider-native session hidden in one sandbox is unavailable only in that execution context", () => {
  const root = workspace();
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const hidden = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repository:owner/name", executionContextIdentity: context(root, "execution:hidden-keychain"), observedAt, run() { return { status: 1, stdout: "", stderr: "credential store unavailable" }; } });
  const visible = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repository:owner/name", executionContextIdentity: context(root, "execution:visible-keychain"), observedAt, run() { return { status: 0, stdout: "expected-user\n", stderr: "" }; } });
  assert.equal(hidden.executionContextIdentityId, "execution:hidden-keychain"); assert.equal(hidden.observations[0].identity.state, "unavailable");
  assert.equal(visible.executionContextIdentityId, "execution:visible-keychain"); assert.equal(visible.observations[0].identity.state, "authenticated");
});

test("operation-scoped provider observation requires an exact operation and target pair", () => {
  const root = workspace();
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  assert.throws(() => observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", executionContextIdentity: context(root), observedAt }), /operation and target together/);
  assert.throws(() => observeProjectProfileBindings({ workspace: root, declaration: value, targetId: "repository:owner/name", executionContextIdentity: context(root), observedAt }), /operation and target together/);
});

test("missing locators and related-workspace identity mismatch produce sanitized unresolved observations without calls", () => {
  const owner = workspace(); const related = workspace(); let calls = 0;
  const locator = { kind: "related-workspace-file", workspaceRelationshipId: "relationship:credentials", workspaceIdentityId: "workspace:related", rootEnvironmentVariable: "RELATED_ROOT", path: "token" };
  const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator });
  const relationship = { schemaVersion: "1.0", relationshipId: "relationship:credentials", sourceWorkspaceIdentityId: "workspace:test", targetWorkspaceIdentityId: "workspace:related", relationshipType: "dependency", governanceApplicability: "none", applicabilityScope: [], declaredBySourceId: "source:policy", provenanceStatus: "confirmed", authorityTransfer: false, observedAt };
  write(related, "token", "secret-sentinel");
  const relatedIdentity = { schemaVersion: "1.0", workspaceIdentityId: "workspace:related", canonicalRootLocator: owner, boundaryClaims: [{ providerId: "local", kind: "explicit-workspace", identity: "wrong", observedAt }], observedAt };
  const result = observeProjectProfileBindings({ workspace: owner, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(owner), workspaceRelationships: [relationship], relatedWorkspaceIdentities: [relatedIdentity], environment: { RELATED_ROOT: related }, observedAt, run() { calls++; } });
  assert.equal(calls, 0); assert.equal(result.bindings[0].status, "unresolved"); assert.equal(result.bindings[0].rebind.action, "review-project-profile-candidate"); assert.deepEqual(result.bindings[0].operationIds, ["package.publish"]); assert.equal(JSON.stringify(result).includes("secret-sentinel"), false);
});

test("related-workspace credentials require valid confirmed relationship and identity evidence", () => {
  const owner = workspace(); const related = workspace(); let calls = 0;
  const locator = { kind: "related-workspace-file", workspaceRelationshipId: "relationship:credentials", workspaceIdentityId: "workspace:related", rootEnvironmentVariable: "RELATED_ROOT", path: "token" };
  const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator });
  const relationship = { schemaVersion: "1.0", relationshipId: "relationship:credentials", sourceWorkspaceIdentityId: "workspace:test", targetWorkspaceIdentityId: "workspace:related", relationshipType: "dependency", governanceApplicability: "none", applicabilityScope: [], declaredBySourceId: "source:policy", provenanceStatus: "confirmed", authorityTransfer: false, observedAt };
  const relatedIdentity = { schemaVersion: "1.0", workspaceIdentityId: "workspace:related", canonicalRootLocator: related, boundaryClaims: [{ providerId: "local", kind: "explicit-workspace", identity: "related-root", observedAt }], observedAt };
  write(related, "token", "npm_RELATED_12345678901234567890");
  const valid = observeProjectProfileBindings({ workspace: owner, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(owner), workspaceRelationships: [relationship], relatedWorkspaceIdentities: [relatedIdentity], environment: { RELATED_ROOT: related }, observedAt, run() { calls++; return { status: 0, stdout: "expected-user\n", stderr: "" }; } });
  assert.equal(calls, 1);
  assert.equal(valid.bindings[0].status, "matched");
  const unconfirmed = observeProjectProfileBindings({ workspace: owner, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(owner), workspaceRelationships: [{ ...relationship, provenanceStatus: "inferred" }], relatedWorkspaceIdentities: [relatedIdentity], environment: { RELATED_ROOT: related }, observedAt, run() { calls++; } });
  assert.equal(calls, 1);
  assert.equal(unconfirmed.bindings[0].status, "unresolved");
  write(owner, "token", "npm_OWNER_SENTINEL_12345678901234567890");
  for (const alias of [owner, `${owner}/.`]) {
    const aliased = observeProjectProfileBindings({ workspace: owner, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(owner), workspaceRelationships: [relationship], relatedWorkspaceIdentities: [{ ...relatedIdentity, canonicalRootLocator: alias }], environment: { RELATED_ROOT: alias }, observedAt, run() { calls++; return { status: 0, stdout: "expected-user", stderr: "" }; } });
    assert.equal(aliased.bindings[0].status, "unresolved");
    assert.equal(calls, 1);
  }
});

test("inspection classification blocks required wrong actors and degrades optional failures", () => {
  const profile = { status: "resolved", profile: { completeness: "complete" } };
  assert.equal(classifyProjectProfileInspection(profile, { bindings: [{ requiredness: "required", status: "matched" }] }, "git.push"), "ready");
  assert.equal(classifyProjectProfileInspection(profile, { bindings: [{ requiredness: "required", status: "wrong-actor" }] }, "git.push"), "blocked");
  assert.equal(classifyProjectProfileInspection(profile, { bindings: [{ requiredness: "required", status: "unresolved" }] }, "git.push"), "unresolved");
  assert.equal(classifyProjectProfileInspection(profile, { bindings: [{ requiredness: "required", status: "matched", targetPermission: "unverified" }] }, "package.publish"), "unresolved");
  assert.equal(classifyProjectProfileInspection(profile, { bindings: [{ requiredness: "required", status: "matched", targetPermission: "unverified" }] }, "package.inspect"), "ready");
  assert.equal(classifyProjectProfileInspection(profile, { bindings: [{ requiredness: "optional", status: "unresolved" }] }, "git.push"), "degraded");
});

function inspectionProfile(entries) {
  const root = workspace();
  const sources = [], claims = [];
  for (const [index, entry] of entries.entries()) {
    const sourceId = `source:policy-${index}`;
    const content = JSON.stringify({ value: entry.value ?? "expected-user" });
    if (!entry.missing) write(root, `policy-${index}.json`, content);
    sources.push({ sourceId, sourceKind: entry.sourceKind ?? "instructions", locator: `policy-${index}.json`, requiredness: entry.requiredness ?? "required", expectedSha256: createHash("sha256").update(content).digest("hex") });
    if (entry.operationIds) claims.push({ claimId: `claim:policy-${index}`, sourceId, sourcePointer: { kind: "json-pointer", pointer: "/value" }, ruleKey: entry.ruleKey ?? "provider.actor", normalizedValue: entry.value ?? "expected-user", operationIds: entry.operationIds });
  }
  const value = { schemaVersion: "1.0", profileId: "profile:test", workspaceIdentityId: "workspace:test", workspaceRelationshipIds: [], sources, claims, resourceBindings: [] };
  const workspaceIdentity = { schemaVersion: "1.0", workspaceIdentityId: "workspace:test", canonicalRootLocator: root, boundaryClaims: [{ providerId: "local", kind: "explicit-workspace", identity: "test-root", observedAt }], observedAt };
  const loaded = loadProjectProfile({ workspace: root, workspaceIdentity, discoverySnapshot: { status: "discovered", workspace: root, declaration: value, errors: [] }, computedAt: observedAt });
  assert.equal(loaded.status, "resolved", loaded.errors.join("\n"));
  return loaded;
}

test("inspection limits conflicts to the current operation and retains the whole-profile audit", () => {
  const loaded = inspectionProfile([
    { operationIds: ["git.push"] },
    { operationIds: ["release.publish"], value: "release-owner" },
    { operationIds: ["release.publish"], value: "other-owner" },
  ]);
  const before = structuredClone(loaded);
  assert.equal(loaded.profile.completeness, "unresolved");
  assert.equal(loaded.profile.conflicts.length, 1);
  assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "git.push"), "ready");
  assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "release.publish"), "unresolved");
  assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, null), "resolved");
  assert.deepEqual(loaded, before);
});

test("inspection scopes unavailable sources but retains applicable and unscoped gaps", () => {
  for (const requiredness of ["required", "optional"]) {
    const loaded = inspectionProfile([
      { operationIds: ["git.push"] },
      { operationIds: ["release.publish"], missing: true, requiredness },
    ]);
    const expected = requiredness === "required" ? "unresolved" : "degraded";
    assert.equal(loaded.profile.completeness, expected);
    assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "git.push"), "ready");
    assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "release.publish"), expected);
    assert.equal(loaded.profile.completeness, expected);
  }
  const unscoped = inspectionProfile([{ operationIds: ["git.push"] }, { missing: true }]);
  assert.deepEqual(unscoped.governanceSources[1].applicabilityScope, ["workspace"]);
  assert.equal(classifyProjectProfileInspection(unscoped, { bindings: [] }, "git.push"), "unresolved");
  assert.equal(classifyProjectProfileInspection({ status: "resolved", profile: { completeness: "unresolved" } }, { bindings: [] }, "git.push"), "unresolved");
});

test("inspection applies precedence only within the current operation", () => {
  const loaded = inspectionProfile([
    { operationIds: ["git.push"], value: "git-owner" },
    { operationIds: ["git.push", "release.publish"], sourceKind: "other", value: "first-owner" },
    { operationIds: ["git.push", "release.publish"], sourceKind: "other", value: "second-owner" },
  ]);
  assert.equal(loaded.profile.completeness, "unresolved");
  assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "git.push"), "ready");
  assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "release.publish"), "unresolved");
  assert.equal(loaded.profile.completeness, "unresolved");
});

test("inspection scopes dependencies using the original observed claims", () => {
  for (const requiredness of ["required", "optional"]) {
    const loaded = inspectionProfile([{ operationIds: ["git.push", "release.publish"] }]);
    const edge = { schemaVersion: "1.0", edgeId: "edge:release", workspaceIdentityId: "workspace:test", declaringSourceId: "source:policy-0", target: { kind: "skill", locator: "skills/missing/SKILL.md", identity: "skill:missing" }, requiredness, applicabilityScope: ["release.publish"], provenanceStatus: "structured", observationStatus: "unavailable", affectedClaimIds: ["claim:policy-0"], observedAt, limitedReason: "release Skill is unavailable" };
    loaded.governanceSources[0].dependencyEdgeIds = [edge.edgeId];
    loaded.ruleClaims[0].dependencyEdgeIds = [edge.edgeId];
    const resolved = resolveEffectiveProfileV2({ profileId: loaded.profile.profileId, profileRevisionId: loaded.profile.revisionId, workspaceIdentityId: loaded.profile.workspaceIdentityId, governanceSources: loaded.governanceSources, ruleClaims: loaded.ruleClaims, dependencyEdges: [edge], computedAt: observedAt });
    assert.equal(resolved.valid, true, resolved.errors.join("\n"));
    loaded.profile = resolved.profile; loaded.explanation = resolved.explanation;
    const before = structuredClone(loaded);
    const expected = requiredness === "required" ? "unresolved" : "degraded";
    assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "git.push"), "ready");
    assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "release.publish"), expected);
    assert.equal(loaded.profile.completeness, expected);
    assert.deepEqual(loaded, before);
  }
});


test("bindings reject contradictory identities before observing and bound identity references", () => {
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  value.claims = Array.from({ length: 16 }, (_, index) => ({ ...value.claims[0], claimId: `claim:actor-${index}` }));
  value.resourceBindings[0].expectedIdentityClaimIds = value.claims.map((claim) => claim.claimId);
  assert.equal(validateContract("project-profile-declaration", value).valid, true);
  value.claims.push({ ...value.claims[0], claimId: "claim:actor-16" });
  value.resourceBindings[0].expectedIdentityClaimIds.push("claim:actor-16");
  assert.match(validateContract("project-profile-declaration", value).errors.join("\n"), /at most 16/);
  value.claims.pop(); value.resourceBindings[0].expectedIdentityClaimIds.pop();
  value.claims[1].normalizedValue = "other-user";
  assert.match(validateContract("project-profile-declaration", value).errors.join("\n"), /consistent string identity/);
  let calls = 0;
  assert.throws(() => observeProjectProfileBindings({ workspace: workspace(), declaration: value, observedAt, run() { calls++; } }), /consistent string identity/);
  assert.equal(calls, 0);
});

test("credential-like identifiers and unknown keys are rejected without echoing secrets", () => {
  const secret = "ghp_" + "A".repeat(30);
  const baseValue = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const mutate = [
    (v) => v.profileId = secret,
    (v) => v.workspaceIdentityId = secret,
    (v) => v.sources[0].sourceId = secret,
    (v) => v.claims[0].claimId = secret,
    (v) => v.resourceBindings[0].bindingId = secret,
    (v) => v.claims[0].sourcePointer.heading = secret,
    (v) => v[secret] = "unknown",
    (v) => v.claims[0].normalizedValue = { [secret]: "unknown" },
  ];
  for (const change of mutate) {
    const value = structuredClone(baseValue); change(value);
    const result = validateContract("project-profile-declaration", value);
    assert.equal(result.valid, false);
    assert.match(result.errors.join("\n"), /credential material/);
    assert.equal(JSON.stringify(result).includes(secret), false);
  }
});

test("inspection selectors reject all declaration-grade credentials before provider calls", () => {
  const root = workspace(); let calls = 0;
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  for (const secret of ["npm_" + "A".repeat(30), "https://user:password@example.test", "eyJ" + "a".repeat(12) + "." + "b".repeat(12) + "." + "c".repeat(12)].flatMap((value) => [value, `repo:${value}:suffix`])) {
    for (const field of ["operationId", "targetId"]) {
      assert.throws(() => observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", [field]: secret, executionContextIdentity: context(root), observedAt, run() { calls++; } }), (error) => /credential-like material/.test(error.message) && !error.message.includes(secret));
    }
  }
  assert.equal(calls, 0);
  const jwt = "eyJ" + "a".repeat(12) + "." + "b".repeat(12) + "." + "c".repeat(12);
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", executionContextIdentity: context(root), observedAt, run() { return { status: 0, stdout: jwt, stderr: "" }; } });
  assert.equal(result.bindings[0].status, "unresolved");
  assert.equal(JSON.stringify(result).includes(jwt), false);
});

test("observation and evidence identities distinguish targets and execution contexts", () => {
  const root = workspace();
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const results = [["repo:one", "execution:one"], ["repo:two", "execution:one"], ["repo:one", "execution:two"]].map(([targetId, executionId]) => observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId, executionContextIdentity: context(root, executionId), observedAt, run() { return { status: 0, stdout: "expected-user", stderr: "" }; } }));
  assert.equal(new Set(results.map((r) => r.observations[0].observationId)).size, 3);
  assert.equal(new Set(results.map((r) => r.observations[0].identity.evidenceIdentityIds[0])).size, 3);
});

test("workspace relationship declarations enforce the shared 128 item limit", () => {
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  value.workspaceRelationshipIds = Array.from({length:128}, (_, i) => `relationship:${i}`);
  assert.equal(validateContract("project-profile-declaration", value).valid, true);
  value.workspaceRelationshipIds.push("relationship:overflow");
  assert.match(validateContract("project-profile-declaration", value).errors.join("\n"), /at most 128/);
});


test("native provider bindings require their own coordinate and reject unrelated keys", () => {
  for (const [adapterId, providerId, coordinate, coordinateValue, operationId] of [["github-cli-api", "github", "host", "github.com", "git.push"], ["git-ssh", "git", "hostAlias", "github-work", "git.push"], ["npm-registry", "npm", "registry", "https://registry.npmjs.org", "package.publish"]]) {
    const value = declaration({ ...base, providerId, adapterId, operationIds: [operationId], locator: { kind: "provider-native", providerId, coordinates: { [coordinate]: coordinateValue } } });
    assert.equal(validateContract("project-profile-declaration", value).valid, true);
    value.resourceBindings[0].locator.coordinates.foo = "bar";
    assert.equal(validateContract("project-profile-declaration", value).valid, false);
    delete value.resourceBindings[0].locator.coordinates[coordinate];
    assert.equal(validateContract("project-profile-declaration", value).valid, false);
  }
});


test("URL credential query parameters are refused before observation", () => {
  for (const key of ["_authToken", "token", "access_token", "api_key", "%5FauthToken", "to%6ben"]) {
    const secret = `https://registry.example/?${key}=SUPERSECRETTOKENVALUE123456`;
    const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "provider-native", providerId: "npm", coordinates: { registry: secret } } });
    const validation = validateContract("project-profile-declaration", value);
    assert.equal(validation.valid, false);
    assert.equal(JSON.stringify(validation).includes("SUPERSECRET"), false);
    let calls = 0;
    assert.throws(() => observeProjectProfileBindings({ workspace: workspace(), declaration: value, operationId: "package.publish", targetId: secret, observedAt, run() { calls++; } }), /credential/);
    assert.equal(calls, 0);
  }
});


test("npm refuses non-TLS and non-registry URL components before invoking a provider", () => {
  for (const registry of ["http://registry.example/", "ftp://registry.example/", "https://registry.example/?custom=value", "https://registry.example/#fragment"]) {
    const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "provider-native", providerId: "npm", coordinates: { registry } } });
    let calls = 0;
    const root = workspace();
    const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "package.publish", targetId: "package:@scope/name", executionContextIdentity: context(root), observedAt, run() { calls++; return { status: 0, stdout: "expected-user", stderr: "" }; } });
    assert.equal(calls, 0);
    assert.equal(result.bindings[0].status, "unresolved");
  }
});


test("URL userinfo is rejected before persistence or selector observation", () => {
  for (const registry of ["https://SUPERSECRETTOKENVALUE123456@registry.example/", "https://SUPERSECRETTOKENVALUE123456:@registry.example/", "https://user%2Fname:pass@registry.example/", "https:/SUPERSECRETTOKENVALUE123456@registry.example/", "https:SUPERSECRETTOKENVALUE123456@registry.example/", "https:////user:pass@registry.example/", "https:\t//user:pass@registry.example/", String.raw`https:\SUPERSECRETTOKENVALUE123456@registry.example/`]) {
    const value = declaration({ ...base, providerId: "npm", adapterId: "npm-registry", operationIds: ["package.publish"], locator: { kind: "provider-native", providerId: "npm", coordinates: { registry } } });
    const validation = validateContract("project-profile-declaration", value);
    assert.equal(validation.valid, false);
    assert.equal(JSON.stringify(validation).includes("SUPERSECRET"), false);
    assert.throws(() => observeProjectProfileBindings({ workspace: workspace(), declaration: value, operationId: "package.publish", targetId: registry, observedAt, run() { assert.fail("provider must not run"); } }), /credential/);
  }
});

test("embedded URL credentials are rejected through nested identifiers before provider calls", () => {
  const sentinel = "SYNTHETICSENTINEL123456";
  const root = workspace(); let calls = 0;
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const urls = [
    `https://${sentinel}@registry.example/`,
    `https:/${sentinel}@registry.example/`,
    `https:${sentinel}@registry.example/`,
    `https:////${sentinel}:@registry.example/`,
    String.raw`https:\${sentinel}@registry.example/`,
    `h\tt\rt\nps:\t//${sentinel}@registry.example/`,
    `https:/%53YNTHETICSENTINEL123456:pa%73s@registry.example/`,
    `https:/user:http:@registry.example/`,
    `https:@https:/${sentinel}@registry.example/`,
    `https:ignored https:/${sentinel}@registry.example/`,
    `https:/${sentinel}@registry.example trailing-text`,
    `https:/registry.example/?to%6ben=${sentinel}`,
    `https:/registry.example/?to\tken=${sentinel}`,
  ];
  for (const prefix of ["repo:", "workspace:repo:", "workspace:scope:repository:"]) {
    for (const url of urls) {
      const secret = prefix + url;
      assert.equal(containsInlineSecret(secret), true);
      const unsafe = structuredClone(value); unsafe.claims[0].normalizedValue = secret;
      const validation = validateContract("project-profile-declaration", unsafe);
      assert.equal(validation.valid, false);
      assert.equal(JSON.stringify(validation).includes(sentinel), false);
      for (const field of ["operationId", "targetId"]) {
        assert.throws(() => observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", [field]: secret, executionContextIdentity: context(root), observedAt, run() { calls++; } }), (error) => /credential-like material/.test(error.message) && !error.message.includes(sentinel));
      }
    }
  }
  for (const scheme of ["http", "ftp", "ws", "wss"]) assert.equal(containsInlineSecret(`repo:${scheme}:/${sentinel}@registry.example/`), true);
  assert.equal(calls, 0);
});

test("embedded URL screening preserves ordinary identifiers and scans long inputs without recursion", () => {
  for (const targetId of ["repo:owner/name", "workspace:foo", "workspace:repo:owner/name", "repo:https:/registry.example/path", "repo:https://registry.example/@scope/name", "repo:https:/registry.example/?custom=value", "repo:owner/name@revision", "repo:https:@registry.example/", "repo:https:@https:/registry.example/"]) {
    assert.equal(containsInlineSecret(targetId), false);
  }
  const prefixes = "workspace:".repeat(10000);
  assert.equal(containsInlineSecret(prefixes + "repo:owner/name"), false);
  assert.equal(containsInlineSecret(prefixes + "https:/SYNTHETICSENTINEL123456@registry.example/"), true);
  const schemes = "repo:https:".repeat(10000);
  assert.equal(containsInlineSecret(schemes + "/registry.example/"), false);
  assert.equal(containsInlineSecret(schemes + "/SYNTHETICSENTINEL123456@registry.example/"), true);
  const emptyUserinfo = "repo:" + "https:@registry.example/".repeat(10000);
  assert.equal(containsInlineSecret(emptyUserinfo), false);
  assert.equal(containsInlineSecret(emptyUserinfo + "https:@https:/SYNTHETICSENTINEL123456@registry.example/"), true);
});

test("SSH observation requires completed GitHub authentication, not a buffered greeting", () => {
  const root = workspace();
  const value = declaration({ ...base, providerId: "git", adapterId: "git-ssh", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "git", coordinates: { hostAlias: "github-work" } } });
  const greeting = "Hi expected-user! You've successfully authenticated, but GitHub does not provide shell access.\n";
  for (const result of [{ status: null, errorCode: "ETIMEDOUT", stderr: greeting }, { status: 255, stderr: greeting }, { status: 1, stderr: "Hi expected-user!\n" }, { status: 1, errorCode: "ECONNRESET", stderr: greeting }, { status: 1, stderr: greeting }]) {
    const observation = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", executionContextIdentity: context(root), observedAt, run() { return { stdout: "", ...result }; } });
    assert.equal(observation.bindings[0].status, result.status === 1 && !result.errorCode && result.stderr === greeting ? "matched" : "unresolved");
  }
});

test("a required provider identity failure stops subsequent observations", () => {
  for (const firstResult of [{ status: 0, stdout: "wrong-user", stderr: "" }, { status: 1, stdout: "", stderr: "" }, null]) {
    const root = workspace(); const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
    value.resourceBindings.push({ ...value.resourceBindings[0], bindingId: "binding:later" });
    let calls = 0;
    const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", executionContextIdentity: context(root), observedAt, run() { calls++; if (firstResult === null) throw new Error("failure"); return calls === 1 ? firstResult : { status: 0, stdout: "expected-user", stderr: "" }; } });
    assert.equal(calls, 1);
    assert.equal(result.providerCalls, 1);
    assert.equal(result.bindings.length, 1);
    assert.notEqual(result.bindings[0].status, "matched");
    assert.equal(result.observations[0].authorizationClaim, false);
  }
});

test("one request shares a bounded call count across selectors and bindings", () => {
  const root = workspace(); const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  value.resourceBindings = Array.from({ length: 128 }, (_, index) => ({ ...value.resourceBindings[0], bindingId: `binding:${index}` }));
  const requestBudget = createProviderObservationBudget(); let calls = 0;
  const run = () => { calls++; return { status: 0, stdout: "expected-user", stderr: "" }; };
  const first = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:first", executionContextIdentity: context(root), observedAt, requestBudget, run });
  const next = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:next", executionContextIdentity: context(root), observedAt, requestBudget, run });
  assert.equal(first.providerCalls, 128);
  assert.equal(next.providerCalls, 0);
  assert.equal(calls, 128);
  assert.equal(next.bindings[0].status, "unresolved");
});

test("provider timeout uses the remaining monotonic request deadline and rejects late success", () => {
  const root = workspace(); const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  value.resourceBindings = ["first", "later", "never"].map((name) => ({ ...value.resourceBindings[0], bindingId: `binding:${name}` }));
  let time = 0; const requestBudget = createProviderObservationBudget({ timeoutMs: 100, now: () => time }); const timeouts = [];
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", executionContextIdentity: context(root), observedAt, requestBudget, run(_command, _args, options) { timeouts.push(options.timeout); time += 60; return { status: 0, stdout: "expected-user", stderr: "" }; } });
  assert.deepEqual(timeouts, [100, 40]);
  assert.deepEqual(result.bindings.map((binding) => binding.status), ["matched", "unresolved"]);
  assert.equal(result.providerCalls, 2);
  const later = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:next", executionContextIdentity: context(root), observedAt, requestBudget, run() { assert.fail("expired request must not call provider"); } });
  assert.equal(later.providerCalls, 0);
});

test("the subprocess runner enforces the request's remaining timeout with a local fake provider", () => {
  const root = workspace(); const fakeBin = resolve(root, "fake-bin"); mkdirSync(fakeBin);
  const fakeGh = resolve(fakeBin, "gh");
  writeFileSync(fakeGh, `#!${process.execPath}\nsetTimeout(() => console.log('expected-user'), 1000);\n`); chmodSync(fakeGh, 0o755);
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const requestBudget = createProviderObservationBudget({ timeoutMs: 50 });
  const start = performance.now();
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", executionContextIdentity: context(root), observedAt, requestBudget, environment: { PATH: fakeBin } });
  assert.equal(result.providerCalls, 1);
  assert.equal(result.bindings[0].status, "unresolved");
  assert.ok(performance.now() - start < 750, "50ms budget must not wait for the fake provider's 1s response");
});

test("the subprocess deadline terminates a direct child that ignores SIGTERM", () => {
  const root = workspace(); const fakeBin = resolve(root, "fake-bin"); mkdirSync(fakeBin);
  const fakeGh = resolve(fakeBin, "gh"); const ready = resolve(root, "ready");
  // gh api ... starts the system shell with "api" as its script in the
  // observed workspace. Only test the deadline after fixture setup, without
  // launching a freshly generated executable or relying on Node module mode.
  symlinkSync("/bin/sh", fakeGh);
  writeFileSync(resolve(root, "api"), `trap '' TERM
printf ready > "$FIXTURE_READY" || exit 1
printf '%s\\n' expected-user
exec /bin/sleep 10
`);
  const value = declaration({ ...base, providerId: "github", adapterId: "github-cli-api", operationIds: ["git.push"], locator: { kind: "provider-native", providerId: "github", coordinates: { host: "github.com" } } });
  const requestBudget = createProviderObservationBudget({ timeoutMs: 3000 });
  const start = performance.now();
  const result = observeProjectProfileBindings({ workspace: root, declaration: value, operationId: "git.push", targetId: "repo:test", executionContextIdentity: context(root), observedAt, requestBudget, environment: { PATH: fakeBin, FIXTURE_READY: ready } });
  const elapsed = performance.now() - start;
  assert.equal(existsSync(ready), true, "fake provider installed its SIGTERM handler before the deadline");
  assert.equal(result.providerCalls, 1);
  assert.equal(result.bindings[0].status, "unresolved");
  assert.ok(elapsed < 5000, `3s fixture deadline must not wait for the SIGTERM-resistant child's 10s fallback (${elapsed}ms)`);
});

test("shared optional sources isolate claim failures without hiding source-wide failures", () => {
  const initial = inspectionProfile([{ operationIds: ["git.push"], requiredness: "optional" }]);
  const declaration = structuredClone(initial.declaration);
  declaration.claims.push({ ...declaration.claims[0], claimId: "claim:release", operationIds: ["release.publish"], sourcePointer: { kind: "json-pointer", pointer: "/missing" } });
  const load = () => loadProjectProfile({ workspace: initial.workspace, workspaceIdentity: initial.workspaceIdentity, discoverySnapshot: { status: "discovered", workspace: initial.workspace, declaration, errors: [] }, computedAt: observedAt });
  const loaded = load(), before = structuredClone(loaded);
  assert.equal(loaded.profile.completeness, "degraded");
  assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "git.push"), "ready");
  assert.equal(classifyProjectProfileInspection(loaded, { bindings: [] }, "release.publish"), "degraded");
  assert.deepEqual(loaded, before);
  const noDigest = structuredClone(loaded); delete noDigest.confirmedSourceDigests;
  assert.equal(classifyProjectProfileInspection(noDigest, { bindings: [] }, "git.push"), "degraded");
  declaration.claims[0].sourcePointer.pointer = "/also-missing";
  assert.equal(classifyProjectProfileInspection(load(), { bindings: [] }, "git.push"), "degraded");
  declaration.claims[0].sourcePointer.pointer = "/value";
  write(initial.workspace, "policy-0.json", JSON.stringify({ value: "changed" }));
  assert.equal(classifyProjectProfileInspection(load(), { bindings: [] }, "git.push"), "degraded");
  declaration.sources[0].locator = "absent.json";
  assert.equal(classifyProjectProfileInspection(load(), { bindings: [] }, "git.push"), "degraded");
});
