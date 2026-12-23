import assert from 'node:assert/strict';
import { test } from 'node:test';
import arsenal from '../src/modes/arsenal.js';

const player = 'player', bot = 'bot-1', target = 'bot-2', rival = 'bot-3';
const dt = 1 / 16;
const tick = { type: 'tick', dt };
const weapons = commands => commands.filter(c => c.type === 'loadout').map(c => c.weapon);
const respawns = commands => commands.filter(c => c.type === 'respawn').map(c => c.id);

// Only observe the public rules and commands. In particular, loadout itself
// equips a full weapon (§4.1). There is no separate ammo or switch event.
function match(ids = [player, bot, target]) {
  let state = arsenal.create({
    seed: 42, district: 'harbor', primary: 'sniper', difficulty: 'standard',
    actors: ids.map(id => ({ id, name: id })),
  });
  let elapsed = 0;

  function send(event, winner) {
    if (event.type === 'tick') elapsed += event.dt;
    const result = arsenal.reduce(state, event);
    state = result.state;
    for (const c of result.commands) {
      if (c.type !== 'loadout') continue;
      assert.equal(c.id, player, 'AI keeps its rifle');
      assert.equal(c.lock, true, 'manual primary switching must stay locked');
    }
    const end = result.commands.find(c => c.type === 'finish');
    if (winner === undefined) assert.equal(end, undefined, `early finish at ${elapsed}s`);
    else {
      assert.equal(end?.result.winner, winner, `expected immediate win at ${elapsed}s`);
      assert.equal(end.result.ranks[0].id, winner);
    }
    return result.commands;
  }

  function advance(seconds) {
    const commands = [];
    for (let i = 0; i < seconds / dt; i++) commands.push(...send(tick));
    return commands;
  }

  function down(killer, victim, weapon, head = false, winner) {
    return send({ type: 'down', killer, victim, weapon, head }, winner);
  }

  // Allow the victim to return before reusing it. Check promotions on down,
  // never on a later tick.
  function frag(killer, victim, weapon = 'rifle', head = false) {
    const commands = down(killer, victim, weapon, head);
    advance(2);
    return commands;
  }

  function shot(weapon, next, head = false) {
    assert.deepEqual(weapons(frag(player, target, weapon, head)), next ? [next] : [],
      `${weapon} ${head ? 'head' : 'body'} at ${elapsed - 2}s`);
  }

  function timeout(order) {
    advance(300 - elapsed - dt);
    const end = send(tick, order[0]).find(c => c.type === 'finish');
    assert.deepEqual(end.result.ranks.map(row => row.id), order);
  }

  const start = send({ type: 'start' });
  return { start, rules: arsenal.rules(state), advance, down, frag, shot, timeout };
}

test('FFA overrides the selected primary and respawns each actor exactly two seconds after death', () => {
  const g = match();
  assert.equal(g.rules.rivalry, 'ffa');
  assert.deepEqual(weapons(g.start), ['rifle']);
  assert.deepEqual(respawns(g.down(bot, player, 'rifle')), []);
  assert.deepEqual(respawns(g.advance(1)), []);
  assert.deepEqual(respawns(g.down(target, bot, 'rifle')), []);
  assert.deepEqual(respawns(g.advance(1 - dt)), []);
  assert.deepEqual(respawns(g.advance(dt)), [player]);
  assert.deepEqual(respawns(g.advance(1 - dt)), []);
  assert.deepEqual(respawns(g.advance(dt)), [bot]);
  assert.deepEqual(respawns(g.advance(2)), []);
});

function reachSniper(g) {
  g.shot('rifle');
  g.shot('rifle');
  g.shot('rifle', 'sniper');
}

test('only the current weapon advances each stage, only two headshots unlock the winning knife', () => {
  const g = match();
  g.shot('sniper');
  g.shot('rifle');
  g.shot('rifle');
  g.shot('knife');
  g.shot('rifle', 'sniper');
  g.shot('rifle');
  g.shot('sniper');
  g.shot('knife');
  g.shot('sniper', 'pistol');
  g.shot('sniper');
  g.shot('pistol');
  g.shot('pistol');
  g.shot('knife');
  g.shot('pistol', 'rifle');
  g.shot('rifle');
  g.shot('pistol', undefined, true);
  g.shot('rifle', undefined, true);
  g.shot('knife');
  g.shot('knife', undefined, true);
  g.shot('rifle');
  g.shot('rifle', 'knife', true);
  g.shot('rifle', undefined, true);
  g.down(player, target, 'knife', false, player);
});

test('a knife costs one stage and all progress, even at the rifle floor', () => {
  const g = match();
  function stabbed(expected) {
    const commands = [...g.down(bot, player, 'knife'), ...g.advance(2)];
    assert.equal(weapons(commands).at(-1), expected, 'restore the previous weapon by respawn');
  }
  reachSniper(g);
  g.shot('sniper');
  g.shot('sniper', 'pistol');
  g.shot('pistol');
  stabbed('sniper');
  g.shot('sniper');
  g.shot('sniper', 'pistol');
  stabbed('sniper');
  stabbed('rifle');
  g.shot('rifle');
  g.shot('rifle');
  g.frag(bot, player, 'knife');
  reachSniper(g);
});

