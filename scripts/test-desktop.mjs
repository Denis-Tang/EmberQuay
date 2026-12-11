// Desktop shell rules that do not need Electron: path safety, CLI parsing, LAN address rules,
// invite parsing, and the app:// lobby endpoint. The packaged app is checked by `--smoke`.
import assert from 'node:assert/strict';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { isLanAddress, lanCandidates, parseDesktopArgs, parseInvite, resolveWebPath } from '../desktop/paths.mjs';
import { isLanHost } from '../server/index.mjs';
import { desktopServer } from '../src/lan-endpoint.js';

const root = join('C:', 'Program Files', 'Ember Quay', 'resources', 'web');

test('app:// paths stay inside the web root', () => {
  assert.equal(resolveWebPath(root, '/'), join(root, 'index.html'));
  assert.equal(resolveWebPath(root, '/armory.html'), join(root, 'armory.html'));
  assert.equal(resolveWebPath(root, '/assets/main-abc.js'), join(root, 'assets', 'main-abc.js'));
  assert.equal(resolveWebPath(root, '/art/%E6%B5%B7.jpg'), join(root, 'art', '海.jpg'));
  for (const evil of ['/../secret.txt', '/assets/../../x', '/%2e%2e/x', '/%2e%2e%2fx', '/..%5cx', '/C:/Windows/win.ini',
    '/%00', '/%E0%A4%A']) {
    assert.equal(resolveWebPath(root, evil), null, evil);
  }
  assert.ok(!resolveWebPath(root, '/a/b').endsWith(sep));
});

test('desktop command line', () => {
  assert.deepEqual(parseDesktopArgs(['electron.exe', '.']),
    { smoke: false, smokeSecond: false, smokeUpdate: false, out: null, userData: null, updateFeed: null, hidden: false });
  const smoke = parseDesktopArgs(['EmberQuay.exe', '--smoke', '--out', 'D:/out']);
  assert.equal(smoke.smoke, true); assert.equal(smoke.out, 'D:/out'); assert.equal(smoke.hidden, true);
  const second = parseDesktopArgs(['x', '--smoke-second', '--smoke-user-data', 'C:/tmp/p']);
  assert.equal(second.userData, 'C:/tmp/p'); assert.equal(second.hidden, true);
  assert.equal(parseDesktopArgs(['x', '--smoke-update', '--update-feed', 'http://127.0.0.1:5000/']).updateFeed, 'http://127.0.0.1:5000/');
  const inline = parseDesktopArgs(['x', '--smoke-update', '--update-feed=http://127.0.0.1:5000/?a=b', '--out=C:/o']);
  assert.equal(inline.updateFeed, 'http://127.0.0.1:5000/?a=b'); assert.equal(inline.out, 'C:/o');
});

test('desktop LAN address rule matches the server rule', () => {
  const samples = ['127.0.0.1', '10.0.0.5', '172.16.0.1', '172.31.255.255', '172.32.0.1', '192.168.1.23', '192.169.0.1',
    '169.254.3.4', '8.8.8.8', '0.0.0.0', '255.255.255.255', '256.1.1.1', '1.2.3', 'localhost', '', '::1', '192.168.01.1'];
  for (const address of samples) assert.equal(isLanAddress(address), isLanHost(address), address);
});

test('only reachable IPv4 adapters are offered for hosting', () => {
  const nics = lanCandidates({
    'vEthernet (Default Switch)': [{ family: 'IPv4', internal: false, address: '172.28.240.1' }],
    'Wi-Fi': [{ family: 'IPv4', internal: false, address: '192.168.1.23' }, { family: 'IPv6', internal: false, address: 'fe80::1' }],
    Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
    VPN: [{ family: 'IPv4', internal: false, address: '100.64.0.2' }],
    Ethernet: [{ family: 4, internal: false, address: '10.0.0.9' }],
  });
  assert.deepEqual(nics, [{ name: 'Wi-Fi', address: '192.168.1.23', virtual: false }, { name: 'Ethernet', address: '10.0.0.9', virtual: false },
    { name: 'vEthernet (Default Switch)', address: '172.28.240.1', virtual: true }], 'virtual adapters last');
});

test('invite links are http on a LAN address', () => {
  assert.equal(parseInvite(' http://192.168.1.23:4174/?lan=1 '), 'http://192.168.1.23:4174');
  assert.equal(parseInvite('http://10.0.0.9:4174'), 'http://10.0.0.9:4174');
  for (const bad of ['https://192.168.1.23:4174/', 'http://example.com:4174/', 'http://8.8.8.8/', 'http://u:p@192.168.1.2/', 'javascript:alert(1)', '']) {
    assert.equal(parseInvite(bad), null, bad);
  }
});

test('the lobby endpoint override applies only to the app:// origin', () => {
  const app = new URL('app://ember-quay/?lan=1&server=http%3A%2F%2F192.168.1.23%3A4174');
  assert.equal(desktopServer(app)?.href, 'http://192.168.1.23:4174/');
  assert.equal(desktopServer(new URL('http://192.168.1.23:4174/?lan=1&server=http://10.0.0.1:4174')), null, 'browsers ignore it');
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1&server=https://x:1')), null);
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1')), null);
});
