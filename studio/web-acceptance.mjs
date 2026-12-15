import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, writeFile, rm, stat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { chromium, _electron } from 'playwright-core';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../', import.meta.url));
async function fixture(t) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'studio-check-')));
  const workspace = join(base, 'project'), library = join(base, 'library');
  await mkdir(workspace);
  execFileSync('git', ['init', '-q', workspace]);
  t.after(() => rm(base, { recursive: true, force: true }));
  return { workspace, library, env: { ...process.env, HOME: base, FORGERAIL_TELEMETRY: '0', DO_NOT_TRACK: '1' } };
}
async function start(t, { workspace, library, env }, explicit = true, expected = workspace) {
  const child = spawn(process.execPath, [join(root, 'plugins/forgerail/scripts/forgerail.mjs'), 'studio',
    '--no-open', '--json', ...(library ? ['--library', library] : []), ...(explicit ? ['--workspace', workspace] : [])],
    { cwd: workspace, env, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'exit');
  const lines = createInterface({input: child.stdout});
  t.after(async () => { child.kill(); await exited; });
  const [line] = await Promise.race([once(lines, 'line'), exited.then(() => { throw Error('Studio exited before startup'); })]);
  const { origin, launchFile, workspace: connected } = JSON.parse(line);
  assert.equal(connected, expected);
  const launch = await readFile(launchFile, 'utf8');
  assert.equal((await stat(launchFile)).mode & 0o077, 0);
  assert.ok(!line.includes('#token'));
  return { origin, launch, launchFile, stop: async () => { child.kill(); assert.equal((await exited)[0], 0); } };
}

test('home containing the default personal library opens without a project', async t => {
  const { env } = await fixture(t);
  const library = join(env.HOME, '.forgerail', 'practices');
  await mkdir(library, { recursive: true, mode: 0o700 });
  const { origin, launch } = await start(t, {workspace: env.HOME, env}, false, null);
  const request = async (name, token) => {
    const response = await fetch(origin + '/api/' + name, {method:'POST',
      headers: {origin, 'x-forgerail-studio-token': token}, body:'[]'});
    assert.equal(response.status, 200);
    return response.json();
  };
  const token = await request('session', new URLSearchParams(new URL(launch).hash.slice(1)).get('token'));
  const boot = await request('bootstrap', token);
  assert.equal(boot.workspace, null);
  assert.equal(boot.library, library);
});

test('Studio help exits without starting a server', () => {
  for (const flag of ['--help', '-h']) {
    const output = execFileSync(process.execPath, [join(root, 'plugins/forgerail/scripts/forgerail.mjs'), 'studio', flag], {encoding:'utf8', timeout:5000});
    assert.match(output, /Usage: forgerail studio/);
    assert.match(output, /--no-open/);
  }
});

test('loopback launch, exact origin/host, authentication, serialization and cleanup', async t => {
  const f = await fixture(t);
  const { origin, launch, launchFile, stop } = await start(t, f);
  const post = (name, token, args = [], headers = {}) => fetch(origin + '/api/' + name, {
    method: 'POST', headers: { origin, ...(token && {'x-forgerail-studio-token':token}), ...headers }, body: JSON.stringify(args)
  });
  const bootstrap = new URLSearchParams(new URL(launch).hash.slice(1)).get('token');
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  assert.equal((await post('bootstrap')).status, 401);
  assert.equal((await post('bootstrap', 'wrong')).status, 401);
  assert.equal((await post('session', bootstrap, [], { origin: 'null' })).status, 403);
  const badHost = http.request(origin + '/api/bootstrap', {method: 'POST', headers: {host: 'localhost', origin}});
  const reply = once(badHost, 'response');
  badHost.end();
  const [deniedHost] = await reply;
  deniedHost.resume();
  assert.equal(deniedHost.statusCode, 403);
  const session = await (await post('session', bootstrap)).json();
  assert.equal((await post('session', bootstrap)).status, 401);
  const [first, second] = await Promise.all([post('pickWorkspace', session, [f.workspace]), post('pickWorkspace', session, [f.workspace])]);
  assert.deepEqual([first.status, second.status].sort(), [200,409]);
  const boot = await (first.ok ? first : second).json();
  assert.equal(boot.workspace, f.workspace);
  const denied = await post('pickLibrary', session, [join(f.workspace, 'library')]);
  assert.match(await denied.text(), /outside project worktrees/);
  assert.equal((await fetch(origin)).headers.get('x-content-type-options'), 'nosniff');
  await stop();
  await assert.rejects(stat(launchFile), { code: 'ENOENT' });
});

for (const mode of ['web','electron']) test(mode + ' project overview, revision, batch adoption and withdrawal', async t => {
  const f = await fixture(t);
  const naming = { prefixes: { feature:['owner/'], fix:['fix/'], maintenance:['chore/'], documentation:['docs/'] } };
  const source = JSON.stringify({ naming });
  await writeFile(join(f.workspace, 'team.json'), source);
  await mkdir(join(f.workspace, '.forgerail'));
  await writeFile(join(f.workspace, '.forgerail/project-profile.json'), JSON.stringify({
    schemaVersion: '1.0', profileId: 'profile:team', workspaceIdentityId: 'workspace:team',
    workspaceRelationshipIds: [], resourceBindings: [],
    sources: [{ sourceId:'source:team', sourceKind:'ownership', locator:'team.json', requiredness:'required',
      expectedSha256:createHash('sha256').update(source).digest('hex') }],
    claims: [{ claimId:'claim:team', sourceId:'source:team', sourcePointer:{kind:'json-pointer',pointer:'/naming'},
      ruleKey:'git.branch.naming', normalizedValue:naming, operationIds:['git.branch.create'] }],
  }));
  let page;
  if (mode === 'web') {
    const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROME, channel: process.env.STUDIO_TEST_CHROME ? undefined : 'chrome' });
    // Node runs after hooks in registration order. Close Chrome's connections before stopping the HTTP server.
    t.after(() => browser.close());
    const {launch} = await start(t, f, false);
    page = await browser.newPage();
    await page.goto(launch);
  } else {
    const app = await _electron.launch({ executablePath: process.env.STUDIO_TEST_ELECTRON || createRequire(import.meta.url)('electron'),
      args: [join(root,'studio'), '--workspace', f.workspace, '--library', f.library], env: f.env });
    t.after(() => app.close());
    page = await app.firstWindow();
  }
  page.setDefaultTimeout(10000);
  await page.getByRole('button', {name: '项目约束全景'}).click();
  await page.locator('.language-picker select').selectOption('en');
  await page.getByRole('heading', {name: 'Project overview'}).waitFor();
  const gitRow = op => page.locator('.overview').getByRole('button', {name: new RegExp('^' + op + ' ·')}).locator('..');
  assert.match(await gitRow('git.branch.create').innerText(), /feature owner\//);
  assert.doesNotMatch(await gitRow('git.branch.reuse').innerText(), /owner\//);
  await page.locator('.language-picker select').selectOption('zh-CN');
  await page.getByRole('button', {name: '项目约束全景'}).click();
  await page.getByRole('button', {name: /工程决策归档与跨仓索引/}).click();
  await page.getByRole('button', {name: '基于官方方案定制并编辑'}).click();
  await page.getByRole('button', {name: '创建副本并开始编辑'}).click();
  await page.getByLabel('实践正文').fill('Record architectural decisions in docs/adr/ before interface changes.');
  await page.getByRole('button', {name: '保存修订'}).click();
  await page.getByText(/新修订已保存至个人库/).waitFor();
  await page.getByRole('checkbox', {name: 'record.update', exact:true}).check();
  await page.getByRole('button', {name: '预览采纳'}).click();
  await page.getByRole('heading', {name: '核对项目采纳变更'}).waitFor();
  await page.getByRole('button', {name: '确认采纳'}).click();
  await page.getByText(/已采纳 · 回执/).waitFor();
  for (const op of ['record.decide','record.update']) {
    const args = [join(root,'plugins/forgerail/scripts/forgerail.mjs'),'practice','active','--workspace', f.workspace,'--purpose','durable-record','--operation',op];
    const active = () => JSON.parse(execFileSync(process.execPath,args,{env:f.env})).practices ?? [];
    assert.match(active()[0].content.markdown,/docs\/adr/);
    await page.locator('#operation-input').fill(op);
    await page.getByRole('button',{name:'预览撤销'}).click();
    await page.getByRole('button',{name:'确认撤销'}).click();
    await page.getByText(/已从项目撤销该实践选择/).waitFor();
    assert.equal(active().length,0);
  }
  await page.getByRole('button', {name: '新建自定义约束'}).click();
  const form = page.locator('.custom-form');
  for (const [name, value] of Object.entries({id:'team.design',purpose:'design-system',title:'Design tokens',
    applicability:'Components',markdown:'Use the project token catalog.'})) {
    await form.locator('[name="' + name + '"]').fill(value);
  }
  await form.getByRole('button',{name:'创建修订'}).click();
  await page.getByRole('checkbox', {name:'fix.change', exact:true}).check();
  await page.getByRole('button',{name:'预览采纳'}).click();
  await page.getByRole('button',{name:'确认采纳'}).click();
  await page.getByText(/已采纳 · 回执/).waitFor();
  await page.getByRole('button',{name:'项目约束全景'}).click();
  await page.getByRole('heading',{name:'团队自定义扩展约束'}).waitFor();
  for (const op of ['feature.change','fix.change']) await page.locator('.overview').getByRole('button',{name: new RegExp('design-system · ' + op)}).waitFor();
  await page.locator('.overview').getByRole('button',{name:'撤销',exact:true}).first().click();
  await page.getByText(/→ 未采纳/).waitFor();
  await page.getByRole('button',{name:'确认撤销'}).click();
  await page.getByText(/已从项目撤销该实践选择/).waitFor();
});
