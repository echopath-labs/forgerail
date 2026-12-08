const { app, BrowserWindow, dialog, clipboard, ipcMain } = require('electron');
const { execFile } = require('node:child_process');
const { promisify, parseArgs } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const optionalKeys = ['library', 'id', 'workspace', 'workspace-identity', 'operation'];
const appIndex = process.argv.findIndex((arg, i) => i > 0 && path.resolve(arg) === __dirname);
const { values } = parseArgs({
  args: process.argv.slice(appIndex < 0 ? 2 : appIndex + 1),
  strict: false,
  options: Object.fromEntries(optionalKeys.map(key => [key, { type: 'string' }])),
});

const cli = path.resolve(__dirname, '../plugins/forgerail/scripts/forgerail.mjs');
const page = pathToFileURL(path.join(__dirname, 'index.html')).href;
const execFileAsync = promisify(execFile);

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

async function resolveLibraryPath(rawPath, prepareParent = false) {
  const target = path.resolve(rawPath);
  const parent = path.dirname(target);
  if (target === path.join(os.homedir(), '.forgerail', 'practices')) {
    const { assertOutsideWorktrees } = await import('../plugins/forgerail/scripts/lib/practice-library.mjs');
    assertOutsideWorktrees(target);
    if (prepareParent) await fs.mkdir(parent, { recursive: true, mode: 0o700 });
    else if (!await fs.lstat(parent).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    })) return target;
  }
  const realParent = await fs.realpath(parent);
  return path.join(realParent, path.basename(target));
}

