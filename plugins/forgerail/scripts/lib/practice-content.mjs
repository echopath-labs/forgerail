import { isDeepStrictEqual } from "node:util";
import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { hash, json, readProjectFile } from "./project-state.mjs";
import { portableBranchPrefixes, validateKnownRuleValue } from "./engineering-mode.mjs";

export const contentLimit = 256 * 1024;

export const standardCatalog = Object.freeze([
  Object.freeze({
    id: "standard.git-flow",
    purpose: "git-flow",
    category: "core",
    title: "ForgeRail Git Flow",
    displayNameZh: "Git 分支、提交与集成节奏",
    applicability: "Git lifecycle",
    summaryZh: "修改代码前核对仓库与主干归属、按前缀建/复用分支、规划内聚 PR 与提交粒度，并在验证后谨慎收口。",
    customizableZh: [
      "分支命名与前缀方案（可同步映射为 git.branch.naming 供 branch-check 确定性校验）",
      "主干/发布分支拓扑偏好、PR 拆批大小与 commit 风格习惯",
      "任务收口时切回主干的条件与汇报格式",
    ],
    guardrailsZh: [
      "严禁覆盖、revert、stash 或清理无关用户的脏工作树与历史分支",
      "代码与测试完成绝不自动授予 push / merge / tag / release / 删分支权限",
      "不得静默改写他人提交作者，不得绕过客观 before/after branch-check",
    ],
    source: "skills/forgerail/references/git-lifecycle.md",
    reference: "references/git-lifecycle.md",
    operations: ["git.branch.create", "git.branch.reuse", "git.commit", "git.push", "git.merge"],
    withNaming: true,
  }),
  Object.freeze({
    id: "standard.durable-record",
    purpose: "durable-record",
    category: "core",
    title: "Durable Record Decisions",
    displayNameZh: "工程决策归档与跨仓索引",
    applicability: "Decide or update durable records, root indexes or relationships",
    summaryZh: "判断变更是否需要长期记录、定位最小归属工作区、沿用既有 ADR/OpenSpec/runbook，并维护轻量父级索引。",
    customizableZh: [
      "团队 ADR、OpenSpec、runbook、issue 的落点映射与摘要模板",
      "记录留存门槛、关联链接规范与交接恢复入口字段",
    ],
    guardrailsZh: [
      "禁止把长期记录写成低价值命令日志或聊天备份",
      "父仓禁止复制子仓全量正文，禁止编造不存在的关联路径",
      "跨仓写入与生命周期归档仍须遵守独立授权边界",
    ],
    source: "skills/forgerail/references/durable-record-decision.md",
    reference: "references/durable-record-decision.md",
    operations: ["record.decide", "record.update"],
    withNaming: false,
  }),
  Object.freeze({
    id: "standard.impact-review",
    purpose: "impact-review",
    category: "core",
    title: "Existing-Behavior Impact Review",
    displayNameZh: "改动影响评审与验证路径",
    applicability: "Complete changes affecting existing behavior",
    summaryZh: "界定受影响的已有用户/接口行为、按风险与语义选择确定性测试与语义评审，验证端到端衔接并做四段式收口。",
    customizableZh: [
      "项目核心回归命令、下游消费者 smoke 路径与必测场景清单",
      "按改动类型（API/配置/文档/脚本）对应的检查映射与汇报结构",
    ],
    guardrailsZh: [
      "禁止仅凭独立组件单测通过推断端到端用户结果成立",
      "不得以测试替代语义评审，也不得以评审跳过必需测试",
      "达标即收口，禁止无限追加评审轮次，严禁盲刷绑定来源 SHA-256",
    ],
    source: "skills/forgerail/references/impact-review.md",
    reference: "references/impact-review.md",
    operations: ["behavior.impact-review", "feature.change", "fix.change"],
    withNaming: false,
  }),
  Object.freeze({
    id: "standard.iteration-discipline",
    purpose: "iteration-discipline",
    category: "core",
    title: "Iteration And Escalation Discipline",
    displayNameZh: "验证连续失败后的推进与升级",
    applicability: "Repeated failures against verification systems, stalled progress, or a blocked critical path",
    summaryZh: "核实真实 live state、把每次尝试当可证伪假设、同类二次失败即停手止损，并准确切分自主修复与人工升级门禁。",
    customizableZh: [
      "团队升级联系人/责任归属约定、故障复测范围与升级备忘录格式",
      "面向特定 CI 或测试基础设施的已知排查入口与重试上限",
    ],
    guardrailsZh: [
      "禁止用堆叠准备产物或无关旁路工作逃避核心阻塞",
      "禁止在等待人工门禁期间越权执行外部变更或盲目重复重试",
      "不得把任务清单 checkbox 当作未经核验的事实，不得混淆修复过期记录与功能改动",
    ],
    source: "skills/forgerail/references/iteration-discipline.md",
    reference: "references/iteration-discipline.md",
    operations: ["verification.iterate", "verification.escalate"],
    withNaming: false,
  }),
  Object.freeze({
    id: "standard.engineering-mode",
    purpose: "engineering-mode",
    category: "core",
    title: "Engineering Mode And Effort Selection",
    displayNameZh: "工程投入模式与校验深度",
    applicability: "Select task effort (fast/balanced/strict), scope risk strengthening, reuse evidence, and decide when validation is sufficient",
    summaryZh: "按 fast / balanced / strict 三档选择验证与评审深度、针对具体风险做定向加固、合理复用有效证据并在达标后停手交付。",
    customizableZh: [
      "团队在 fast / balanced / strict 各档位下的常规测试、回归抽检与评审习惯",
      "针对特定高风险模块（如鉴权、删除、迁移）的定向加固用例清单与证据复用约定",
    ],
    guardrailsZh: [
      "fast / balanced / strict 合法枚举不可篡改，模式绝不授予外部操作授权或放宽强制门禁",
      "不得静默降级历史已确认的 strict 约束，漂移或非法配置必须保持 unresolved 暴露",
      "分别汇报实现完成、部署就绪、实际部署与人工业务验收，不互相替代",
    ],
    source: "skills/forgerail/references/engineering-mode.md",
    reference: "references/engineering-mode.md",
    operations: ["engineering.mode", "feature.change", "fix.change"],
    withNaming: false,
  }),
  Object.freeze({
    id: "standard.risk-and-context",
    purpose: "risk-and-context",
    category: "core",
    title: "Risk And Context Discipline",
    displayNameZh: "上下文预算、高风险确认与阶段交接",
    applicability: "Handle high-risk operations, long-running work, interruption recovery, or context-heavy tasks",
    summaryZh: "按最小必需集合控制读取上下文、在高风险操作前展示影响与回滚预览、在长任务中断或交接时留存最小可恢复摘要。",
    customizableZh: [
      "团队推荐的最小必读入口清单、高风险操作预览模板与阶段交接摘要格式",
      "针对特定环境（数据库、配置、客户可见输出）的预检与回滚核对习惯",
    ],
    guardrailsZh: [
      "破坏性删除、生产数据/配置变更、发布/回滚与对外沟通必须具备精确授权",
      "禁止为普通小动作新建第二套任务台账，禁止批量盲读无关历史日志与敏感凭据",
      "恢复工作时必须重核关键前置事实，不得把历史成功当作当前 live state",
    ],
    source: "skills/forgerail/references/risk-and-context.md",
    reference: "references/risk-and-context.md",
    operations: ["risk.handoff", "risk.assess"],
    withNaming: false,
  }),
  Object.freeze({
    id: "standard.optional-delegation",
    purpose: "optional-delegation",
    category: "core",
    title: "Optional Delegation Assessment",
    displayNameZh: "可选委派判断与宿主验收标准",
    applicability: "Assess when to delegate independent subtasks to RelayPact or host workers and verify returned artifacts",
    summaryZh: "按任务边界、输入体积、可独立验证性与总成本权衡是否委派，以最小上下文交接并由宿主保留最终集成与验收责任。",
    customizableZh: [
      "团队鼓励委派 vs 宿主直做的任务类型清单与总成本评估习惯",
      "委派简报字段、验收核对清单与耗时/返工观察记录格式",
    ],
    guardrailsZh: [
      "工具已安装不等于已启用或已获执行授权；委派绝不扩大任务权限或授予合并/发布权",
      "禁止仅以 executor 自称成功作为验收依据，宿主必须核对实际产物与检查结果",
      "禁止用委派逃避目标决策、静默切换执行路径或复制第二套任务调度系统",
    ],
    source: "skills/forgerail/references/optional-delegation.md",
    reference: "references/optional-delegation.md",
    operations: ["delegation.assess", "delegation.review"],
    withNaming: false,
  }),
  Object.freeze({
    id: "standard.workspace-health",
    purpose: "workspace-health",
    category: "pack",
    title: "Workspace Health And Convergence",
    displayNameZh: "工作区健康评审与非破坏性收口",
    applicability: "Periodic or requested workspace health review, multi-line drift assessment, and authorized non-destructive convergence",
    summaryZh: "盘点多线 Git 拓扑、版本防倒挂、消费闭环断路点与规则提炼保真度，以只读方式输出分级发现，获准后再隔离收口。",
    customizableZh: [
      "团队重点巡检清单（发布冻结标签、多仓索引健康度、自定义债务评级与报告模板）",
      "面向特定仓库结构的多线收敛检查项与周期性评审节奏",
    ],
    guardrailsZh: [
      "健康评审默认严格只读，绝不自动编辑、清理、reset 或覆盖既有脏工作树",
      "不得把单一主干干净或隔离单测通过当作端到端工作区健康",
      "所有清理、归档、推送、合并与发布动作均需各自独立授权",
    ],
    source: "skills/workspace-health-review/references/health-review.md",
    reference: "skills/workspace-health-review/references/health-review.md",
    operations: ["workspace.health-review", "workspace.closeout"],
    withNaming: false,
  }),
  Object.freeze({
    id: "standard.architecture-audit",
    purpose: "architecture-audit",
    category: "pack",
    title: "Architecture Convergence And Paradigm Audit",
    displayNameZh: "架构规划、重构评估与职责漂移审查",
    applicability: "Plan engineering structure, assess a refactor, review bounded architectural drift, or audit capability duplication",
    summaryZh: "从项目既有契约出发，围绕变化组织边界、清晰入口、复用已有能力与有意义校验，输出只读、有证据支撑的收敛建议。",
    customizableZh: [
      "团队分层与模块划分惯例、可接受的复用阈值、重构切片偏好与评审输出格式",
      "语言或框架专属的目录/入口约定与架构巡检重点",
    ],
    guardrailsZh: [
      "默认严格只读，不授权直接重构代码、删除模块、改写规则或创建外部 issue",
      "禁止仅凭文件数、目录风格或抽象层数推断冗余，必须保留真实不变式与消费者证据",
      "不创建第二套 Profile、架构台账或写回路径；实际重构走项目既有授权变更流",
    ],
    source: "skills/architecture-convergence-audit/references/engineering-paradigm.md",
    reference: "skills/architecture-convergence-audit/references/engineering-paradigm.md",
    operations: ["architecture.audit", "architecture.plan", "architecture.refactor"],
    withNaming: false,
  }),
]);

