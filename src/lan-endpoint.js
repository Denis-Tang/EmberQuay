// Where the LAN lobby connects. Kept DOM-free so Node tests can import it.
/** `?server=` is honoured only on the desktop app's own origin, and only for plain http hosts. */
export function desktopServer(page) {
  if (page.protocol !== 'app:') return null;
  try {
    const url = new URL(page.searchParams.get('server') ?? '');
    return url.protocol === 'http:' && url.hostname && !url.username && !url.password ? new URL(url.origin) : null;
  } catch { return null; }
}
