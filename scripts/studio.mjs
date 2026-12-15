import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { readFile, writeFile, mkdtemp, rm, stat, realpath } from 'node:fs/promises';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStudio } from './lib/studio-service.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/editor.js', ['editor.js', 'application/javascript']],
  ['/studio.css', ['studio.css', 'text/css']],
]);
const secret = () => randomBytes(32).toString('base64url');
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export async function startStudio(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log([
      'Usage: forgerail studio [--workspace <dir>] [--library <dir>] [--port <port>] [--no-open] [--json]',
      '  --workspace  Connect a project directory (defaults to the current project)',
      '  --library    Use a personal Practice library outside project worktrees',
      '  --port       Listen on this loopback port (default: automatic)',
      '  --no-open    Skip opening the browser',
      '  --json       Print launch metadata as JSON',
    ].join('\n'));
    return;
  }
  const { values } = parseArgs({ args, options: {
    workspace: { type: 'string' }, library: { type: 'string' }, port: { type: 'string', default: '0' },
    'no-open': { type: 'boolean' }, json: { type: 'boolean' },
  } });
  if (!/^\d+$/.test(values.port) || Number(values.port) > 65535) throw new Error('Invalid port');
  const current = await realpath(values.workspace ?? process.cwd());
  if (!(await stat(current)).isDirectory()) throw new Error('Expected a workspace directory');
  const markers = ['.git', '.forgerail/config.json', '.forgerail/installation.json',
    '.forgerail/project-profile.json', 'AGENTS.md', 'package.json', 'go.mod', 'Cargo.toml', 'pyproject.toml'];
  const recognized = await Promise.all(markers.map(name => stat(join(current, name)).then(() => true, () => false)));
  const workspace = values.workspace || recognized.some(Boolean) ? current : null;
  const studio = createStudio({ ...values, workspace });
  let bootstrap = secret();
  const session = secret();
  let origin, privateDir;
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    function reply(status, value) {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value ?? null));
    }
    try {
      if ('http://' + req.headers.host !== origin) return reply(403, 'Forbidden');
      if (assets.has(req.url) && req.method === 'GET') {
        const [file, type] = assets.get(req.url);
        const bytes = await readFile(new URL('../assets/studio/' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': type });
        return res.end(bytes);
      }
      if (!req.url.startsWith('/api/')) return reply(404, 'Unknown endpoint');
      if (req.headers.origin !== origin) return reply(403, 'Forbidden');
      if (req.method !== 'POST') return reply(405, 'POST required');
      const token = req.headers['x-forgerail-studio-token'];
      if (req.url === '/api/session') {
        if (!bootstrap || token !== bootstrap) return reply(401, 'Unauthorized');
        bootstrap = null;
        await rm(join(privateDir, 'launch-url'), { force: true });
        return reply(200, session);
      }
      if (token !== session) return reply(401, 'Unauthorized');
      const handler = studio.handlers.get('studio:' + req.url.slice(5));
      if (!handler) return reply(404, 'Unknown operation');
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) return reply(413, 'Body too large');
        chunks.push(chunk);
      }
      const params = JSON.parse(Buffer.concat(chunks).toString());
      if (!Array.isArray(params) || params.length > 1) return reply(400, 'Invalid arguments');
      reply(200, await handler(...params));
    } catch (error) { reply(error.status ?? 400, error.message); }
  });
  try {
    server.listen(Number(values.port), '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    const launchUrl = origin + '/#token=' + bootstrap;
    privateDir = await mkdtemp(join(tmpdir(), 'forgerail-studio-'));
    const launchFile = join(privateDir, 'launch-url');
    await writeFile(launchFile, launchUrl, { mode: 0o600 });
    if (!values['no-open']) {
      const opener = { darwin: 'open', win32: 'explorer.exe' }[process.platform] ?? 'xdg-open';
      const child = spawn(opener, [launchUrl], { stdio: 'ignore' });
      child.on('error', () => process.stderr.write('Open the URL from the private launch file.\n'));
      child.unref();
    }
    console.log(values.json ? JSON.stringify({ origin, launchFile, workspace }) : 'Studio ' + origin + '\nPrivate launch URL in ' + launchFile);
    await new Promise(resolve => {
      function stop() {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        server.close(resolve);
        server.closeIdleConnections();
      }
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  } finally {
    server.close();
    await studio.close();
    if (privateDir) await rm(privateDir, { recursive: true, force: true });
  }
}