export function standardEntry(id = "standard.git-flow") {
  const entry = standardCatalog.find((item) => item.id === id);
  if (!entry) throw new Error("unknown standard practice identifier");
  return entry;
}

export function isStandardId(id) {
  return standardCatalog.some((entry) => entry.id === id);
}

export function standardByPurpose(purpose) {
  return standardCatalog.find((entry) => entry.purpose === purpose) ?? null;
}

export function identifier(value) {
  if (!/^[a-z][a-z0-9.-]{0,63}$/.test(value ?? "") || typeof value !== "string")
    throw new Error("invalid practice, purpose or operation identifier");
  return value;
}

export function revision(value) {
  if (!/^[a-f0-9]{64}$/.test(value ?? "")) throw new Error("expected a fixed revision digest");
  return value;
}

export function absolutePath(path) {
  if (!path || !isAbsolute(path) || resolve(path) !== path || realpathSync(dirname(path)) !== dirname(path))
    throw new Error("use a canonical absolute local path");
  return path;
}

export function inputText(path) {
  absolutePath(path);
  if (!lstatSync(path).isFile()) throw new Error("input must be a regular file");
  return readProjectFile(dirname(path), basename(path), contentLimit);
}

export function content({ id, purpose, title, applicability, markdown, naming = null, origin }) {
  identifier(id);
  identifier(purpose);
  for (const [text, limit] of [
    [title, 256],
    [applicability, 2048],
    [markdown, contentLimit],
  ]) {
    if (typeof text !== "string" || !text.trim() || Buffer.byteLength(text) > limit || text.includes("\0"))
      throw new Error("missing or oversized practice content");
  }
  if (naming !== null) {
    const errors = [];
    validateKnownRuleValue("git.branch.naming", naming, "naming", errors);
    if (purpose !== "git-flow" || errors.length) throw new Error("unsupported naming policy");
    naming = {
      prefixes: Object.fromEntries(
        Object.keys(portableBranchPrefixes).map((key) => [key, naming.prefixes[key]])
      ),
    };
  }
  return { id, purpose, title, applicability, markdown, naming, origin };
}

