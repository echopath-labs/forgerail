# ForgeRail v0.3.0

可视化自定义 Coding Agent 工程约束、开发指南与 ADR 决策策略的工程工作台 —— 内置 9 套官方工程治理基线，支持扩展团队自定义维度、版本固定（Pin）与按项目/操作精准下发。

在 Studio 中查看和编辑，或直接告诉 Codex / Cursor：“用 `$forgerail-practice-customization` 展示项目全景，把团队 ADR 记录策略应用到所选操作，先给我看差异。”两种入口通过同一套 Markdown 个人库和项目固定修订完成定制、批量采纳与回退。

![ForgeRail Studio · Project overview](assets/studio-overview.png)

[English](README.md)

## 为什么需要 ForgeRail？

手写在多个 AGENTS.md 或 CLAUDE.md 中的团队规则需要逐处核对。固定模板便于起步，却难以表达不同项目的分支前缀和 ADR 记录时机。Studio 支持从官方指南派生、编辑正文、查看差异，再把同一修订批量固定到选定项目的多个操作。团队也可以从空白创建自己的设计系统规范。

## 快速上手

在项目目录运行：

```sh
npm install --global @echopath-labs/forgerail@0.3.0
forgerail studio
```

也可以在项目中直接告诉 Agent：“用 $forgerail-practice-customization 查看全景，按操作预览团队分支前缀和 ADR 策略的变更，等我确认后再应用。”

在本地 Web 工作台连接项目和个人库。CLI 用户可运行 `forgerail init --workspace .` 预览项目接入。核对文件变更并明确确认后，将计划中的 `planSha256` 代入 `forgerail init --workspace . --apply <planSha256>`，再以 `forgerail doctor --workspace .` 核验绑定。目标项目不需要添加 package.json、node_modules 或 .forgerail/ 才能使用独立 Skill。完成宿主接入后，可直接要求「用 $forgerail 核对本次改动的验证范围」。

[Electron Studio](https://github.com/echopath-labs/forgerail/blob/main/studio/README.md)

## 九套官方工程基线

| 基线 | 来源 | 示例操作 |
| --- | --- | --- |
| Git 分支、提交与集成节奏 | Core | `git.branch.create` |
| 工程决策归档与跨仓索引 | Core | `record.decide` |
| 改动影响评审与验证路径 | Core | `behavior.impact-review` |
| 验证连续失败后的推进与升级 | Core | `verification.iterate` |
| 工程投入模式与校验深度 | Core | `engineering.mode` |
| 上下文预算、高风险确认与阶段交接 | Core | `risk.handoff` |
| 可选委派判断与宿主验收标准 | Core | `delegation.assess` |
| 工作区健康评审与非破坏性收口 | Pack | `workspace.health-review` |
| 架构规划、重构评估与职责漂移审查 | Pack | `architecture.audit` |

团队自定义 purpose 与官方基线分别展示，固定后可按 operation 查询。

## Skills

| Skill | 适用场景 | 默认效果 |
| --- | --- | --- |
| `$forgerail` | 启动或治理一个非简单工程任务 | 给出任务、范围、审批和验证边界 |
| `$forgerail-workspace-diagnosis` | 需要快速理解当前工作区 | 优先沿用已有习惯的有界只读诊断 |
| `$workspace-health-review` | 复核恢复、所有权和治理债务 | 独立的只读工作区健康复核 |
| `$forgerail-practice-customization` | 用自然语言定制约束、指南与 ADR 策略 | 预览后确认固定或撤销 |
| `$architecture-convergence-audit` | 评估职责重复、工程范式或限定范围的架构漂移 | 独立的只读 owner 与最小边界审计 |

## 验证与宿主支持矩阵

Web 与 Electron 的 Playwright 验收覆盖修订、批量采纳及撤销。Cursor IDE 的共享 Core 证据限于 2026-12-02 的默认、定制和只读任务样本。原生 Plugin 激活及其他宿主路径请查阅各自的证据范围。

[Host support](docs/adoption.zh-CN.md) · [Installation](docs/installation.zh-CN.md) · [Release 0.3.0](docs/release-0.3.0.zh-CN.md) · [License](LICENSE)
