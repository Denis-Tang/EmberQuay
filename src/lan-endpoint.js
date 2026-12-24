// Where the LAN lobby connects. Kept DOM-free so Node tests can import it.

function isLanIpv4(host) {
  if (typeof host !== 'string') return false;
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const nums = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return false;
    const n = Number(part);
    if (n > 255) return false;
    nums.push(n);
  }
  const [a, b] = nums;
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

function parseLanServerParam(page) {
  try {
    const url = new URL(page.searchParams.get('server') ?? '');
    if (url.protocol !== 'http:' || url.username || url.password || url.port === '0') return null;
    return isLanIpv4(url.hostname) ? new URL(url.origin) : null;
  } catch { return null; }
}

/** `?server=` is honoured only on `app://ember-quay`, and only for plain http LAN IPv4 hosts. */
export function desktopServer(page) {
  if (page.protocol !== 'app:' || page.host !== 'ember-quay') return null;
  return parseLanServerParam(page);
}

/** `?server=` is honoured on Android WebView's `https://appassets.androidplatform.net`, and only for plain http LAN IPv4 hosts. */
export function androidServer(page) {
  if (!page) return null;
  const url = page instanceof URL ? page : (() => { try { return new URL(String(page.href ?? page)); } catch { return null; } })();
  if (!url || url.protocol !== 'https:' || url.host !== 'appassets.androidplatform.net') return null;
  return parseLanServerParam(url);
}
