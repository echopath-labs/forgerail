# ForgeRail Studio

独立的本地 Electron 桌面客户端，用于浏览 ForgeRail 全部 **9 套官方默认方案**、在本地受控 Markdown 个人库中一键派生并编辑定制正文（含 `git-flow` 分支前缀结构化配置与官方原版 Diff 对比），以及按项目独立预览、采纳和撤销实践。主进程通过当前源码树的 Practice CLI 执行全部校验与落盘；CLI 用户无需安装 Studio。

## 启动方式

需要支持 Practice 的 Node.js（`^22.13.0 || >=23.4.0`，验证矩阵为 Node 22 / 24）、npm 与可用桌面环境。

### 从对应版本的源码启动

```sh
cd studio
npm ci
npm run build
npm start
```

无需预先准备任何个人库或项目参数：启动后默认使用 `~/.forgerail/practices` 作为受控 Markdown 个人库，立即展示全部 9 套官方默认方案。右上角可切换简体中文、英文和日文，实践正文保留作者使用的语言。派生版本列在对应官方实践下；旧库中其他用途的正文可从兼容分组访问。随时可在界面内一键基于官方方案派生定制、切换个人库目录，或选择目标项目执行采纳预览与撤销。

### 定向参数启动（可选，向后兼容）

```sh
npm start -- --library "$LIB" --id "$ID" --workspace "$PROJECT" \
  --workspace-identity "$IDENTITY" --operation "$OP"
```

所有参数均可选。保存会写入可读的 `drafts/<id>.md` 与不可变 `revisions/<id>/<sha256>.json` 并通过 SHA-256 乐观锁防止覆盖并发修改；若你在外部编辑器中直接修改了 `drafts/<id>.md`，Studio 会自动提示并支持一键载入定版。

## 自动化验证

`npm test` 执行 TypeScript 类型检查、esbuild 打包及桌面端自动化验收，覆盖：
1. 零命令行参数启动并浏览全部 9 套官方默认方案；
2. 一键基于官方方案派生定制并编辑保存；
3. 双窗口并发编辑 `stale draft` 保护与未保存防误关确认；
4. 项目预览采纳、CLI `practice active` / `resolve` 独立核验及安全撤销。