async function practice(action, options = {}) {
  const args = Object.entries(options)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .flatMap(([key, value]) => ['--' + key, String(value)]);
  try {
    const { stdout } = await execFileAsync(
      'node',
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

async function projectStatus(workspace) {
  if (!workspace) return { active: null, readiness: null };
  const doctor = execFileAsync('node', [cli, 'doctor', '--workspace', workspace], {
    env: { ...process.env, DO_NOT_TRACK: '1', FORGERAIL_TELEMETRY: '0' },
  }).catch(error => ({ stdout: error.stdout }));
  const [result, cliOnPath, active] = await Promise.all([
    doctor, pathHasCli(),
    practice('active', { workspace, summary: 'true' }).catch(error => ({
      valid: false, status: 'unresolved', message: error.message, practices: [],
    })),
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
      const data = JSON.parse(await fs.readFile(full, 'utf8'));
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

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: t('放弃未保存的正文并关闭窗口？', 'Close and discard unsaved edits?', '未保存の変更を破棄して閉じますか？'),
      buttons: [t('继续编辑', 'Keep editing', '編集を続ける'), t('放弃修改', 'Discard changes', '変更を破棄')],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());

  let writeBusy = false;
  function register(channel, handler, { mutating = false } = {}) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== page
      ) {
        throw new Error(t('请求来源未授权', 'Unauthorized request origin', '許可されていないリクエスト元です'));
      }
      if (mutating && writeBusy) throw new Error(t('上一项写入操作尚未完成，请稍候', 'Previous write still in progress', '前の書き込みが完了するまでお待ちください'));
      if (mutating) writeBusy = true;
      try {
        return await handler(...args);
      } finally {
        if (mutating) writeBusy = false;
      }
    });
  }

  register('studio:language', value => {
    if (['zh-CN', 'en', 'ja'].includes(value)) language = value;
  });

  register('studio:bootstrap', async () => {
    const lib = await resolveLibraryPath(state.library);
    state.library = lib;
    if (state.workspace) {
      try {
        state.workspace = await fs.realpath(state.workspace);
      } catch {}
    }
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
  });

  register('studio:listStandards', async () => practice('standards'));
  register('studio:readStandard', async id => practice('standard', { id }));
  register('studio:listLibrary', async () => listLibrarySafe());
  register('studio:readPractice', async id => {
    const lib = await resolveLibraryPath(state.library);
    state.library = lib;
    return practice('inspect', { library: lib, id });
  });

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

  register('studio:pickLibrary', async () => {
    const picked = await dialog.showOpenDialog(win, {
      title: t('选择个人实践库目录（须在 Git 项目工作树之外）', 'Select a personal library outside Git worktrees', 'Git ワークツリー外の個人ライブラリを選択'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    const library = await resolveLibraryPath(picked.filePaths[0]);
    const libraryItems = await listLibrarySafe(library);
    state.library = library;
    state.initialId = null;
    state.pendingAdopt = null;
    state.pendingWithdraw = null;
    return { library: state.library, libraryItems };
  });

  register('studio:pickWorkspace', async () => {
    const picked = await dialog.showOpenDialog(win, {
      title: t('选择要应用实践的目标项目目录', 'Select project directory', '対象プロジェクトを選択'),
      properties: ['openDirectory'],
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    state.workspace = await fs.realpath(picked.filePaths[0]);
    state.workspaceIdentity = null;
    state.pendingAdopt = null;
    state.pendingWithdraw = null;
    return { workspace: state.workspace, ...await projectStatus(state.workspace) };
  });

  register('studio:workspaceStatus', () => projectStatus(state.workspace));

  register('studio:copySetupGuidance', () => {
    if (!state.workspace) throw new Error('Choose a project first');
    const location = JSON.stringify(state.workspace);
    clipboard.writeText(t(
      `在项目 ${location} 中检查 Agent 宿主 PATH 能否发现 forgerail。请将已核验版本的 CLI 加入 PATH，运行 forgerail doctor --workspace .。若未接入，先运行 forgerail init --workspace . 预览并让我确认。若绑定版本早于 0.2.0，使用已核验、支持 Practice 的 CLI 运行 forgerail update --workspace . 预览升级。若有漂移，请报告受影响的文件。`,
      `In project ${location}, check that the Agent host can find forgerail on PATH. Add the verified CLI to PATH and run “forgerail doctor --workspace .”. If unbound, preview with forgerail init --workspace . and ask me to confirm. If the binding predates 0.2.0, preview “forgerail update --workspace .” with a verified Practice-capable CLI. Report any drifted files.`,
      `プロジェクト ${location} で Agent の PATH から forgerail を検出できるか確認してください。検証済み CLI を PATH に追加し、forgerail doctor --workspace . を実行します。未接続なら forgerail init --workspace . でプレビューし、私の確認を求めてください。接続版が 0.2.0 より古い場合は、検証済みの Practice 対応 CLI で forgerail update --workspace . をプレビューしてください。差異があれば対象ファイルを報告してください。`
    ));
  });

  register('studio:readActive', async ({ purpose, operation, revision }) => {
    const summary = await practice('active', { workspace: state.workspace, purpose, operation });
    const entry = summary.practices?.find(item => item.revision === revision && item.operation === operation);
    if (!entry?.content) throw new Error(t('采纳状态已变化，请刷新', 'Selection changed. Reload the project.', '採用状態が変わりました。再読み込みしてください。'));
    return { content: entry.content, revision };
  });

  register('studio:previewAdopt', async ({ id, revision, operation, isStandard }) => {
    if (!state.workspace) throw new Error(t('请先选择目标项目目录', 'Choose a project first', '先にプロジェクトを選択してください'));
    const workspace = await fs.realpath(state.workspace);
    const identityPath = await ensureWorkspaceIdentity(workspace);
    const lib = await resolveLibraryPath(state.library);
    const { assertOutsideWorktrees } = await import('../plugins/forgerail/scripts/lib/practice-library.mjs');
    assertOutsideWorktrees(lib);
    const opts = {
      id,
      revision,
      workspace,
      'workspace-identity': identityPath,
      operation,
      ...(isStandard ? {} : { library: lib }),
    };
    const plan = await practice('adopt', opts);
    state.pendingAdopt = { opts, planDigest: plan.planDigest };
    return plan;
  });

  register('studio:applyAdopt', async () => {
    if (!state.pendingAdopt) throw new Error(t('请先预览变更', 'Preview changes first', '先に変更内容を確認してください'));
    const { opts, planDigest } = state.pendingAdopt;
    state.pendingAdopt = null;
    const lib = await resolveLibraryPath(state.library, true);
    const { ensureLibrary } = await import('../plugins/forgerail/scripts/lib/practice-library.mjs');
    ensureLibrary(lib, true);
    const receiptPath = path.join(lib, `adoption-${randomUUID()}.json`);
    const handle = await fs.open(receiptPath, 'wx', 0o600);
    try {
      let result;
      try {
        result = await practice('adopt', { ...opts, apply: planDigest });
      } catch (error) {
        await fs.unlink(receiptPath).catch(() => {});
        throw error;
      }
      await handle.writeFile(JSON.stringify(result, null, 2) + '\n');
      const active = await practice('active', { workspace: opts.workspace, summary: 'true' });
      return { receiptPath, result, active };
    } finally {
      await handle.close();
    }
  }, { mutating: true });

  register('studio:previewWithdraw', async ({ purpose, operation }) => {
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
  });

  register('studio:applyWithdraw', async () => {
    if (!state.pendingWithdraw) throw new Error(t('请先预览撤销', 'Preview withdrawal first', '先に解除内容を確認してください'));
    const { opts, planDigest } = state.pendingWithdraw;
    state.pendingWithdraw = null;
    const result = await practice('withdraw', { ...opts, apply: planDigest });
    const active = await practice('active', { workspace: opts.workspace, summary: 'true' });
    return { result, active };
  }, { mutating: true });

  win.loadURL(page);
});

app.on('window-all-closed', async () => {
  try {
    if (identityDirectory) await fs.rm(await identityDirectory, { recursive: true, force: true });
  } finally {
    app.quit();
  }
});
