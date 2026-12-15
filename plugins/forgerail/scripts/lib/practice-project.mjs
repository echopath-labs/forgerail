import { isDeepStrictEqual } from "node:util";
import { realpathSync } from "node:fs";
import { applyProjectFile, adoptionWorkspaceIdentity } from "./adoption.mjs";
import { applyProject, planProject, projectProfilePreflightBindingIds } from "./project-adoption.mjs";
import {
  projectSourcePrecedence,
  loadProjectProfile,
  previewPracticeProfile,
  discoverProjectProfile,
  projectProfilePath,
  verifyProjectWorkspaceIdentity,
} from "./project-profile.mjs";
import { hash, json, readProjectFile } from "./project-state.mjs";
import { resolveBranchPolicy } from "./engineering-mode.mjs";
import {
  content,
  identifier,
  inputText,
  projectContent,
  revision,
  standardByPurpose,
} from "./practice-content.mjs";

const selectionPrefix = "practice.selected.";
const sourcePath = (digest) => `docs/practices/${revision(digest)}.json`;

// Public diagnostics carry only fixed reason codes and a validated active digest.
class SelectionError extends Error {
  constructor(reason, declaredRevision = null) {
    super(reason);
    this.declaredRevision = declaredRevision;
  }
}

function entries(purpose, operation, record) {
  const slot = hash(json([purpose, operation])).slice(0, 32);
  const sourceId = "source:practice-" + slot;
  const source = {
    sourceId,
    sourceKind: "structured-profile",
    locator: sourcePath(record.revision),
    requiredness: "required",
    expectedSha256: record.revision,
  };
  function claim(suffix, ruleKey, pointer, normalizedValue) {
    return {
      claimId: "claim:practice-" + slot + suffix,
      sourceId,
      sourcePointer: { kind: "json-pointer", pointer },
      ruleKey,
      normalizedValue,
      operationIds: [operation],
    };
  }
  const claims = [claim("", selectionPrefix + purpose, "/id", record.content.id)];
  if (record.content.naming)
    claims.push(claim("-naming", "git.branch.naming", "/naming", record.content.naming));
  return { source, claims };
}

function context(o) {
  const workspace = realpathSync(o.workspace);
  const identity = JSON.parse(inputText(o["workspace-identity"]));
  verifyProjectWorkspaceIdentity(workspace, identity, { requireAbsoluteLocator: true });
  const found = discoverProjectProfile(workspace);
  if (!["discovered", "not-adopted"].includes(found.status)) throw new SelectionError("profile-unavailable");
  const profile = found.declaration;
  if (profile && profile.workspaceIdentityId !== identity.workspaceIdentityId)
    throw new SelectionError("owner-mismatch");
  identifier(o.operation);
  return { workspace, identity, profile };
}

function activeRecord(workspace, profile, selection, operation) {
  const source = profile.sources.find((s) => s.sourceId === selection.sourceId);
  if (!source || source.locator !== sourcePath(source.expectedSha256))
    throw new SelectionError("invalid-source-declaration");
  let text;
  try {
    text = readProjectFile(workspace, source.locator);
  } catch {
    throw new SelectionError("source-unreadable", source.expectedSha256);
  }
  if (text === null) throw new SelectionError("source-missing", source.expectedSha256);
  if (hash(text) !== source.expectedSha256) throw new SelectionError("source-drift", source.expectedSha256);
  const { originDigest, ...fields } = JSON.parse(text);
  revision(originDigest);
  const { origin, ...value } = content(fields);
  if (!isDeepStrictEqual(fields, value)) throw new Error("invalid selected content");
  const record = { revision: source.expectedSha256, content: value };
  const expected = entries(value.purpose, operation, record);
  const claims = profile.claims.filter((c) => c.sourceId === source.sourceId);
  if (!isDeepStrictEqual(expected.source, source) || !isDeepStrictEqual(expected.claims, claims))
    throw new SelectionError("selection-drift", source.expectedSha256);
  return record;
}

function scopedNaming(workspace, identity, profile, operation, snapshot = null) {
  if (!profile) {
    const loaded = { status: "not-adopted" };
    return { loaded, policy: resolveBranchPolicy({ loadedProfile: loaded, operationId: operation }) };
  }
  const resolve = snapshot ? previewPracticeProfile : loadProjectProfile;
  const loaded = resolve({
    workspace,
    workspaceIdentity: identity,
    discoverySnapshot: { status: "discovered", workspace, declaration: profile },
    practiceOperation: operation,
  }, snapshot);
  const policy = resolveBranchPolicy({
    loadedProfile: loaded,
    operationId: operation,
    providerObservation: {
      bindings: profile.resourceBindings.map((binding) => ({ ...binding, status: "not-requested" })),
    },
  });
  return { loaded, policy };
}

