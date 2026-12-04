import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, realpath, mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { _electron } from 'playwright-core';

const require = createRequire(import.meta.url);
const appDir = fileURLToPath(new URL('.', import.meta.url));
const cli = fileURLToPath(new URL('../plugins/forgerail/scripts/forgerail.mjs', import.meta.url));
const flags = options =>
  Object.entries(options).flatMap(([key, value]) => ['--' + key, value]);

function practice(action, options = {}) {
  return JSON.parse(
    execFileSync(process.execPath, [cli, 'practice', action, ...flags(options)], {
      encoding: 'utf8',
      env: { ...process.env, DO_NOT_TRACK: '1', FORGERAIL_TELEMETRY: '0' },
    })
  );
}

test('zero-arg launch browses all 9 official standards, derives & edits in Markdown library, adopts, guards concurrent edits, and withdraws', async t => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'fr-studio-')));
  const apps = [];
  t.after(async () => {
    try {
      await Promise.all(
        apps.map(async app => {
          try {
            const proc = app.process();
            if (proc && proc.exitCode === null && !proc.signalCode) {
              await app
                .evaluate(({ dialog }) => {
                  dialog.showMessageBoxSync = () => 1;
                })
                .catch(() => {});
              await app.close();
            }
          } catch {}
        })
      );
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  const workspace = join(base, 'project');
  await mkdir(workspace);
  const library = join(base, 'personal-lib');
  const fakeHome = join(base, 'home');
  await mkdir(fakeHome);

  // 1. Zero-argument launch (no --library, no --workspace, no --id): must show all 9 official standards!
  const zeroArgApp = await _electron.launch({
    executablePath: process.env.STUDIO_TEST_ELECTRON || require('electron'),
    args: ['--user-data-dir=' + join(base, 'zero'), appDir],
    env: { ...process.env, HOME: fakeHome, DO_NOT_TRACK: '1', FORGERAIL_TELEMETRY: '0' },
  });
  apps.push(zeroArgApp);
  const zeroPage = await zeroArgApp.firstWindow();
  await zeroPage.getByText('Git 分支、提交与集成节奏').first().waitFor();
  for (const label of [
    '工程决策归档与跨仓索引',
    '改动影响评审与验证路径',
    '验证连续失败后的推进与升级',
    '工程投入模式与校验深度',
    '上下文预算、高风险确认与阶段交接',
    '可选委派判断与宿主验收标准',
    '工作区健康评审与非破坏性收口',
    '架构规划、重构评估与职责漂移审查',
  ]) {
    await zeroPage.getByRole('button', { name: new RegExp(label) }).waitFor();
  }
  await zeroPage.getByText('不可被实践正文覆盖的内核红线').waitFor();
  assert.equal(await zeroPage.getByRole('button', { name: '新建空白方案' }).count(), 0);
  await zeroPage.getByRole('button', { name: '基于官方方案定制并编辑' }).click();
  await zeroPage.getByRole('button', { name: '创建副本并开始编辑' }).click();
  const newBody = zeroPage.getByLabel('实践正文');
  await newBody.fill('Unsaved original practice');
  zeroPage.on('dialog', () => {}); // Electron handles beforeunload via will-prevent-unload.
  await zeroArgApp.evaluate(({ dialog }) => {
    globalThis.closeAttempts = 0;
    dialog.showMessageBoxSync = (_window, options) => {
      globalThis.closeAttempts++;
      return options.cancelId;
    };
  });
  await zeroArgApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await zeroPage.waitForFunction(() => document.querySelector('#guide-editor')?.value === 'Unsaved original practice');
  for (let i = 0; i < 80 && !(await zeroArgApp.evaluate(() => globalThis.closeAttempts)); i++)
    await new Promise(done => setTimeout(done, 25));
  assert.equal(await zeroArgApp.evaluate(() => globalThis.closeAttempts), 1);
  assert.equal(await newBody.inputValue(), 'Unsaved original practice');
  await zeroArgApp.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 1; });
  const zeroClosed = zeroPage.waitForEvent('close');
  await zeroArgApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await zeroClosed;

  // 2. Launch with library + workspace (still without pre-creating any practice or identity file).
  async function open(name, extraArgs = {}) {
    const app = await _electron.launch({
      executablePath: process.env.STUDIO_TEST_ELECTRON || require('electron'),
      args: ['--user-data-dir=' + join(base, name), appDir, ...flags({ library, workspace, ...extraArgs })],
      env: { ...process.env, HOME: fakeHome, DO_NOT_TRACK: '1', FORGERAIL_TELEMETRY: '0' },
    });
    apps.push(app);
    const page = await app.firstWindow();
    await page.getByText('ForgeRail Studio').first().waitFor();
    return { app, page };
  }

  const forbiddenLibrary = join(workspace, 'personal-lib');
  execFileSync('git', ['init', '-q', workspace]);
  const { app: invalidApp, page: invalidPage } = await open('invalid-library', { library: forbiddenLibrary });
  await assert.rejects(
    invalidPage.evaluate(() => window.studio.previewAdopt({ id: 'standard.git-flow', isStandard: true })),
    /outside project worktrees/
  );
  assert.deepEqual(await readdir(workspace), ['.git']);
  await invalidApp.close();

  const { app: firstApp, page: one } = await open('one');
  // Select official impact-review and derive a custom Chinese practice directly from GUI!
  await one.getByRole('button', { name: /改动影响评审与验证路径/ }).click();
  await one.getByRole('button', { name: '基于官方方案定制并编辑' }).click();
  await one.getByRole('button', { name: '创建副本并开始编辑' }).click();
  const editor = one.getByLabel('实践正文');
  await editor.waitFor();
  const customBody = '# 团队改动影响评审\n\n1. 修改核心导出函数后必须执行 `npm run verify:consumer-smoke`。\n2. 达标即停手。\n';
  await editor.fill(customBody);
  const language = one.getByRole('combobox');
  await language.selectOption('ja');
  await one.getByRole('button', { name: 'リビジョンを保存' }).waitFor();
  assert.equal(await one.getByLabel('プラクティス本文', { exact: true }).inputValue(), customBody);
  await language.selectOption('en');
  await one.getByRole('button', { name: 'Save revision' }).waitFor();
  assert.equal(await one.getByRole('group', { name: 'Behavior impact review' }).locator('button.variant').count(), 1);
  await language.selectOption('zh-CN');
  await one.getByRole('button', { name: '保存修订' }).click();
  await one.getByText('新修订已保存至个人库', { exact: false }).waitFor();

  // Confirm human-readable Markdown file exists on disk in managed Markdown library.
  const onDiskMd = await readFile(join(library, 'drafts', 'team.impact-review.md'), 'utf8');
  assert.equal(onDiskMd, customBody);

  // Confirm Diff view works against official standard.
  await one.getByRole('button', { name: '与官方原版对比' }).click();
  await one.locator('.diff-add').first().waitFor();
  await one.getByRole('button', { name: '阅读正文' }).click();

  // Open a second window on the same derived practice before editing in window one to verify stale-draft guard.
  const { app: staleApp, page: two } = await open('two', { id: 'team.impact-review' });
  await two.getByRole('button', { name: '编辑正文' }).click();

  // Window one edits & saves v2, then previews and adopts into workspace.
  await one.getByRole('button', { name: '编辑正文' }).click();
  const draftPath = join(library, 'drafts', 'team.impact-review.md');
  await writeFile(draftPath, 'External IDE edit');
  await one.getByLabel('实践正文').fill('Unsaved Studio edit');
  await one.getByRole('button', { name: '保存修订' }).click();
  await one.getByText('保存冲突（stale draft）', { exact: false }).waitFor();
  assert.equal(await readFile(draftPath, 'utf8'), 'External IDE edit');
  assert.equal(await editor.inputValue(), 'Unsaved Studio edit');
  one.on('dialog', dialog => dialog.accept());
  const reloadExternal = async () => {
    await one.getByRole('button', { name: '重新读取' }).click();
    await one.getByRole('button', { name: '载入外部修改并定版' }).click();
  };
  await reloadExternal();
  assert.equal(await editor.inputValue(), 'External IDE edit');
  await editor.fill('Studio continuation');
  await writeFile(draftPath, 'Second IDE edit');
  await one.getByRole('button', { name: '保存修订' }).click();
  await one.getByText('保存冲突（stale draft）', { exact: false }).waitFor();
  assert.equal(await readFile(draftPath, 'utf8'), 'Second IDE edit');
  assert.equal(await editor.inputValue(), 'Studio continuation');
  await reloadExternal();
  assert.equal(await editor.inputValue(), 'Second IDE edit');
  await one.getByLabel('实践正文').fill(customBody + '\n3. 附带输出烟雾测试退出码。\n');
  await one.getByRole('button', { name: '保存修订' }).click();
  await one.getByText('新修订已保存至个人库', { exact: false }).waitFor();

  await one.getByRole('group', { name: '改动影响评审与验证路径' }).locator('button.variant').click();
  await one.getByRole('combobox').selectOption('ja');
  await one.getByRole('button', { name: '採用内容を確認' }).click();
  await one.getByRole('button', { name: '採用を確定' }).click();
  await one.getByText('採用しました · 受領記録', { exact: false }).waitFor();
  await one.getByRole('combobox').selectOption('zh-CN');

  // Independently verify via CLI `practice active` that single-source override is live!
  const active = practice('active', { workspace, purpose: 'impact-review' });
  assert.equal(active.status, 'selected');
  assert.equal(active.practices[0].overrideMode, 'replace-reference');
  assert.equal(active.practices[0].replacesReference, 'references/impact-review.md');
  assert.match(active.practices[0].content.markdown, /附带输出烟雾测试退出码/);

  const receipts = (await readdir(library)).filter(name => name.startsWith('adoption-'));
  assert.equal(receipts.length, 1);

  // Window two attempts competing edit against stale base revision: must reject & preserve user's unsaved text.
  await two.bringToFront();
  await two.getByLabel('实践正文').fill('Competing concurrent edit');
  assert.equal(await two.getByLabel('实践正文').inputValue(), 'Competing concurrent edit');
  await two.getByRole('button', { name: '保存修订' }).click();
  await two.getByText('stale draft', { exact: false }).waitFor();
  assert.equal(await two.getByLabel('实践正文').inputValue(), 'Competing concurrent edit');

  // Verify native close-protection dialog prevents losing unsaved draft.
  two.on('dialog', () => {});
  await staleApp.evaluate(({ dialog }) => {
    globalThis.prompts = 0;
    dialog.showMessageBoxSync = (_window, options) => {
      globalThis.prompts++;
      return options.cancelId ?? 0;
    };
  });
  await staleApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await assert.doesNotReject(async () => {
    for (let i = 0; i < 80; i++) {
      if ((await staleApp.evaluate(() => globalThis.prompts)) === 1) return;
      await new Promise(done => setTimeout(done, 25));
    }
    throw new Error('missing discard confirmation');
  });
  assert.equal(await two.getByLabel('实践正文').inputValue(), 'Competing concurrent edit');
  await staleApp.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 1;
  });
  const closed = two.waitForEvent('close');
  await staleApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;

  // Window one previews and withdraws the adopted practice, verifying clean retraction back to unselected.
  await one.getByRole('button', { name: '预览撤销' }).click();
  await one.getByText('核对撤销变更').waitFor();
  await one.getByRole('button', { name: '确认撤销' }).click();
  await one.getByText('已从项目撤销该实践选择', { exact: false }).waitFor();

  const afterWithdraw = practice('active', { workspace, purpose: 'impact-review' });
  assert.equal(afterWithdraw.status, 'unselected');

  // Verify structured git-flow branch prefix editing in GUI syncs naming.prefixes to project adoption.
  await one.getByRole('button', { name: /Git 分支、提交与集成节奏/ }).click();
  await one.getByRole('button', { name: '基于官方方案定制并编辑' }).click();
  await one.getByRole('button', { name: '创建副本并开始编辑' }).click();
  await one.getByLabel('feature 前缀（逗号分隔）').fill('story/');
  await one.getByRole('button', { name: '保存修订' }).click();
  await one.getByText('新修订已保存至个人库', { exact: false }).waitFor();
  await one.getByRole('button', { name: '预览采纳' }).click();
  await one.getByRole('button', { name: '确认采纳' }).click();
  await one.getByText('已采纳 · 回执', { exact: false }).waitFor();
  const activeGitFlow = practice('active', { workspace, purpose: 'git-flow' });
  assert.equal(activeGitFlow.status, 'selected');
  assert.deepEqual(activeGitFlow.practices[0].content.naming.prefixes.feature, ['story/']);
  // A library switch invalidates the old editing target and both live previews.
  const secondLibrary = join(base, 'second-library');
  await cp(library, secondLibrary, { recursive: true });
  const foreignDraft = join(secondLibrary, 'drafts/team.git-flow.md');
  const beforeSwitch = await readFile(foreignDraft, 'utf8');
  await one.getByRole('button', { name: '预览撤销' }).click();
  await one.getByText('核对撤销变更').waitFor();
  await firstApp.evaluate(({ dialog }, target) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] });
  }, secondLibrary);
  await one.getByRole('button', { name: '切换个人库' }).click();
  await one.getByText('已切换个人库目录', { exact: false }).waitFor();
  assert.equal(await one.getByText('核对撤销变更').count(), 0);
  assert.equal(await one.getByRole('button', { name: '编辑正文' }).count(), 0);
  await assert.rejects(one.evaluate(() => window.studio.applyWithdraw({})), /请先预览/);
  await assert.rejects(one.evaluate(() => window.studio.applyAdopt({})), /请先预览/);
  assert.equal(await readFile(foreignDraft, 'utf8'), beforeSwitch);

  // This independent library lacks the receipt that permits removing the last managed Profile.
  for (const entry of await readdir(secondLibrary)) {
    if (entry.startsWith('adoption-') && entry.endsWith('.json')) await rm(join(secondLibrary, entry));
  }
  await one.getByRole('button', { name: '预览撤销' }).click();
  await one.getByText(/切回首次采纳时使用的个人库/).waitFor();
  assert.equal(practice('active', { workspace, purpose: 'git-flow', operation: 'git.branch.create' }).status, 'selected');
  await firstApp.evaluate(({ dialog }, target) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] });
  }, library);
  await one.getByRole('button', { name: '切换个人库' }).click();
  await one.getByText('已切换个人库目录', { exact: false }).waitFor();
  await one.getByRole('button', { name: '预览撤销' }).click();
  await one.getByText('核对撤销变更').waitFor();

  const snapshot = join(workspace, 'docs/practices', activeGitFlow.practices[0].revision + '.json');
  await writeFile(snapshot, 'changed');
  await one.getByRole('button', { name: '重新读取' }).click();
  await one.getByText(/无法核验已采纳实践：git-flow.*source-drift/).waitFor();
  assert.equal(await one.getByText(/当前项目未采纳任何自定义实践/).count(), 0);

});
