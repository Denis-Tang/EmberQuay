// Small append-only log for the desktop shell: %APPDATA%\Ember Quay\logs\main.log.
// Rotates once at 1 MB to main.old.log, so a long session never grows without bound.
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LIMIT = 1024 * 1024;

export function createLogger(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'main.log');
  function write(level, parts) {
    const line = `${new Date().toISOString()} ${level} ${parts.map(p => p instanceof Error ? (p.stack ?? p.message) : typeof p === 'string' ? p : JSON.stringify(p)).join(' ')}\n`;
    try {
      if (statSync(file, { throwIfNoEntry: false })?.size > LIMIT) renameSync(file, join(dir, 'main.old.log'));
      appendFileSync(file, line);
    } catch { /* Logging must never take the game down. */ }
    if (level === 'ERROR') process.stderr.write(line); else process.stdout.write(line);
  }
  return {
    file,
    info: (...parts) => write('INFO', parts),
    warn: (...parts) => write('WARN', parts),
    error: (...parts) => write('ERROR', parts),
  };
}