function overrideMetadata(purpose) {
  const official = standardByPurpose(purpose);
  if (!official) return {};
  return {
    overrideMode: "replace-reference",
    replacesReference: official.reference,
  };
}

function materializeSelection(workspace, identity, profile, selection, operation) {
  const record = activeRecord(workspace, profile, selection, operation);
  const base = {
    ...record,
    source: sourcePath(record.revision),
    ...overrideMetadata(record.content.purpose),
  };
  if (record.content.naming) {
    const { loaded, policy } = scopedNaming(workspace, identity, profile, operation);
    if (policy.status !== "resolved") {
      const conflict = loaded.profile?.conflicts?.some(
        (c) => c.claimIds.filter((id) => policy.claimIds.includes(id)).length > 1
      );
      throw new SelectionError(conflict ? "rule-conflict" : "policy-unresolved", record.revision);
    }
    if (!isDeepStrictEqual(policy.prefixes, record.content.naming.prefixes)) {
      return {
        ...base,
        id: record.content.id,
        purpose: record.content.purpose,
        status: "naming-overridden",
        effectiveNaming: { prefixes: policy.prefixes },
      };
    }
  }
  return base;
}

export function resolveTask(o) {
  try {
    const { workspace, identity, profile } = context(o);
    const claims = profile?.claims.filter((c) => c.operationIds.includes(o.operation)) ?? [];
    const selections = claims.filter((c) => c.ruleKey.startsWith(selectionPrefix));
    if (new Set(selections.map((c) => c.ruleKey)).size !== selections.length)
      throw new SelectionError("ambiguous-selection");
    const practices = selections.map((c) =>
      materializeSelection(workspace, identity, profile, c, o.operation)
    );
    const current = discoverProjectProfile(workspace);
    if (
      current.status !== (profile ? "discovered" : "not-adopted") ||
      !isDeepStrictEqual(current.declaration, profile)
    )
      throw new SelectionError("selection-changed");
    return {
      workspaceIdentityId: identity.workspaceIdentityId,
      valid: true,
      status: practices.length ? "selected" : "unselected",
      operation: o.operation,
      practices,
      authorizationClaim: false,
    };
  } catch (error) {
    return {
      valid: false,
      reason: error instanceof SelectionError ? error.message : "unverified-input",
      declaredRevision: error instanceof SelectionError ? error.declaredRevision : null,
      status: "unresolved",
      message: "Check the target identity and active project declaration for this operation.",
      authorizationClaim: false,
    };
  }
}

function declaredLocalIdentity(workspace, profile) {
  const observedAt = new Date().toISOString();
  return {
    schemaVersion: "1.0",
    workspaceIdentityId: profile.workspaceIdentityId,
    canonicalRootLocator: workspace,
    observedAt,
    boundaryClaims: [
      {
        providerId: "local",
        kind: "explicit-workspace",
        identity: profile.workspaceIdentityId,
        observedAt,
      },
    ],
  };
}

// Studio needs the effective project policy even when no Practice is pinned.
export function projectBranchPrefixes(workspace, operations) {
  const found = discoverProjectProfile(workspace);
  const profile = found.declaration;
  const identity = found.status === "discovered" ? declaredLocalIdentity(found.workspace, profile) : null;
  return Object.fromEntries(operations.map(operation => {
    const policy = identity
      ? scopedNaming(found.workspace, identity, profile, operation).policy
      : resolveBranchPolicy({ loadedProfile: found, operationId: operation });
    return [operation, policy.status === "resolved" ? policy.prefixes : null];
  }));
}