for (const extraKill of [false, true]) {
  test(`a player knife sends an AI from pistol +1 to sniper +0 (next kill: ${extraKill})`, () => {
    const g = match();
    for (let i = 0; i < 12; i++) g.frag(bot, target);
    g.shot('rifle');
    g.shot('rifle');
    assert.deepEqual(weapons(g.frag(player, bot, 'knife')), []);
    g.shot('rifle', 'sniper');
    if (extraKill) g.frag(bot, target);
    g.timeout(extraKill ? [bot, player, target] : [player, bot, target]);
  });
}

// Every AI kill counts as half a step, so an AI needs twice the player's kills.
test('AI progresses with its rifle, needs headshots and can win only by knife', () => {
  const g = match();
  for (let i = 0; i < 15; i++) g.frag(bot, target);
  g.frag(bot, target, 'rifle', true); // Sixteenth kill completes pistol, not the first required headshot.
  for (let i = 0; i < 3; i++) g.frag(bot, target, 'rifle', true);
  g.frag(bot, target);
  g.frag(bot, target, 'knife');
  g.frag(bot, target, 'knife', true);
  g.frag(bot, target, 'rifle', true);
  g.frag(bot, target);
  g.frag(bot, target, 'knife');
  g.down(bot, target, 'knife', false, bot);
});

test('an AI hunts with a knife only while it stands on the last stage', () => {
  const kinds = commands => commands.filter(c => c.type === 'convert').map(c => [c.id, c.kind]);
  const g = match([player, bot, target, rival]);
  const heads = () => { for (let i = 0; i < 3; i++) assert.deepEqual(kinds(g.frag(bot, target, 'rifle', true)), []); };
  for (let i = 0; i < 16; i++) assert.deepEqual(kinds(g.frag(bot, target)), []);
  heads();
  assert.deepEqual(kinds(g.frag(bot, target, 'rifle', true)), [[bot, 'melee']]);
  assert.deepEqual(kinds([...g.down(rival, bot, 'rifle'), ...g.advance(2)]), [], 'a gun kill keeps the knife');
  assert.deepEqual(kinds([...g.down(rival, bot, 'knife'), ...g.advance(2)]), [[bot, 'soldier']]);
  heads();
  assert.deepEqual(kinds(g.frag(bot, target, 'rifle', true)), [[bot, 'melee']]);
  g.frag(bot, target, 'knife');
  g.down(bot, target, 'knife', false, bot);
});

test('the player is never converted on the last stage', () => {
  const g = match();
  const commands = [];
  for (const [weapon, kills, head] of [['rifle', 3], ['sniper', 2], ['pistol', 3], ['rifle', 2, true]]) {
    for (let i = 0; i < kills; i++) commands.push(...g.frag(player, target, weapon, head));
  }
  assert.equal(weapons(commands).at(-1), 'knife');
  assert.ok(commands.every(c => c.type !== 'convert'));
});

for (const first of [player, bot]) {
  test(`same-tick trade counts both promoting kills with ${first} downing the other first`, () => {
    const g = match([player, bot, target, rival]);
    for (const [id, kills] of [[player, 2], [bot, 5], [rival, 4]]) {
      for (let i = 0; i < kills; i++) g.frag(id, target);
    }
    g.frag(target, player); // Break the tie between the two promoted actors.
    const second = first === player ? bot : player;
    const a = g.down(first, second, 'rifle');
    const b = g.down(second, first, 'rifle');
    assert.deepEqual(weapons(first === player ? a : b), ['sniper']);
    g.timeout([bot, player, rival, target]);
  });
}

test('five-minute standings prioritize stage, then progress, then fewer deaths', () => {
  const g = match([player, bot, target, rival]);
  for (let i = 0; i < 6; i++) g.frag(bot, target);
  for (let i = 0; i < 4; i++) g.frag(rival, bot);
  g.shot('rifle');
  for (let i = 0; i < 4; i++) g.frag(target, player);
  // Sniper +0 (4 deaths) beats rifle +2 (0 then 7 deaths), then rifle +1 (4 deaths).
  g.timeout([bot, rival, target, player]);
});

for (const cause of ['self', null, undefined]) {
  test(`gun and knife deaths with killer=${cause} leave stage and progress intact`, () => {
    const g = match([player, bot, target, rival]);
    // Rival at sniper +0 overtakes bot on deaths if bot loses even one kill.
    g.frag(rival, bot);
    for (let i = 0; i < 5; i++) g.frag(rival, target);
    g.frag(target, player);
    g.frag(target, player);
    for (let i = 0; i < 7; i++) g.frag(bot, target);
    reachSniper(g);
    g.shot('sniper');
    for (const id of [player, bot]) {
      const killer = cause === 'self' ? id : cause;
      g.frag(killer, id, id === player ? 'sniper' : 'rifle');
      g.frag(killer, id, 'knife');
    }
    g.shot('sniper', 'pistol');
    g.timeout([player, bot, rival, target]);
  });
}