export function standard(root, id = "standard.git-flow") {
  const entry = standardEntry(id);
  const markdown = readProjectFile(root, entry.source);
  const { version } = JSON.parse(readProjectFile(root, "package.json"));
  return content({
    id: entry.id,
    purpose: entry.purpose,
    title: entry.title,
    applicability: entry.applicability,
    markdown,
    naming: entry.withNaming ? { prefixes: portableBranchPrefixes } : null,
    origin: { kind: "standard", version, source: entry.source },
  });
}

export function standardMetadata(id = "standard.git-flow") {
  const entry = standardEntry(id);
  return {
    id: entry.id,
    purpose: entry.purpose,
    category: entry.category,
    title: entry.title,
    displayNameZh: entry.displayNameZh,
    applicability: entry.applicability,
    summaryZh: entry.summaryZh,
    customizableZh: entry.customizableZh,
    guardrailsZh: entry.guardrailsZh,
    reference: entry.reference,
    defaultOperation: entry.operations[0],
    operations: [...entry.operations],
    withNaming: entry.withNaming,
  };
}

export function listStandards(root) {
  return standardCatalog.map((entry) => {
    const record = pinned(standard(root, entry.id));
    return {
      ...standardMetadata(entry.id),
      revision: record.revision,
    };
  });
}

// A project needs provenance of its selected revision, not the author's other IDs.
export function projectContent(value) {
  const { origin, ...fields } = value;
  return { ...fields, originDigest: hash(json(origin)) };
}

export function pinned(value) {
  return { revision: hash(json(projectContent(value))), content: value };
}

export function decodePinned(text, expected) {
  const value = JSON.parse(text);
  const normalized = content(value);
  if (!isDeepStrictEqual(normalized, value) || pinned(normalized).revision !== revision(expected))
    throw new Error("practice revision integrity mismatch");
  return normalized;
}
