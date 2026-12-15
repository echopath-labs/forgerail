import { activePractices, changeSelection, projectBranchPrefixes } from './practice-project.mjs';
import { inputText, standardByPurpose, standardCatalog } from './practice-content.mjs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { readProjectFile } from './project-state.mjs';
import { projectProfilePath } from './project-profile.mjs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
const cli = fileURLToPath(new URL('../forgerail.mjs', import.meta.url));
const execFileAsync = promisify(execFile);
const node = process.versions.electron ? 'node' : process.execPath;
async function directory(input) {
  const canonical = await fs.realpath(input);
  if (!(await fs.stat(canonical)).isDirectory()) throw new Error('Expected a directory');
  return canonical;
}

export function createStudio(values, pickDirectory) {
  let language = 'zh-CN';
  const t = (zh, en, ja) => language === 'en' ? en : language === 'ja' ? ja : zh;
  const state = {
    library: typeof values.library === 'string' && values.library ? values.library : path.join(os.homedir(), '.forgerail', 'practices'),
    initialId: typeof values.id === 'string' && values.id ? values.id : null,
    workspace: typeof values.workspace === 'string' && values.workspace ? values.workspace : null,
    workspaceIdentity: typeof values['workspace-identity'] === 'string' && values['workspace-identity'] ? values['workspace-identity'] : null,
    defaultOperation: typeof values.operation === 'string' && values.operation ? values.operation : null,
    pendingAdopt: null,
    pendingWithdraw: null,
  };

  function sha256(text) {
    return createHash('sha256').update(text).digest('hex');
  }

  function checkProjectBoundary(target, workspace) {
    if (!workspace) return;
    const relative = path.relative(workspace, target);
    if (!relative || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)))
      throw new Error('keep the personal library outside project worktrees');
  }

  async function resolveLibraryPath(rawPath, prepareParent = false) {
    const target = path.resolve(rawPath);
    const { assertOutsideWorktrees } = await import('./practice-library.mjs');
    assertOutsideWorktrees(target);
    checkProjectBoundary(target, state.workspace);
    const existing = await fs.lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (existing && !existing.isDirectory()) throw new Error('Expected a library directory');
    const parent = path.dirname(target);
    if (target === path.join(os.homedir(), '.forgerail', 'practices')) {
      if (prepareParent) await fs.mkdir(parent, { recursive: true, mode: 0o700 });
      else if (!await fs.lstat(parent).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      })) return target;
    }
    const realParent = await fs.realpath(parent);
    const canonical = path.join(realParent, path.basename(target));
    assertOutsideWorktrees(canonical);
    checkProjectBoundary(canonical, state.workspace);
    return canonical;
  }

  async function practice(action, options = {}, additionalOperations = []) {
    if (action === 'adopt' || action === 'withdraw') {
      const { fixed } = await import('./practice-library.mjs');
      const root = path.dirname(path.dirname(cli));
      return changeSelection(root, options, action === 'adopt' ? fixed(options, root) : null, additionalOperations);
    }
    const args = Object.entries(options)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .flatMap(([key, value]) => ['--' + key, String(value)]);
    try {
      const { stdout } = await execFileAsync(
        node,
        [cli, 'practice', action, ...args],
        { maxBuffer: 16 * 1024 * 1024, env: { ...process.env, DO_NOT_TRACK: '1', FORGERAIL_TELEMETRY: '0' } }
      );
      return JSON.parse(stdout);
    } catch (error) {
      let detail;
      try {
        const parsed = JSON.parse(error.stdout);
        if (action === 'active' && error.code === 1 && parsed.valid === false && parsed.status === 'unresolved') {
          return parsed;
        }
        detail = parsed.errors?.join('; ') || parsed.message || parsed.reason;
      } catch {}
      throw new Error(detail || error.message || t('Practice CLI 调用失败，请检查 Node 与路径配置', 'Check the Node and CLI paths', 'Node と CLI のパスを確認してください'));
    }
  }

  async function listLibrarySafe(directory = state.library) {
    const lib = await resolveLibraryPath(directory);
    try {
      await fs.access(path.join(lib, 'library.json'));
    } catch {
      try {
        await fs.access(path.join(lib, 'practices.sqlite'));
        throw new Error(t('检测到旧版 SQLite 个人库目录，请切换到一个新的受控 Markdown 个人库目录', 'Legacy SQLite library detected. Choose a managed Markdown library.', '旧 SQLite ライブラリです。管理対象の Markdown ライブラリを選択してください。'));
      } catch (inner) {
        if (inner.message && inner.message.includes('SQLite')) throw inner;
        return [];
      }
    }
    return practice('list', { library: lib });
  }

  async function pathHasCli() {
    const names = process.platform === 'win32'
      ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').map(ext => 'forgerail' + ext)
      : ['forgerail'];
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      for (const name of names) {
        const candidate = path.resolve(dir, name);
        try {
          await fs.access(candidate, fs.constants.X_OK);
          if ((await fs.stat(candidate)).isFile()) return true;
        } catch {}
      }
    }
    return false;
  }

  function studioSummary(workspace) {
    const summary = activePractices({ workspace, summary: 'true' });
    for (const pin of summary.practices ?? []) {
      if (!['git-flow', 'durable-record'].includes(pin.purpose)) continue;
      const scoped = activePractices({ workspace, purpose: pin.purpose, operation: pin.operation });
      const record = scoped.practices?.find(item => item.revision === pin.revision);
      if (record) {
        pin.ruleSummary = record.content.markdown.split('\n').filter(line => line.trim() && !line.startsWith('#')).slice(0,2).join(' ').slice(0,320);
        pin.prefixes = (record.effectiveNaming ?? record.content.naming)?.prefixes;
      }
    }
    const selections = [...(summary.practices ?? []), ...(summary.unresolvedSelections ?? [])];
    summary.baselineOperations = Object.fromEntries(standardCatalog.map(standard => {
      const operations = selections.filter(pin => pin.purpose === standard.purpose && pin.operation).map(pin => pin.operation);
      return [standard.purpose, [...new Set([...standard.operations, ...operations])]];
    }));
    summary.branchPrefixes = projectBranchPrefixes(workspace, summary.baselineOperations['git-flow']);
    return summary;
  }

  async function projectStatus(workspace) {
    if (!workspace) return { active: null, readiness: null };
    const doctor = execFileAsync(node, [cli, 'doctor', '--workspace', workspace], {
      env: { ...process.env, DO_NOT_TRACK: '1', FORGERAIL_TELEMETRY: '0' },
    }).catch(error => ({ stdout: error.stdout }));
    const [result, cliOnPath, active] = await Promise.all([
      doctor, pathHasCli(),
      studioSummary(workspace),
    ]);
    let report;
    try { report = JSON.parse(result.stdout); } catch {}
    return { active, readiness: {
      binding: report?.status || 'unavailable', version: report?.installedVersion || null,
      supportsPracticeSelection: report?.supportsPracticeSelection === true, cliOnPath,
    } };
  }

  let identityDirectory;
  async function ensureWorkspaceIdentity(workspaceDir) {
    const canonical = await fs.realpath(workspaceDir);
    if (state.workspaceIdentity && state.workspace) {
      try {
        const curReal = await fs.realpath(state.workspace);
        if (curReal === canonical) return state.workspaceIdentity;
      } catch {}
    }
    identityDirectory ??= fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'fr-studio-identity-'));
    const idDir = await identityDirectory;
    let workspaceIdentityId = `workspace:local-${sha256(canonical).slice(0, 16)}`;
    try {
      const existingProfile = JSON.parse(await fs.readFile(path.join(canonical, '.forgerail', 'project-profile.json'), 'utf8'));
      if (typeof existingProfile?.workspaceIdentityId === 'string' && existingProfile.workspaceIdentityId) {
        workspaceIdentityId = existingProfile.workspaceIdentityId;
      }
    } catch {}
    const identityPath = path.join(idDir, `workspace-${sha256(canonical).slice(0, 16)}.json`);
    const observedAt = new Date().toISOString();
    const payload = {
      schemaVersion: '1.0',
      workspaceIdentityId,
      canonicalRootLocator: canonical,
      observedAt,
      boundaryClaims: [
        {
          providerId: 'local',
          kind: 'explicit-workspace',
          identity: workspaceIdentityId,
          observedAt,
        },
      ],
    };
    await fs.writeFile(identityPath, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
    return identityPath;
  }

  async function findCreationReceipt(workspaceDir) {
    const lib = await resolveLibraryPath(state.library);
    let entries;
    try {
      entries = await fs.readdir(lib);
    } catch {
      return null;
    }
    let profileId = null;
    try {
      const profile = JSON.parse(await fs.readFile(path.join(workspaceDir, '.forgerail', 'project-profile.json'), 'utf8'));
      profileId = profile?.profileId ?? null;
    } catch {
      return null;
    }
    if (!profileId) return null;
    for (const name of entries) {
      if (!name.startsWith('adoption-') || !name.endsWith('.json')) continue;
      const full = path.join(lib, name);
      try {
        const data = JSON.parse(inputText(full));
        if (data?.creationReceipt?.profileId === profileId) return full;
      } catch {}
    }
    return null;
  }

  async function withTempFiles(files, fn) {
    const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'fr-studio-tmp-'));
    try {
      const paths = {};
      for (const [key, { name, content }] of Object.entries(files)) {
        const full = path.join(dir, name);
        await fs.writeFile(full, content, { mode: 0o600 });
        paths[key] = full;
      }
      return await fn(paths);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }

  const handlers = new Map();
  let writeBusy = false;
  function register(channel, handler, { mutating = false } = {}) {
    handlers.set(channel, async (...args) => {
      if (mutating && writeBusy) throw Object.assign(new Error('Previous write still in progress'), {status: 409});
      if (mutating) writeBusy = true;
      try { return await handler(...args); }
      finally { if (mutating) writeBusy = false; }
    });
  }
  register('studio:language', value => {
    if (['zh-CN', 'en', 'ja'].includes(value)) language = value;
  });

  register('studio:bootstrap', async () => {
    const lib = await resolveLibraryPath(state.library);
    state.library = lib;
    if (state.workspace) state.workspace = await directory(state.workspace);
    const [standards, libraryItems] = await Promise.all([
      practice('standards'),
      listLibrarySafe(),
    ]);
    const project = await projectStatus(state.workspace);
    return {
      library: state.library,
      workspace: state.workspace,
      defaultOperation: state.defaultOperation,
      initialId: state.initialId,
      standards,
      libraryItems,
      ...project,
    };
  }, { mutating: true });

  register('studio:listStandards', async () => practice('standards'));
  register('studio:readStandard', async id => practice('standard', { id }));
  register('studio:listLibrary', async () => listLibrarySafe());
  register('studio:readPractice', async id => {
    const lib = await resolveLibraryPath(state.library);
    return practice('inspect', { library: lib, id });
  });

  register('studio:create', async ({ id, purpose, title, applicability, markdown }) => {
    if (standardByPurpose(purpose)) throw new Error('Derive a variant for an official purpose');
    const library = await resolveLibraryPath(state.library, true);
    return withTempFiles({ guide: { name: 'practice.md', content: markdown } }, paths =>
      practice('create', { library, id, purpose, title, applicability, file: paths.guide }));
  }, { mutating: true });

  register('studio:derive', async ({ parent, base, id, title, markdown, naming }) => {
    const lib = await resolveLibraryPath(state.library, true);
    state.library = lib;
    const tempSpec = {};
    if (typeof markdown === 'string' && markdown.trim()) {
      tempSpec.file = { name: 'practice.md', content: markdown };
    }
    if (naming) {
      tempSpec.naming = { name: 'naming.json', content: JSON.stringify(naming) };
    }
    return withTempFiles(tempSpec, async paths =>
      practice('derive', {
        library: lib,
        id,
        parent,
        base,
        title: title || undefined,
        file: paths.file,
        naming: paths.naming,
      })
    );
  }, { mutating: true });

  register('studio:save', async ({ id, base, markdown, workingDigest, title, applicability, naming }) => {
    const lib = await resolveLibraryPath(state.library, true);
    state.library = lib;
    const tempSpec = {};
    if (typeof markdown === 'string') {
      tempSpec.file = { name: 'practice.md', content: markdown };
    }
    if (naming) {
      tempSpec.naming = { name: 'naming.json', content: JSON.stringify(naming) };
    }
    return withTempFiles(tempSpec, async paths =>
      practice('edit', {
        'working-digest': workingDigest,
        library: lib,
        id,
        base,
        title: title || undefined,
        applicability: applicability || undefined,
        file: paths.file,
        naming: paths.naming,
      })
    );
  }, { mutating: true });

  register('studio:pickLibrary', async raw => {
    const selected = raw ?? await pickDirectory?.('library');
    if (!selected) return null;
    const library = await resolveLibraryPath(selected);
    const libraryItems = await listLibrarySafe(library);
    state.library = library;
    state.initialId = null;
    state.pendingAdopt = null;
    state.pendingWithdraw = null;
    return { library: state.library, libraryItems };
  }, { mutating: true });

  register('studio:pickWorkspace', async raw => {
    const selected = raw ?? await pickDirectory?.('workspace');
    if (!selected) return null;
    const workspace = await directory(selected);
    checkProjectBoundary(await resolveLibraryPath(state.library), workspace);
    state.workspace = workspace;
    state.workspaceIdentity = null;
    state.pendingAdopt = null;
    state.pendingWithdraw = null;
    return { workspace: state.workspace, ...await projectStatus(state.workspace) };
  }, { mutating: true });

  register('studio:workspaceStatus', () => projectStatus(state.workspace));

  register('studio:copySetupGuidance', () => {
    if (!state.workspace) throw new Error('Choose a project first');
    const location = JSON.stringify(state.workspace);
    return t(
      `在项目 ${location} 中检查 Agent 宿主 PATH 能否发现 forgerail。请将已核验版本的 CLI 加入 PATH，运行 forgerail doctor --workspace .。若未接入，先运行 forgerail init --workspace . 预览并让我确认。若绑定版本早于 0.2.0，使用已核验、支持 Practice 的 CLI 运行 forgerail update --workspace . 预览升级。若有漂移，请报告受影响的文件。`,
      `In project ${location}, check that the Agent host can find forgerail on PATH. Add the verified CLI to PATH and run “forgerail doctor --workspace .”. If unbound, preview with forgerail init --workspace . and ask me to confirm. If the binding predates 0.2.0, preview “forgerail update --workspace .” with a verified Practice-capable CLI. Report any drifted files.`,
      `プロジェクト ${location} で Agent の PATH から forgerail を検出できるか確認してください。検証済み CLI を PATH に追加し、forgerail doctor --workspace . を実行します。未接続なら forgerail init --workspace . でプレビューし、私の確認を求めてください。接続版が 0.2.0 より古い場合は、検証済みの Practice 対応 CLI で forgerail update --workspace . をプレビューしてください。差異があれば対象ファイルを報告してください。`
    );
  });

  register('studio:readActive', async ({ purpose, operation, revision }) => {
    const summary = await practice('active', { workspace: state.workspace, purpose, operation });
    const entry = summary.practices?.find(item => item.revision === revision && item.operation === operation);
    if (!entry?.content) throw new Error(t('采纳状态已变化，请刷新', 'Selection changed. Reload the project.', '採用状態が変わりました。再読み込みしてください。'));
    return { content: entry.content, revision };
  });

  register('studio:previewAdopt', async ({ id, revision, operation, operations = [operation], isStandard }) => {
    state.pendingAdopt = null;
    if (!Array.isArray(operations) || !operations.length || operations.length > 64) throw new Error('Invalid operations');
    if (!state.workspace) throw new Error(t('请先选择目标项目目录', 'Choose a project first', '先にプロジェクトを選択してください'));
    const workspace = await fs.realpath(state.workspace);
    const identityPath = await ensureWorkspaceIdentity(workspace);
    const lib = await resolveLibraryPath(state.library);
    const { assertOutsideWorktrees } = await import('./practice-library.mjs');
    assertOutsideWorktrees(lib);
    const opts = {
      id,
      revision,
      workspace,
      'workspace-identity': identityPath,
      operation,
      ...(isStandard ? {} : { library: lib }),
    };
    const plans = [];
    for (const target of new Set(operations)) {
      const scoped = { ...opts, operation: target };
      const plan = await practice('adopt', scoped);
      const baseline = standardByPurpose(plan.purpose);
      const before = plan.previousContent ?? (baseline ? (await practice('standard', { id: baseline.id })).content : null);
      const after = JSON.parse(plan.snapshot.text);
      plans.push({ opts: scoped, plan, before, after });
    }
    const aggregate = plans.length === 1 ? plans[0].plan :
      await practice('adopt', plans[0].opts, plans.slice(1).map(item => item.plan.operation));
    if (plans.some(({ plan }) => plan.profileDiff.before !== aggregate.profileDiff.before))
      throw new Error('Project changed. Preview again.');
    const confirmation = sha256(JSON.stringify([aggregate.planDigest,
      ...plans.map(({plan, before, after}) => [plan.planDigest, before, after]) ]));
    state.pendingAdopt = { confirmation, plans };
    return { ...aggregate, planDigest: confirmation, confirmation, changes: plans.map(({plan, before, after}) => ({
      operation: plan.operation, previous: plan.previous, selected: plan.selected,
      before: before?.markdown || '', after: after.markdown,
      namingBefore: plan.namingBefore, namingAfter: plan.namingAfter,
      higherPriorityNaming: plan.higherPriorityNaming,
    })) };
  }, { mutating: true });

  register('studio:applyAdopt', async confirmation => {
    if (!state.pendingAdopt || confirmation !== state.pendingAdopt.confirmation) throw new Error(t('请先预览变更', 'Preview changes first', '先に変更内容を確認してください'));
    const { plans } = state.pendingAdopt;
    state.pendingAdopt = null;
    let expected = plans[0].plan.profileDiff.before;
    const receipts = [];
    for (const { opts, plan } of plans) {
      let fresh;
      try {
        fresh = await practice('adopt', opts);
        if (fresh.profileDiff.before !== expected || fresh.previous !== plan.previous ||
            fresh.selected !== plan.selected ||
            JSON.stringify([fresh.namingBefore, fresh.namingAfter]) !== JSON.stringify([plan.namingBefore, plan.namingAfter]) ||
            JSON.stringify(fresh.higherPriorityNaming) !== JSON.stringify(plan.higherPriorityNaming))
          throw new Error('Project changed. Preview again.');
        receipts.push((await applyOne(opts, fresh.planDigest)).receiptPath);
        expected = fresh.profileDiff.after;
      } catch (error) {
        let progress = String(receipts.length);
        try {
          const current = readProjectFile(opts.workspace, projectProfilePath);
          if (fresh && fresh.profileDiff.before === expected && current !== expected && current === fresh.profileDiff.after)
            progress = String(receipts.length + 1);
          else if (current !== expected) progress = 'unknown';
        } catch { progress = 'unknown'; }
        throw new Error('Applied ' + progress + '/' + plans.length + '. ' + error.message);
      }
    }
    const active = studioSummary(state.workspace);
    return { receiptPath: receipts.join(', '), receiptPaths: receipts, active };
  }, { mutating: true });

  async function applyOne(opts, planDigest) {
    const lib = await resolveLibraryPath(state.library, true);
    const { ensureLibrary, fixed } = await import('./practice-library.mjs');
    ensureLibrary(lib, true);
    const receiptPath = path.join(lib, `adoption-${randomUUID()}.json`);
    const root = path.dirname(path.dirname(cli));
    const persist = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n',
      { flag: 'wx', mode: 0o600, flush: true });
    const result = changeSelection(root, { ...opts, apply: planDigest }, fixed(opts, root), [], evidence => {
      persist(receiptPath, { ...evidence, valid: false, status: 'prepared' });
    });

    // Never truncate the only creation evidence. If finalization fails the
    // prepared receipt remains usable after checking the actual profile.
    const completed = receiptPath + '.tmp';
    try {
      persist(completed, result);
      await fs.rename(completed, receiptPath);
    } catch (error) {
      throw new Error('Selection applied. Recovery evidence retained at ' + receiptPath + '. ' + error.message);
    }
    return { ...result, receiptPath };
  }

  register('studio:previewWithdraw', async ({ purpose, operation }) => {
    state.pendingWithdraw = null;
    if (!state.workspace) throw new Error(t('请先选择目标项目目录', 'Choose a project first', '先にプロジェクトを選択してください'));
    const workspace = await fs.realpath(state.workspace);
    const identityPath = await ensureWorkspaceIdentity(workspace);
    const receiptPath = await findCreationReceipt(workspace);
    const opts = {
      workspace,
      'workspace-identity': identityPath,
      operation,
      purpose,
      ...(receiptPath ? { 'creation-receipt': receiptPath } : {}),
    };
    let plan;
    try {
      plan = await practice('withdraw', opts);
    } catch (error) {
      if (receiptPath) {
        // Retry without receipt in case other practices remain in the profile.
        const fallbackOpts = { workspace, 'workspace-identity': identityPath, operation, purpose };
        plan = await practice('withdraw', fallbackOpts);
        state.pendingWithdraw = { opts: fallbackOpts, planDigest: plan.planDigest };
        return plan;
      }
      throw error;
    }
    state.pendingWithdraw = { opts, planDigest: plan.planDigest };
    return plan;
  }, { mutating: true });

  register('studio:applyWithdraw', async digest => {
    if (!state.pendingWithdraw || state.pendingWithdraw.planDigest !== digest) throw new Error(t('请先预览撤销', 'Preview withdrawal first', '先に解除内容を確認してください'));
    const { opts, planDigest } = state.pendingWithdraw;
    state.pendingWithdraw = null;
    const result = await practice('withdraw', { ...opts, apply: planDigest });
    const active = studioSummary(opts.workspace);
    return { result, active };
  }, { mutating: true });

  return { handlers, t, ensureWorkspaceIdentity, resolveLibraryPath, findCreationReceipt, applyOne, async close() {
    if (identityDirectory) await fs.rm(await identityDirectory, { recursive: true, force: true });
  }};
}