// Lightweight read-only lookup for normal task execution: verifies active project
// snapshots and Profile integrity without requiring a pre-created identity file.
export function activePractices(o) {
  try {
    if (!o.workspace) throw new Error("workspace is required");
    const workspace = realpathSync(o.workspace);
    const operationFilter = o.operation ? identifier(o.operation) : null;
    const purposeFilter = o.purpose ? identifier(o.purpose) : null;
    if (o.summary !== undefined && !["true", "false"].includes(o.summary))
      throw new Error("summary must be true or false");
    const summaryOnly = o.summary === "true";
    const found = discoverProjectProfile(workspace);
    if (found.status === "not-adopted") {
      return {
        valid: true,
        status: "unselected",
        workspace,
        operation: operationFilter,
        purpose: purposeFilter,
        summaryOnly,
        practices: [],
        identityVerification: "declared-profile-local",
        authorizationClaim: false,
      };
    }
    if (found.status !== "discovered") throw new SelectionError("profile-unavailable");
    const profile = found.declaration;
    const localIdentity = declaredLocalIdentity(workspace, profile);
    const selections = profile.claims.filter((c) => {
      if (!c.ruleKey.startsWith(selectionPrefix)) return false;
      if (purposeFilter && c.ruleKey !== selectionPrefix + purposeFilter) return false;
      if (operationFilter && !c.operationIds.includes(operationFilter)) return false;
      return true;
    });
    // Count before emitting entries so even the first of two conflicting claims is withheld.
    const counts = new Map();
    for (const claim of selections) {
      for (const operation of claim.operationIds) {
        const key = claim.ruleKey + "\0" + operation;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const practices = [];
    const unresolvedSelections = [];
    for (const c of selections) {
      const op = operationFilter ?? (c.operationIds.length === 1 ? c.operationIds[0] : null);
      let materialized;
      try {
        if (!op) throw new SelectionError("invalid-source-declaration");
        if (counts.get(c.ruleKey + "\0" + op) > 1) throw new SelectionError("ambiguous-selection");
        materialized = materializeSelection(workspace, localIdentity, profile, c, op);
      } catch (error) {
        if (!summaryOnly) throw error;
        unresolvedSelections.push({
          purpose: c.ruleKey.slice(selectionPrefix.length),
          operation: op,
          reason: error instanceof SelectionError ? error.message : "unverified-input",
          declaredRevision: error instanceof SelectionError ? error.declaredRevision : null,
        });
        continue;
      }
      if (summaryOnly) {
        practices.push({
          operation: op,
          id: materialized.content.id,
          purpose: materialized.content.purpose,
          title: materialized.content.title,
          applicability: materialized.content.applicability,
          revision: materialized.revision,
          source: materialized.source,
          ...(materialized.overrideMode ? { overrideMode: materialized.overrideMode } : {}),
          ...(materialized.replacesReference ? { replacesReference: materialized.replacesReference } : {}),
          ...(materialized.status ? { status: materialized.status } : {}),
          ...(materialized.effectiveNaming ? { effectiveNaming: materialized.effectiveNaming } : {}),
        });
      } else {
        practices.push({ operation: op, ...materialized });
      }
    }
    const current = discoverProjectProfile(workspace);
    if (current.status !== "discovered" || !isDeepStrictEqual(current.declaration, profile))
      throw new SelectionError("selection-changed");
    let status = practices.length ? "selected" : "unselected";
    if (unresolvedSelections.length) status = practices.length ? "partial" : "unresolved";
    return {
      workspaceIdentityId: profile.workspaceIdentityId,
      valid: status !== "unresolved",
      status,
      ...(unresolvedSelections.length ? { unresolvedSelections } : {}),
      ...(status === "unresolved" ? {
        reason: unresolvedSelections[0].reason,
        declaredRevision: unresolvedSelections[0].declaredRevision,
      } : {}),
      workspace,
      operation: operationFilter,
      purpose: purposeFilter,
      summaryOnly,
      practices,
      identityVerification: "declared-profile-local",
      authorizationClaim: false,
    };
  } catch (error) {
    return {
      valid: false,
      reason: error instanceof SelectionError ? error.message : "unverified-input",
      declaredRevision: error instanceof SelectionError ? error.declaredRevision : null,
      status: "unresolved",
      message: "Check the active project declaration and practice snapshot integrity for this workspace.",
      identityVerification: "declared-profile-local",
      authorizationClaim: false,
    };
  }
}

export function changeSelection(root, o, record, additionalOperations = [], prepareReceipt) {
  if (additionalOperations.length && o.apply) throw new Error("aggregate selection is preview-only");
  const { workspace, identity, profile } = context(o);
  const purpose = identifier(record ? record.content.purpose : o.purpose);
  const operation = o.operation;
  const workspaceHash = adoptionWorkspaceIdentity(workspace);
  const createdId =
    "profile:practice-" +
    hash(json([workspaceHash, identity.workspaceIdentityId, purpose, operation, record?.revision])).slice(
      0,
      32
    );
  const empty = {
    schemaVersion: "1.0",
    profileId: createdId,
    workspaceIdentityId: identity.workspaceIdentityId,
    workspaceRelationshipIds: [],
    sources: [],
    claims: [],
    resourceBindings: [],
  };
  const next = structuredClone(profile ?? empty);
  const priorText = readProjectFile(workspace, projectProfilePath);
  if (!isDeepStrictEqual(priorText === null ? null : JSON.parse(priorText), profile))
    throw new Error("Profile changed; preview again");
  let previous = null;
  const targets = [operation, ...additionalOperations];
  for (const target of targets) {
    identifier(target);
    const matches = next.claims.filter(c => c.ruleKey === selectionPrefix + purpose && c.operationIds.includes(target));
    if (matches.length > 1) throw new Error("ambiguous practice selection");
    if (!matches.length) {
      if (!record) throw new Error("no selected revision in this scope");
      continue;
    }
    const [selection] = matches;
    const prior = activeRecord(workspace, profile, selection, target);
    if (target === operation) previous = prior;
    next.sources = next.sources.filter(source => source.sourceId !== selection.sourceId);
    next.claims = next.claims.filter(claim => claim.sourceId !== selection.sourceId);
  }

  let snapshot = null;
  for (const target of record ? targets : []) {
    const { source, claims } = entries(purpose, target, record);
    if (
      next.sources.some((s) => s.sourceId === source.sourceId) ||
      next.claims.some((c) => claims.some((n) => n.claimId === c.claimId))
    )
      throw new Error("managed identifier collision");
    if (
      record.content.naming &&
      next.claims.some((c) => {
        const sourceKind = next.sources.find((s) => s.sourceId === c.sourceId)?.sourceKind;
        return (
          c.ruleKey === "git.branch.naming" &&
          c.operationIds.includes(target) &&
          projectSourcePrecedence[sourceKind] === "project-record" &&
          !isDeepStrictEqual(c.normalizedValue, record.content.naming)
        );
      })
    )
      throw new Error("conflicting project naming rule in this scope");
    next.sources.push(source);
    next.claims.push(...claims);
    snapshot = { path: source.locator, text: json(projectContent(record.content)) };
  }
  const removeProfile = !next.sources.length;
  if (removeProfile) {
    const receipt = o["creation-receipt"] && JSON.parse(inputText(o["creation-receipt"])).creationReceipt;
    const receiptId =
      receipt &&
      "profile:practice-" +
        hash(
          json([
            workspaceHash,
            identity.workspaceIdentityId,
            receipt.purpose,
            receipt.operation,
            receipt.initialRevision,
          ])
        ).slice(0, 32);
    if (
      receipt?.workspace !== workspaceHash ||
      receiptId !== profile.profileId ||
      !isDeepStrictEqual(next, { ...empty, profileId: receiptId })
    ) {
      throw new Error("removing last Profile requires its creation receipt and intact managed state");
    }
  }
  const action = removeProfile ? "profile-remove" : "profile-set";
  const options = { profileCandidateText: removeProfile ? null : json(next) };
  const plan = planProject(root, workspace, action, options);
  if (plan.operations[0].before !== priorText) throw new Error("stale selection; preview again");
  if (!removeProfile && projectProfilePreflightBindingIds(priorText, options.profileCandidateText).length)
    throw new Error("selection requires separate project provider rebind");
  const naming = {};
  if (purpose === "git-flow") {
    const before = scopedNaming(workspace, identity, profile, operation);
    const after = scopedNaming(workspace, identity, removeProfile ? null : next, operation, snapshot);
    const effective = ({ policy }) => policy.status === "resolved" ? { prefixes: policy.prefixes } : null;
    naming.namingBefore = effective(before);
    naming.namingAfter = effective(after);
    const higher = (after.loaded.governanceSources ?? []).filter(s =>
      after.policy.sourceIds.includes(s.sourceId) &&
      ["workspace-instructions", "project-automation"].includes(s.precedenceClass));
    if (higher.length) naming.higherPriorityNaming = {
      sources: higher.map(s => s.sourceId),
      status: after.policy.status,
      prefixes: after.policy.prefixes,
    };
  }
  const planDigest = hash(
    json([plan.planSha256, purpose, operation, previous?.revision ?? null, record?.revision ?? null, naming])
  );
  const preview = {
    valid: true,
    workspace,
    operation,
    purpose,
    ...overrideMetadata(purpose),
    taskEntry: `forgerail practice active --workspace <actual-owner> --purpose ${purpose} --operation ${operation}`,
    strictTaskEntry: `forgerail practice resolve --workspace <actual-owner> --workspace-identity <owner-evidence> --operation ${operation}`,
    previous: previous?.revision ?? null,
    previousContent: previous?.content ?? null,
    selected: record?.revision ?? null,
    snapshot,
    planDigest,
    profileDiff: plan.operations[0],
    ...naming,
  };
  if (!o.apply) return { ...preview, status: "preview" };
  if (o.apply !== planDigest) throw new Error("stale or mismatched practice preview");
  const result = {
    valid: true,
    status: record ? "adopted" : "withdrawn",
    planDigest,
    selected: preview.selected,
    ...(profile === null
      ? {
          creationReceipt: {
            workspace: workspaceHash,
            profileId: createdId,
            purpose,
            operation,
            initialRevision: record.revision,
            initialProfileDigest: hash(options.profileCandidateText),
          },
        }
      : {}),
  };
  // Only a validated apply can prepare creation evidence. It must survive
  // interruption between the project commit and receipt finalization.
  prepareReceipt?.(result);
  if (snapshot) {
    const existing = readProjectFile(workspace, snapshot.path);
    if (existing === null) applyProjectFile(workspace, snapshot.path, null, snapshot.text, {}, workspaceHash);
    else if (existing !== snapshot.text) throw new Error("immutable snapshot collision");
  }
  applyProject(root, workspace, action, plan.planSha256, options);
  return result;
}
