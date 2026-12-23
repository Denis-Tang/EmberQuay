import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { STYLE_IDS } from '../src/viewmodel-styles.js';

// Exercise the actual match callbacks, not the separate kill-demo entry point.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const callbacks = main.slice(main.indexOf('  function celebrateKill('), main.indexOf('  function enemyStep(')) +
  main.slice(main.indexOf('  const worldPoint='), main.indexOf('  function confirmLanShot('));
function match(quality = 'full') {
  const badges = [], sounds = [], effects = [], events = [];
  const player = { id: 'me', name: 'me', kills: 0 };
  const game = {
    player, killStreak: 0, lastHitWeapon: 'sniper', mode: 'playing', stream: null,
    camera: { position: {x: 0, y: 1, z: 0} }, bots: {}, remote: null, STYLE_IDS,
    ui: { styles: {sniper: 'luminous', knife: 'shadow'}, killFxQuality: () => quality,
      killfeed() {}, showKillBadge: badge => badges.push(badge) },
    fx: { spawnKillFinisher: data => effects.push(data), clearKillFinishers() {} },
    audio: { kill: (streak, data) => sounds.push({streak, ...data}) },
    session: { id: player.id, takeEvents: () => events.splice(0) },
    lanPendingFinishers: [], lanNames: new Map(), modeHost: null,
  };
  runInNewContext(callbacks, game);
  return { game, player, badges, sounds, effects, events };
}

test('solo match dispatches the same skin, streak and headshot to badge, sound and world effect', () => {
  const { game, player, badges, sounds, effects } = match('clean');
  const victim = { name: 'bot', deaths: 0, life: 2 };
  game.onKill({ killer: player, victim, head: true });
  assert.equal(player.kills, 1);
  assert.equal(victim.deaths, 1);
  for (const event of [badges[0], sounds[0], effects[0]]) {
    assert.equal(event.weapon, 'sniper');
    assert.equal(event.style ?? event.skin, 'luminous');
    assert.equal(event.head, true);
    assert.equal(event.streak, 1);
  }
  assert.equal(sounds[0].quality, 'clean');
  assert.equal(effects[0].position, victim);
});

test('LAN HUD responds immediately but world effects wait for the sampled death and skip stale lives', () => {
  const { game, badges, sounds, effects, events } = match();
  const victim = { id: 'target', alive: false, deaths: 1 };
  const kill = { type: 'kill', tick: 20, killer: 'me', victim: victim.id, weapon: 'knife', pos: [2,0,3], victimDeaths: 1 };
  events.push(kill);
  game.lanEvents();
  assert.equal(badges[0].skin, 'shadow');
  assert.equal(sounds[0].style, 'shadow');
  const render = tick => game.presentLanFinishers(tick, [victim], {tick: 23, tickRate: 60});
  render(19);
  assert.equal(effects.length, 0);
  render(20);
  assert.equal(effects[0].style, 'shadow');
  assert.equal(effects[0].position, kill.pos);
  events.push({...kill, tick: 21, killer: 'other', style: 'luminous'}, {...kill, tick: 22, killer: 'other'});
  game.lanEvents();
  render(21);
  assert.equal(effects[1].style, 'luminous');
  victim.alive = true;
  render(22);
  assert.equal(effects.length, 2);
  assert.equal(badges.length, 1);
  assert.equal(sounds.length, 1);
});

test('disabling finishers keeps solo and LAN kill confirmation', () => {
  const { game, player, badges, sounds, effects, events } = match('off');
  game.onKill({ killer: player, victim: {name: 'bot', deaths: 0} });
  events.push({type: 'kill', tick: 2, killer: 'me', victim: 'other', weapon: 'knife'});
  game.lanEvents();
  assert.equal(badges.length, 2);
  assert.deepEqual(sounds.map(s => s.quality), ['off', 'off']);
  assert.equal(effects.length, 0);
  assert.equal(game.lanPendingFinishers.length, 0);
});
