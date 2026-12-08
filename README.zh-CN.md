<p align="center">
  <img src="assets/forgerail-logo.svg" alt="ForgeRail" width="520">

</p>

<h1 align="center">ForgeRail</h1>

CLI 遥测可选，默认关闭。

<p align="center"><strong>面向 Coding Agent 的工程引航与治理框架：不替代 Agent，也不替代项目已有工作方式。</strong></p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="docs/installation.zh-CN.md">安装</a> ·
  <a href="docs/adoption.zh-CN.md">采用</a> ·
  <a href="https://github.com/echopath-labs/forgerail/issues">Issues</a> ·
  <a href="CHANGELOG.md">变更记录</a>
</p>

> **版本：** `0.2.1` / `v0.2.1`。发布状态以 npm 和版本化 GitHub Release 为准。下方命令仅在核实精确版本已发布后适用。原生 Plugin 激活仍未验证。

> **沿用的指导范围：**按任务判断结果导向的适用性，保留目标衔接、关键不确定性的早期验证与精简恢复信息。精确 Core 已于 2026-12-02 通过有界 Cursor IDE 证据复核；程序化检查不代表真实浏览器或人工验收。见[发布说明](docs/release-0.2.1.zh-CN.md)及[证据限制](docs/adoption.zh-CN.md#宿主支持)。

规则冲突预检是各能力共用的 Host Agent 指引：按需检查可见规则、复用有效决定，只对影响当前动作的未决取舍提醒用户。用户批准不能绕过宿主强制限制；ForgeRail 不提供配置修改机制。见[规则解析](skills/forgerail/references/profile-resolution.md)。

**0.2.1 指导：**在适用时围绕用户或消费者的最小连贯结果推进，同时保留技术子任务和宿主判断。用户改向时承接未完成验收，沿最短有效反馈路径尽早核对关键不确定性，恢复信息以精简且有证据的上下文为准。这些原则对所有工程模式适用，不强制每次执行UI链路、额外报告，也不增加配置或运行时。授权、数据保护和既有强制门禁继续保留。见[发布说明](docs/release-0.2.1.zh-CN.md)。

## 为什么需要 ForgeRail？

Coding Agent 很擅长执行任务，真正困难的是让执行始终忠于真实项目：

- 这个变更究竟属于哪个仓库、哪个任务？
- 项目已有的 instructions、规格、决策和 CI 规则有哪些？
- Agent 可以读取或修改什么，哪些事情仍需人类决定？
- 哪些证据足以证明结果，下一个 Agent 应该从哪里恢复？

ForgeRail 帮助 Agent 在扩大范围前回答这些问题。它观察工作区，优先沿用项目已有习惯，只在有证据时建议最小治理层级，并核验可观察结果。**Agent 负责做事，ForgeRail 负责引航，人类负责判断。**

ForgeRail 不是自动执行器，不替代 OpenSpec 或 `AGENTS.md`，不提供安全保证，也不会要求简单项目为了治理而增加不必要流程。

## 五分钟快速开始

**把接入任务交给你正在使用的 Coding Agent。**在目标项目工作区复制下面整段提示词。你只需给出目标；Agent 负责阅读文档、选择当前宿主实际支持的路径、执行并回传证据。下面的 Codex 项目接入命令是其中一种已发布路径，其他宿主的支持状态须分别核对。

```text
先确认 npm 与版本化 GitHub Release 已发布 ForgeRail 0.2.1，再在当前项目工作区接入 https://github.com/echopath-labs/forgerail/tree/v0.2.1 对应的精确版本，让后续工程任务能按项目规则使用它。先阅读该 tag 或精确 npm 包内同版本的安装与采用说明，不用 main 分支的未来版本命令。检查当前 Agent 宿主、Node.js、已有接入、项目规则和 Git 状态，再选择该版本对当前宿主实际支持的方式。安装来源固定为 @echopath-labs/forgerail@0.2.1；若全局已有不同版本，不要替换它：Codex 项目接入的 CLI 可用精确版本 npm exec，其他宿主的显式 Skill 加载应从独立工具目录找到确切包路径。若使用 Codex 项目接入，先展示只读计划并核对受管内容，在本次授权内执行，再做离线检查；其他宿主不要把显式加载说成自动发现。保留用户文件；遇到同名未知来源、漂移或规则冲突时，说明具体阻碍，不要强行覆盖。

接入后分别验证包和项目文件、宿主发现、具体工程任务中的实际行为。尽可能在新任务中用安全、可回退的小任务测试；不要为测试修改无关内容或执行 push、合并、发布。若无法新开任务，给我可复制的测试提示词，并把未完成的验证标为未验证。最后报告实际版本与来源、修改的文件、检查结果、适用与不适用的触发场景，以及当前宿主仍未验证的能力。
```

Agent 如何选择接入路径、如何回报验收，以及 Codex 的具体命令见[面向 Agent 的安装与验证教程](docs/installation.zh-CN.md#把接入任务交给-agent)。

下面的手动步骤用于只读体验；上方提示词会按宿主的已验证支持状态选择接入方式。

### 1. 通过 npm 安装 0.2.1

运行环境需要 Node.js 22.x（至少 22.13.0），或 Node.js 23.4.0 及以上。先核对现有全局版本；若其他项目依赖不同版本，使用下方 `npx` 路径或独立工具目录。适合全局安装时固定精确版本：

```bash
npm install --global @echopath-labs/forgerail@0.2.1
forgerail validate
forgerail diagnose --workspace .
```

目标项目不需要新增 `package.json`、`node_modules` 或 `.forgerail/`。本轮暂不注册Codex市场；目前没有免Node运行时的独立二进制。

### 2. 按需加载工程指导

安装包带有四个Skill。仅在全局安装确为 0.2.1 时用 `npm root --global` 找包；若保留其他全局版本，先把 0.2.1 装在独立工具目录。向已有Agent提供该精确包内 `skills/forgerail/SKILL.md` 的绝对路径，要求按项目已有规则做只读评估。注明从npm安装包 `explicit_source` 加载；npm不会自动注册原生Plugin。详见[安装与Agent加载说明](docs/installation.zh-CN.md)。

### 3. 判断结果

ForgeRail 应该返回：

- 它能够验证的工作区与任务边界；
- 当前适用的治理来源和仍未解决的冲突；
- 最小的建议采用层级；
- 验证依据以及明确没有执行的动作；
- 最多一个当前需要人类确认的下一项决定。

在上述只读体验中，如果它直接写入文件、创建 `.forgerail/`、执行远端动作，或把“已经安装”误当成“已经批准”，请提交 bug。上方提示词已明确授权的项目接入另按计划执行。

### 接入后，直接描述你的任务

你不必先记住 Skill 名称。给 Agent 说清目标和边界，让它按项目规则选择需要的指导：

| 你可以这样说 | 对应的指导 |
| --- | --- |
| “请修复这个缺陷，保留现有改动，验证后告诉我结果。” | 非简单工程任务使用 Core 治理 |
| “先只读检查这个工作区的规则与冲突，再建议下一步。” | 工作区诊断 |
| “评估这次重构是否造成职责重复或依赖边界漂移。” | 架构收敛审计 |
| “复盘工作区的恢复风险和长期治理问题。” | 健康复核 |

Agent 应按实际触发条件选择能力；安装成功并不能保证宿主在每次任务中自动发现 Skill。

项目可按作用域采纳工程实践，见 [Practice CLI 使用说明](docs/practices.md)。

## ForgeRail Studio

可选桌面编辑器提供 9 套官方方案。你可以在受控 Markdown 个人库中派生和编辑方案，预览渲染结果、对比未保存正文与已保存修订，并按项目和操作预览采纳。面板会检查项目绑定和宿主 PATH 中的 CLI。CLI 用户无需安装 Studio。桌面端从对应版本的公开源码目录按锁文件安装并启动。[Studio 启动说明](https://github.com/echopath-labs/forgerail/blob/main/studio/README.md)

## 包含哪些能力？

| Skill | 适用场景 | 默认效果 |
| --- | --- | --- |
| `$forgerail` | 启动或治理一个非简单工程任务 | 给出任务、范围、审批和验证边界 |
| `$forgerail-workspace-diagnosis` | 需要快速理解当前工作区 | 优先沿用已有习惯的有界只读诊断 |
| `$workspace-health-review` | 复核恢复、所有权和治理债务 | 独立的只读工作区健康复核 |
| `$architecture-convergence-audit` | 评估职责重复、工程范式或限定范围的架构漂移 | 独立的只读 owner 与最小边界审计 |

**自 0.1.0 起已包含：**现有架构审计新增可选[工程范式指导](skills/architecture-convergence-audit/references/engineering-paradigm.md)，用于规划、重构评估和限定范围的架构漂移复盘。以项目已确认的选择为依据，不强制语言或目录结构，保持只读。

如果其他已安装 Plugin 定义了同名短 Skill，请使用 Codex 显示的完整 namespaced Skill 名称。

### 可选 Capability Pack Plugins

以下能力具有不同的认证、风险和生命周期边界，因此独立分发：

- `forgerail-github-rulesets`
- `forgerail-release-safety`
- `forgerail-thread-closure`
- `forgerail-cross-workspace-orchestration`

安装 ForgeRail 主 Plugin 不会自动安装、启用、认证、调用或批准它们。详情见[外部 Capability Packs](docs/external-capability-packs.md)。

## 渐进式采用

ForgeRail 将“能力可用”和“项目采用”分开：

| 层级 | 会修改项目什么？ | 适用场景 |
| --- | --- | --- |
| Plugin Only | 什么都不修改 | 默认方式；偶尔使用引导或诊断 |
| Lightweight Adoption | 一个经过评审的 managed instruction block，或 `FORGERAIL.md` 绑定 | 反复使用且长期指导确有价值 |
| Persisted Governance | 0.2.1 不包含 | 只有机器配置具有明确 owner、迁移和删除规则后才考虑 |

ForgeRail 不会自行应用 Lightweight Adoption。Agent 必须展示精确路径与内容、核对当前授权、保护无关内容、在新任务中验证结果并返回 Receipt；当前请求已明确授权的接入无需重复确认。详情见[渐进式采用](docs/adoption.zh-CN.md)。

## 工作方式

ForgeRail 组合四层能力，但不会要求每个项目都持久化这些层：

1. **Core governance**：可移植的范围、权限、证据、验证和收口规则；
2. **Capability Packs**：只有相关时才选择的独立领域能力；
3. **Effective Workspace Profile**：默认从项目已有来源动态计算；
4. **Temporary Task Envelope**：当前任务的边界、允许范围、审批、检查和回传契约。

宿主 instructions 文件只是 Adapter，不是 ForgeRail Core。OpenSpec、ADR、项目文档、CI 和代码继续拥有各自事实。深入说明见 [Control Profile 合同](docs/control-profile-contracts.zh-CN.md)、[Task 合同](docs/control-task-contracts.zh-CN.md)和[权限与验证合同](docs/control-authority-validation-contracts.zh-CN.md)。

## 可选 CLI

npm 包为维护者和 CI 提供确定性校验与诊断，**不是** Agent Plugin 或目标项目的必需条件。

```bash
npx --yes @echopath-labs/forgerail@0.2.1 validate
npx --yes @echopath-labs/forgerail@0.2.1 diagnose --workspace .
```

正式包是带组织 scope 的 `@echopath-labs/forgerail`。不带 scope 的 `forgerail` 只是名称占位，不是安装来源。

## 文档

- [安装、验证、升级与排错](docs/installation.zh-CN.md)
- [渐进式项目采用](docs/adoption.zh-CN.md)
- [Capability Pack 边界](docs/external-capability-packs.md)
- [Pack 开发](docs/pack-authoring.md)
- [从 Agent Workflow Governance 迁移](docs/migration-from-agw.md)
- [架构验收](docs/architecture-acceptance.md)
- [Project Profile 声明合同](docs/project-profile-contract.zh-CN.md)
- [0.2.1 发布说明](docs/release-0.2.1.zh-CN.md)

详见[产品边界与当前能力状态](docs/product-boundary.zh-CN.md)。[Cursor 执行器实验](docs/cursor-local-executor-canary.zh-CN.md)已退出。本版 Core 已于 2026-12-02 通过有界[共用 Core Cursor IDE Agent 路径](docs/adoption.zh-CN.md#宿主支持)的精确树验收；Cursor Rule 回退路径仍为 `profile-only`，历史 0.1.6 adapter 不改写。

## 项目状态

ForgeRail 0.2.1 提供 npm 包，供 Agent 显式加载包内 Skill。从 Plugin Only 开始，持久项目绑定另行评审：

- Codex 可显式加载包内指导；原生 Plugin 激活尚未验证。Claude Code 保持 `profile-only`；2026-12-02 核对的三个全新 Cursor IDE 会话转录验证了 0.2.0 项目本地精确 Core 的默认、定制与只读路径。定制组能在 Agent Shell 中找到候选 CLI。广义 Cursor CLI 与 Cloud Agent 行为仍未验证。
- 持久化 `.forgerail/` 治理仍延期；
- 外部 Capability Packs 继续独立安装、显式调用；
- 当前采用 npm 安装，Codex 市场注册与 Universal Plugins Directory 上架暂缓；
- 缺陷通过新版本 forward fix，不改写已发布 tag 或 package。

发布状态以 npm 和版本化 GitHub Release 为准；版本范围见[变更记录](CHANGELOG.md)。

## 贡献与支持

提交 PR 前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。可复现 bug、产品建议和文档问题使用仓库 Issue 表单；使用问题和排错从 [SUPPORT.md](SUPPORT.md) 开始。

安全漏洞请按 [SECURITY.md](SECURITY.md) 私下报告。不要在 Issue 中提交凭据、私有项目记忆、生产配置、客户数据或未脱敏 Receipt。

社区参与遵守 [Code of Conduct](CODE_OF_CONDUCT.md)。

## 许可证

ForgeRail 使用 [Apache License 2.0](LICENSE)，署名信息见 [NOTICE](NOTICE)。

## 可选项目接入能力

0.1.5 引入的可选 Codex 项目接入闭环保留在 0.2.1；旧版 0.1.4 尚不包含这些命令。见 [项目接入与恢复](docs/project-adoption.zh-CN.md)。原有只读评估与显式 Skill 加载继续可用。

## 可选 Project Profile

ForgeRail 0.2.1 保留 0.1.9 的可靠性修复，以及 0.1.8 引入的可选项目自有 `.forgerail/project-profile.json`、显式激活/移除及只读 provider 身份预检。已发布 0.1.7 不包含这些命令；身份匹配不产生外部操作授权。生命周期和宿主验证范围见 [Project Profile 契约](docs/project-profile-contract.zh-CN.md)。

## Outcome Gate — Experimental / Opt-in

可选 `forgerail outcome-gate` 通过 `capture / unchanged / run / check` 核验明确文件约束及本地 Node 验证结果。它不是默认门禁或完整任务验收。见[用法与限制](docs/outcome-gate.md)。

## 遥测

遥测默认关闭。运行 `forgerail telemetry status` 查看当前状态。详见[控制方式、事件字段与隐私说明](docs/telemetry.md)。
