# ForgeRail 0.3.0 发布说明

在 Studio 中查看和编辑，或直接告诉 Codex / Cursor：“用 `$forgerail-practice-customization` 展示项目全景，把团队 ADR 记录策略应用到所选操作，先给我看差异。”两种入口通过同一套 Markdown 个人库和项目固定修订完成定制、批量采纳与回退。

发布状态以 npm 和版本化 GitHub Release 为准。源码版本、本地归档或静态检查通过不代表已发布，也不表示消费者项目已安装升级。

可视化自定义 Coding Agent 工程约束、开发指南与 ADR 决策策略的工程工作台 —— 内置 9 套官方工程治理基线，支持扩展团队自定义维度、版本固定（Pin）与按项目/操作精准下发。

在已接入的项目内运行 `forgerail studio` 即可自动连接。项目约束全景展示每项操作的生效修订。团队可从空白方案新建约束，逐项预览多个操作的规则差异，一次确认固定修订，之后也可撤销采纳。Web 与 Electron 共用编辑器。

2026-12-02 三个独立 Cursor Agent 会话分别验证了默认、定制和只读任务。定制组的 Agent Shell 能找到候选 CLI。范围见[宿主验收](adoption.zh-CN.md#宿主支持)。

确认精确版本发布后再安装：

```sh
npm install --global @echopath-labs/forgerail@0.3.0
forgerail validate
forgerail init --workspace .
```

最后一条命令只预览计划。既有项目须明确评审升级；npm安装本身不证明发现或原生Plugin激活。`.forgerail/`保存有限安装元数据而非持久任务治理；每个外部 Capability Pack 分别安装与发现。

## 维护者发布流程

准备工作不授权公开集成、tag、发布或生命周期变化。最终源码与实际安装归档须在 Node.js 22 和 24 运行 `npm run test:maintainer`；接受的 Core 摘要必须继续匹配最终源码；未匹配时发布门禁保持失败。[当前 runbook](release.zh-CN.md)约束后续获授权执行，包括 staged npm publishing 和 owner 本人批准。

公共候选是已观测远端 `main` 的普通子 commit。基于该基线通过源码投影准备 `release/0.3.0` 分支；必要修正使用普通的 source-first successor commit，不改写已批准历史。Draft PR base 与 publication comparison baseline 继续绑定已观测远端 `main`，如有并发变动则重新核验。

合并前取得真实 Agent bot review，优先 Codex，其次团队配置的 bot。CI 和自查不能替代评审；采纳的问题修正后，确保评审覆盖最终 head。没有可用 bot 时由 owner 决定后续。合并后的公共 `main` tree 必须等于最终批准的 projection tree，之后才可执行已获授权的发布。

`remote_integration_approval` 覆盖具体公开 PR 与合并；`release_approval` 覆盖精确 tag `v0.3.0`、以 public access 和 npm `latest` 暂存的 `@echopath-labs/forgerail@0.3.0`，以及对应正式 GitHub Release。上传 stage 不等于发布：先核对 staged 元数据及回下载归档与批准字节一致，再由 owner 本人完成网页批准与 2FA；Agent 不代替 owner 批准。registry 回读与匿名下载须匹配批准归档，之后才能声称发布。同一明确请求可覆盖其中多个精确动作，每个门禁均须取得精确目标与动作的授权。

`lifecycle_change_approval` 单独处理：本版不授权 AGW 退役或活跃消费者迁移。不得撤回既有发布或移动不可变 tag；必要时单独批准修正版。Directory 提交继续暂缓且未获批准。
