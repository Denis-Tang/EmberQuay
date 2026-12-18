import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const contentTypes = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary',
}));

function reply(req, res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) });
  res.end(req.method === 'HEAD' ? undefined : body);
}

export function serveLanHttp(staticRoot, allowedHost, { roomMode = 'legacy' } = {}) {
  return async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (!allowedHost(req.headers.host)) return reply(req, res, 403, '不允许的访问地址。');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return reply(req, res, 405, '仅支持读取。');
    }
    let pathname;
    try {
      pathname = decodeURIComponent(req.url.split('?', 1)[0]);
    } catch {
      return reply(req, res, 400, '无效的文件路径。');
    }
    const segments = pathname.slice(1).split('/');
    if (!pathname.startsWith('/') || /[\\:\u0000-\u001f\u007f]/u.test(pathname) ||
        (pathname !== '/' && segments.some(segment => !segment || segment.startsWith('.') || /[. ]$/.test(segment)))) {
      return reply(req, res, 400, '无效的文件路径。');
    }
    if (pathname === '/healthz') {
      res.setHeader('X-Ember-Room-Mode', roomMode);
      return reply(req, res, 200, '{"ok":true}', 'application/json; charset=utf-8');
    }
    try {
      const root = await realpath(staticRoot);
      const file = await realpath(join(root, ...(pathname === '/' ? ['index.html'] : segments)));
      const name = relative(root, file);
      if (!name || isAbsolute(name) || name === '..' || name.startsWith(`..${sep}`)) {
        return reply(req, res, 404, '未找到文件。');
      }
      const info = await stat(file);
      if (!info.isFile()) return reply(req, res, 404, '未找到文件。');
      res.writeHead(200, {
        'Content-Type': contentTypes.get(extname(file).toLowerCase()) ?? 'application/octet-stream',
        'Content-Length': info.size,
      });
      if (req.method === 'HEAD') return res.end();
      await pipeline(createReadStream(file), res);
    } catch {
      if (!res.headersSent && !res.destroyed) reply(req, res, 404, '未找到文件。请确认已运行 npm run build。');
    }
  };
}
