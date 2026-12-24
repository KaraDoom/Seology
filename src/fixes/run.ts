import { spawn } from 'node:child_process';

export interface RunResult {
  ok: boolean;
  /** The last part of what the command printed. */
  output: string;
}

const KEEP = 20_000;
const WINDOWS = process.platform === 'win32';

/** Only what programs need to start. Keys and passwords of this tool are never passed on. */
export function cleanEnv(more: Record<string, string> = {}): Record<string, string> {
  const names = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE'];
  return { ...Object.fromEntries(names.flatMap((n) => (process.env[n] ? [[n, process.env[n]]] : []))), ...more };
}

export function run(command: string, args: string[], options: { cwd: string; env?: Record<string, string>; timeoutMs: number }): Promise<RunResult> {
  return new Promise((resolve) => {
    // On Windows, npm is a script that only a shell can start. The arguments used with it are fixed words.
    const shell = WINDOWS && command !== 'git';
    const child = spawn(command, args, { cwd: options.cwd, env: options.env ?? cleanEnv(), shell, detached: !WINDOWS, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const add = (chunk: Buffer) => (output = (output + chunk.toString('utf8')).slice(-KEEP));
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      if (WINDOWS) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
      else if (child.pid) process.kill(-child.pid, 'SIGKILL');
    }, options.timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, output: `${command} could not be started: ${err.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const text = output.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trim();
      resolve({ ok: code === 0 && !late, output: late ? `${text}\nStopped after ${Math.round(options.timeoutMs / 60_000)} minutes.` : text });
    });
  });
}
