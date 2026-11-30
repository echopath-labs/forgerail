// Optional CLI-only telemetry sent to the ForgeRail HTTPS collector.
import { execFile } from 'node:child_process';
import { isIPv4 } from 'node:net';
import { request } from 'node:https';
import { constants, openSync, closeSync, fstatSync, ftruncateSync, readFileSync, readSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, isAbsolute, join, win32 } from 'node:path';
import { homedir } from 'node:os';
import { isTelemetryEvent, telemetryPath } from './telemetry-event.mjs';

const telemetryCollector = `https://telemetry.janus-path.com${telemetryPath}`;
const requestDeadlineMs = 2_000;

export function userConfigRoot(value, platform = process.platform) {
  if (!value) return false;
  if (platform !== 'win32') return isAbsolute(value);
  // A single leading separator inherits the working directory's drive.
  return win32.isAbsolute(value) && win32.parse(value).root.length > 1;
}

function configPath() {
  const xdg = process.env.XDG_CONFIG_HOME;
  if (userConfigRoot(xdg)) return join(xdg, 'forgerail', 'telemetry.json');
  const home = homedir();
  if (!userConfigRoot(home)) throw Error('Absolute user configuration directory required');
  return join(home, '.config', 'forgerail', 'telemetry.json');
}
function preference() {
  if (process.env.FORGERAIL_TELEMETRY !== undefined) return process.env.FORGERAIL_TELEMETRY === '1';
  let fd;
  try {
    fd = openSync(configPath(), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    const limit = 1024;
    if (!stat.isFile() || stat.size > limit) return false;
    const buffer = Buffer.alloc(limit + 1);
    let bytes = 0;
    while (bytes < buffer.length) {
      const count = readSync(fd, buffer, bytes, buffer.length - bytes, null);
      if (count === 0) break;
      bytes += count;
    }
    return bytes <= limit && JSON.parse(buffer.toString('utf8', 0, bytes))?.enabled === true;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function telemetryStatus() {
  const optedIn = preference();
  let reason = optedIn ? 'enabled' : 'disabled';
  const ownSuite = process.env.npm_package_name === '@echopath-labs/forgerail'
    && /^(test($|:)|prepublishOnly$|diagnose:fixture$)/.test(process.env.npm_lifecycle_event || '');
  if (ownSuite || process.env.NODE_TEST_CONTEXT) reason = 'test';
  if (process.env.CI && !['0', 'false'].includes(process.env.CI)) reason = 'ci';
  if (process.env.DO_NOT_TRACK && process.env.DO_NOT_TRACK !== '0') reason = 'do-not-track';
  return { enabled: reason === 'enabled', preference: optedIn ? 'enabled' : 'disabled', reason, default: 'disabled' };
}

export function setTelemetry(enabled) {
  const path=configPath();mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_NOFOLLOW|constants.O_NONBLOCK,0o600);
  try {if(!fstatSync(fd).isFile() || fstatSync(fd).nlink!==1)throw Error('Invalid telemetry settings');ftruncateSync(fd,0);writeFileSync(fd,JSON.stringify({enabled})+'\n');} finally {closeSync(fd);}
  return telemetryStatus();
}

// OS lookup honors local hostname policy. Isolate the non-cancellable native
// call so the transport deadline can also reap a stalled lookup.
export function lookupIPv4(host, options, signal, callback) {
  const lookup = "require('node:dns').lookup(process.argv[1], { family: 4 }, (err, ip) => { if (err) process.exitCode = 1; else process.stdout.write(ip); });";
  const env = process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {};
  execFile(process.execPath, ['--input-type=commonjs', '-e', lookup, '--', host], {
    signal, killSignal: 'SIGKILL', env, maxBuffer: 256, windowsHide: true,
  }, (error, ip) => {
    if (error || !isIPv4(ip)) return callback(error || Error('IPv4 lookup failed'));
    if (options?.all) return callback(null, [{ address: ip, family: 4 }]);
    callback(null, ip, 4);
  });
}

function send(body) {
  return new Promise(resolve => {
    const controller = new AbortController();
    let requestHandle;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      controller.abort();
      resolve();
    };
    const deadline = setTimeout(() => {
      requestHandle?.destroy();
      finish();
    }, requestDeadlineMs);
    try {
      requestHandle = request(telemetryCollector, {
        method: 'POST',
        agent: false,
        family: 4,
        rejectUnauthorized: true,
        lookup(host, options, done) { lookupIPv4(host, options, controller.signal, done); },
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      }, response => {
        response.destroy();
        requestHandle.destroy();
        finish();
      });
      requestHandle.on('error', finish);
      requestHandle.end(body);
    } catch {
      requestHandle?.destroy();
      finish();
    }
  });
}

let attempted = false;
export async function sendCommandFinished(command, exitCode) {
  try {
    if (attempted || !telemetryStatus().enabled) return;
    const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    const event = { command, version, result: exitCode === 0 ? 'success' : 'failure' };
    if (!isTelemetryEvent(event)) return;
    attempted = true;
    await send(JSON.stringify(event));
  } catch {
    // Settings and delivery failures have no effect on the command result.
  }
}
