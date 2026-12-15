import { parseArgs } from "node:util";
import { listStandards, pinned, standard, standardByPurpose, standardMetadata } from "./lib/practice-content.mjs";
import { activePractices, changeSelection, resolveTask } from "./lib/practice-project.mjs";

import { homedir } from 'node:os';
import { join } from 'node:path';
import { realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createStudio } from './lib/studio-service.mjs';

const scope = "workspace workspace-identity operation";
const actions = {
  overview: "workspace library",
  standard: "id",
  standards: "",
  active: "workspace operation purpose summary",
  list: "library",
  inspect: "library id revision",
  diff: "library id base revision",
  create: "library id purpose title applicability file naming",
  import: "library id purpose title applicability file naming",
  edit: "library id base title applicability file naming working-digest",
  derive: "library id parent base title applicability file naming",
  adopt: scope + " operations library id revision apply",
  withdraw: scope + " operations library purpose creation-receipt apply",
  resolve: scope,
};

function describeChange(root, plan, selected) {
  const baseline = standardByPurpose(plan.purpose);
  const fallback = baseline && standard(root, baseline.id);
  const before = plan.previousContent ?? fallback;
  const after = selected || fallback;
  return { ...plan, before: before?.markdown ?? '', after: after?.markdown ?? '' };
}

export async function practiceCommand(root, [action, ...args]) {
  if ((!action || action === "--help" || action === "help") && !args.length)
    return {
      task: [
        "practice active --workspace DIR [--purpose PURPOSE] [--operation OP] [--summary true]",
        "practice resolve --workspace DIR --workspace-identity FILE --operation OP",
      ],
      management: Object.keys(actions).filter((name) => !["active", "resolve"].includes(name)),
      usage: "See docs/practices.md. Project writes require preview and --apply PLAN_DIGEST.",
    };
  if (!Object.hasOwn(actions, action))
    throw new Error("practice actions: " + Object.keys(actions).join(", "));
  const fields = actions[action].split(" ").filter(Boolean);
  const options = Object.fromEntries(fields.map((key) => [key, { type: "string", multiple: true }]));
  const { values } = parseArgs({ args, options, strict: true, allowPositionals: false });
  const o = {};
  for (const [key, list] of Object.entries(values)) {
    if (list.length !== 1 || !list[0] || list[0].startsWith("--"))
      throw new Error("invalid or duplicate practice option");
    o[key] = list[0];
  }
  if (o["working-digest"] && (!o.file || !/^[a-f0-9]{64}$/.test(o["working-digest"])))
    throw new Error("working-digest requires a SHA-256 digest and an edit file");
  if (action === "standards") return listStandards(root);
  if (action === "standard") {
    const id = o.id ?? "standard.git-flow";
    return { ...pinned(standard(root, id)), catalog: standardMetadata(id) };
  }
  if (action === "active") return activePractices(o);
  if (action === "resolve") return resolveTask(o);
  const projectAction = ['overview', 'adopt', 'withdraw'].includes(action);
  const workspace = projectAction ? await realpath(o.workspace ?? '.') : null;
  const library = o.library ?? join(homedir(), '.forgerail', 'practices');
  const studio = createStudio({ ...o, workspace, library });
  try {
    if (action === 'overview') {
      const data = await studio.handlers.get('studio:bootstrap')();
      const pins = data.active?.practices ?? [];
      const official = new Set(data.standards.map(item => item.purpose));
      return { ...data, baselines: data.standards.map(item => ({
        ...item, scopes: data.active.baselineOperations[item.purpose].map(operation => {
          const selected = pins.find(pin => pin.purpose === item.purpose && pin.operation === operation);
          const unresolved = !data.active?.valid || data.active.unresolvedSelections?.some(pin =>
            pin.purpose === item.purpose && (!pin.operation || pin.operation === operation));
          return { operation, status: selected ? 'pinned' : unresolved ? 'unresolved' : 'default', selected };
        }),
      })), customPractices: pins.filter(pin => !official.has(pin.purpose)) };
    }
    const writingLibrary = ['create', 'import', 'edit', 'derive'].includes(action);
    o.library = await studio.resolveLibraryPath(library, writingLibrary);
    const { manage, fixed } = await import('./lib/practice-library.mjs');
    if (!['adopt','withdraw'].includes(action)) {
      if (action === 'list' && !values.library) return studio.handlers.get('studio:listLibrary')();
      return manage(action, o, root);
    }
    o.workspace = workspace;
    o['workspace-identity'] ??= await studio.ensureWorkspaceIdentity(workspace);
    if (action === 'withdraw') o['creation-receipt'] ??= await studio.findCreationReceipt(workspace);
    const record = action === 'adopt' ? fixed(o, root) : null;
    if (!o.operations) {
      if (action === 'adopt' && o.apply) return await studio.applyOne(o, o.apply);
      const plan = changeSelection(root, o, record);
      if (o.apply) return plan;
      return { ...plan, changes: [describeChange(root, plan, record?.content)] };
    }
    const operations = o.operations.split(',').map(value => value.trim());
    if (o.operation || operations.length > 64 || operations.some(value => !value) || new Set(operations).size !== operations.length)
      throw new Error('Supply distinct operations using either --operation or --operations');
    if (action === 'adopt') {
      const preview = await studio.handlers.get('studio:previewAdopt')({ id: o.id, revision: o.revision, operations, isStandard: o.id.startsWith('standard.') });
      if (!o.apply) return { ...preview, planDigest: preview.confirmation };
      if (o.apply !== preview.confirmation) throw new Error('stale or mismatched practice preview');
      return await studio.handlers.get('studio:applyAdopt')(o.apply);
    }
    const plans = operations.map(operation => changeSelection(root, { ...o, operation, apply: undefined }, null));
    const aggregate = changeSelection(root, { ...o, operation: operations[0], apply: undefined }, null, operations.slice(1));
    if (plans.some(plan => plan.profileDiff.before !== aggregate.profileDiff.before))
      throw new Error('Project changed. Preview again.');
    const planDigest = createHash('sha256').update(JSON.stringify([aggregate.planDigest, ...plans.map(plan => plan.planDigest)])).digest('hex');
    const changes = plans.map(plan => describeChange(root, plan));
    if (!o.apply) return { status: 'preview', planDigest, changes, profileDiff: aggregate.profileDiff };
    if (o.apply !== planDigest) throw new Error('stale or mismatched practice preview');
    let expected = plans[0].profileDiff.before;
    const results = [];
    for (const plan of plans) {
      const opts = { ...o, operation: plan.operation, apply: undefined };
      try {
        const fresh = changeSelection(root, opts, null);
        if (fresh.profileDiff.before !== expected || fresh.previous !== plan.previous ||
            JSON.stringify([fresh.namingBefore, fresh.namingAfter, fresh.higherPriorityNaming]) !==
            JSON.stringify([plan.namingBefore, plan.namingAfter, plan.higherPriorityNaming])) throw new Error('Project changed. Preview again.');
        results.push(changeSelection(root, { ...opts, apply: fresh.planDigest }, null));
        expected = fresh.profileDiff.after;
      } catch (error) { throw new Error('Applied ' + results.length + '/' + plans.length + '. ' + error.message); }
    }
    return { status: 'withdrawn', results };
  } finally { await studio.close(); }
}
