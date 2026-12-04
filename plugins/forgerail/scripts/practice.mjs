import { parseArgs } from "node:util";
import { listStandards, pinned, standard, standardMetadata } from "./lib/practice-content.mjs";
import { activePractices, changeSelection, resolveTask } from "./lib/practice-project.mjs";

const scope = "workspace workspace-identity operation";
const actions = {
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
  adopt: scope + " library id revision apply",
  withdraw: scope + " purpose creation-receipt apply",
  resolve: scope,
};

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
  if (action === "withdraw") return changeSelection(root, o, null);
  const { manage, fixed } = await import("./lib/practice-library.mjs");
  if (action === "adopt") return changeSelection(root, o, fixed(o, root));
  return manage(action, o, root);
}
