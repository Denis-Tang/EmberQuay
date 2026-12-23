// Small append-only log for the desktop shell: %APPDATA%\Ember Quay\logs\main.log.
// Rotates once at 1 MB to main.old.log, so a long session never grows without bound.
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inspect } from 'node:util';

const LIMIT = 1024 * 1024;

function formatPart(part) {
  if (part instanceof Error) return part.stack ?? part.message;
  if (typeof part === 'string') return part;
  try {
    return JSON.stringify(part);
  } catch {
    return inspect(part, { depth: 3, breakLength: Infinity });
  }
}

export function createLogger(dir, { stdout = process.stdout, stderr = process.stderr } = {}) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'main.log');
  function write(level, parts) {
    const line = `${new Date().toISOString()} ${level} ${parts.map(formatPart).join(' ')}\n`;
    try {
      if (statSync(file, { throwIfNoEntry: false })?.size > LIMIT) renameSync(file, join(dir, 'main.old.log'));
    } catch { /* Rotation failure (e.g. locked old log) must not drop new log entries. */ }
    try {
      appendFileSync(file, line);
    } catch { /* Logging must never take the game down. */ }
    const stream = level === 'ERROR' ? stderr : stdout;
    try {
      if (stream && !stream.destroyed && stream.writable !== false) stream.write(line);
    } catch { /* Broken or detached stdio pipes must never crash the desktop shell. */ }
  }
  return {
    file,
    info: (...parts) => write('INFO', parts),
    warn: (...parts) => write('WARN', parts),
    error: (...parts) => write('ERROR', parts),
  };
}
