import { onLocaleChange } from '../i18n.js';
import {
  formatClock,
  modeActorName,
  modeText,
  resolveOfferCard,
  resolveOfferTitle,
} from './strings.js';

if (typeof document !== 'undefined') {
  import('./hud.css').catch(() => {});
}

const COMPACT_RANK_LIMIT = 5;

export function formatHudView(data, locale) {
  const safe = data && typeof data === 'object' ? data : {};
  const title = modeText(safe.title ?? '', null, locale);
  const clock = formatClock(safe.clock);
  const lines = Array.isArray(safe.lines)
    ? safe.lines.slice(0, 6).map((item) => {
        if (typeof item === 'string' || typeof item === 'number') {
          return { label: modeText(item, null, locale), value: '' };
        }
        if (item && typeof item === 'object') {
          if ('label' in item || 'value' in item) {
            return {
              label: modeText(item.label ?? '', item.params, locale),
              value: item.value == null ? '' : modeText(item.value, item.params, locale),
            };
          }
          return { label: modeText(item, null, locale), value: '' };
        }
        return { label: '', value: '' };
      }).filter((row) => row.label || row.value)
    : [];

  const ranks = Array.isArray(safe.ranks)
    ? safe.ranks.map((row, index) => {
        const id = row?.id ?? String(index);
        const rawName = row?.name ?? (id === 'player' ? '你' : id);
        return {
          pos: index + 1,
          id,
          name: modeActorName(rawName, locale),
          score: row?.score != null ? String(row.score) : String(row?.kills ?? 0),
          isSelf: Boolean(row?.isPlayer ?? id === 'player'),
        };
      })
    : [];

  return { title, clock, lines, ranks };
}

export function buildModeResultView(result, { actors = [], hudRanks = [], hudLines = [], locale } = {}) {
  const safeResult = result && typeof result === 'object' ? result : { winner: null, ranks: [] };
  const nameMap = new Map();
  const deathMap = new Map();
  for (const actor of actors) {
    if (!actor?.id) continue;
    if (actor.name) nameMap.set(actor.id, actor.name);
    if (Number.isFinite(actor.deaths)) deathMap.set(actor.id, actor.deaths);
  }
  for (const row of hudRanks) {
    if (!row?.id) continue;
    if (row.name && !nameMap.has(row.id)) nameMap.set(row.id, row.name);
    if (Number.isFinite(row.deaths) && !deathMap.has(row.id)) deathMap.set(row.id, row.deaths);
  }

  const rawRanks = Array.isArray(safeResult.ranks) && safeResult.ranks.length > 0
    ? safeResult.ranks
    : hudRanks;
  const ranks = rawRanks.map((row, index) => {
    const id = row?.id ?? String(index);
    const rawName = row?.name ?? nameMap.get(id) ?? (id === 'player' ? '你' : id);
    const score = Number.isFinite(row?.score) ? row.score : (Number.isFinite(row?.kills) ? row.kills : 0);
    return {
      pos: index + 1,
      id,
      name: modeActorName(rawName, locale),
      score,
      deaths: deathMap.get(id) ?? (Number.isFinite(row?.deaths) ? row.deaths : 0),
      isPlayer: id === 'player',
    };
  });

  const playerIndex = ranks.findIndex((r) => r.isPlayer);
  const playerRow = playerIndex >= 0 ? ranks[playerIndex] : null;
  const winner = safeResult.winner ?? null;
  const won = winner === 'player';
  const outcomeTitle = won
    ? modeText('result.win', null, locale)
    : (winner === null && ranks.length > 1
      ? modeText('result.draw', null, locale)
      : modeText('result.loss', null, locale));
  const rankText = playerIndex >= 0 ? `${playerIndex + 1} / ${ranks.length}` : '—';
  const marks = Number.isFinite(safeResult.marks) ? safeResult.marks : null;
  // 只有玩家自己的玩法没有名次可比，改为显示第一行进度。
  const solo = ranks.length === 1 && playerIndex === 0;
  const progress = solo ? formatHudView({ lines: hudLines.slice(0, 1) }, locale).lines[0] ?? null : null;

  return {
    winner,
    won,
    outcomeTitle,
    rankText,
    playerScore: playerRow?.score ?? 0,
    playerDeaths: playerRow?.deaths ?? (deathMap.get('player') ?? 0),
    marks,
    ranks,
    solo,
    progress,
  };
}

export function keyToChoiceIndex(event) {
  if (!event || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return -1;
  const code = event.code;
  const key = event.key;
  if (code === 'Digit1' || code === 'Numpad1' || key === '1') return 0;
  if (code === 'Digit2' || code === 'Numpad2' || key === '2') return 1;
  if (code === 'Digit3' || code === 'Numpad3' || key === '3') return 2;
  return -1;
}

function compactRanks(ranks) {
  if (ranks.length <= COMPACT_RANK_LIMIT) return ranks;
  const top = ranks.slice(0, COMPACT_RANK_LIMIT);
  if (top.some((r) => r.isSelf)) return top;
  const self = ranks.find((r) => r.isSelf);
  return self ? [...ranks.slice(0, COMPACT_RANK_LIMIT - 1), self] : top;
}

export function createModeHud(container, { onChoose = () => {}, doc = globalThis.document, win = globalThis.window } = {}) {
  let enabled = false;
  let visible = false;
  let scoped = false;
  let showAllRanks = false;
  let lastData = null;
  let activeOffer = null;
  let offerCards = [];
  let lastRenderKey = '';

  const hudTarget = container?.querySelector?.('.eq-hud') ?? null;

  const root = doc.createElement('div');
  root.className = 'eq-mode-hud';
  root.hidden = true;

  const topBox = doc.createElement('div');
  topBox.className = 'eq-mh-top';
  const titleEl = doc.createElement('div');
  titleEl.className = 'eq-mh-title';
  const clockEl = doc.createElement('strong');
  clockEl.className = 'eq-mh-clock';
  clockEl.hidden = true;
  const linesEl = doc.createElement('div');
  linesEl.className = 'eq-mh-lines';
  linesEl.hidden = true;
  topBox.append(titleEl, clockEl, linesEl);

  const foesEl = doc.createElement('div');
  foesEl.className = 'eq-mh-foes';
  foesEl.hidden = true;
  const topStack = doc.createElement('div');
  topStack.className = 'eq-mh-stack';
  topStack.append(topBox, foesEl);

  const ranksEl = doc.createElement('div');
  ranksEl.className = 'eq-mh-ranks';
  ranksEl.hidden = true;

  const boardEl = doc.createElement('div');
  boardEl.className = 'eq-mh-board';
  boardEl.hidden = true;

  const offerEl = doc.createElement('div');
  offerEl.className = 'eq-mh-offer';
  offerEl.hidden = true;

  root.append(topStack, ranksEl, boardEl, offerEl);
  container?.append?.(root);

  function syncVisibility() {
    if (hudTarget) hudTarget.classList.toggle('has-mode-hud', enabled);
    const show = (enabled && visible) || Boolean(activeOffer);
    root.hidden = !show;
    root.classList.toggle('is-scoped', scoped);
    topBox.hidden = !(enabled && visible);
    foesEl.hidden = !(enabled && visible && foesEl.childNodes.length > 0);
    ranksEl.hidden = !(enabled && visible && !showAllRanks && ranksEl.childNodes.length > 0);
    boardEl.hidden = !(enabled && visible && showAllRanks && boardEl.childNodes.length > 0);
    offerEl.hidden = !activeOffer;
  }

  function renderLines(lines) {
    linesEl.replaceChildren();
    for (const line of lines) {
      const row = doc.createElement('div');
      row.className = 'eq-mh-line';
      if (line.label) {
        const lbl = doc.createElement('span');
        lbl.textContent = line.label;
        row.append(lbl);
      }
      if (line.value) {
        const val = doc.createElement('span');
        val.className = 'eq-mh-line-val';
        val.textContent = line.value;
        row.append(val);
      }
      linesEl.append(row);
    }
    linesEl.hidden = lines.length === 0;
  }

  // 血条掉血很频繁，只改长度，不重建其他面板。
  let foesKey = '';
  function renderFoes(foes = []) {
    const names = foes.map((foe) => foe.kind === 'elite'
      ? modeText('hud.elite', { name: modeActorName(foe.name) }) : modeActorName(foe.name));
    const key = JSON.stringify([names, foes.map((foe) => foe.parts.length)]);
    if (key !== foesKey) {
      foesKey = key;
      foesEl.replaceChildren();
      foes.forEach((foe, i) => {
        const row = doc.createElement('div');
        row.className = `eq-mh-foe is-${foe.kind}`;
        const name = doc.createElement('span');
        name.textContent = names[i];
        const bar = doc.createElement('div');
        bar.className = 'eq-mh-foe-bar';
        for (let n = 0; n < foe.parts.length; n++) {
          const part = doc.createElement('b');
          part.append(doc.createElement('i'));
          bar.append(part);
        }
        row.append(name, bar);
        foesEl.append(row);
      });
    }
    foes.forEach((foe, i) => {
      const parts = foesEl.childNodes[i].childNodes[1].childNodes;
      foe.parts.forEach((left, n) => { parts[n].childNodes[0].style.width = `${Math.ceil(left * 100)}%`; });
    });
    foesEl.hidden = !(enabled && visible && foes.length > 0);
  }

  function renderRanks(rows) {
    const ranks = rows.length > 1 ? rows : [];
    ranksEl.replaceChildren();
    for (const row of compactRanks(ranks)) {
      const el = doc.createElement('div');
      el.className = row.isSelf ? 'eq-mh-rank-row is-self' : 'eq-mh-rank-row';
      const pos = doc.createElement('span');
      pos.className = 'eq-mh-rank-pos';
      pos.textContent = String(row.pos);
      const name = doc.createElement('span');
      name.className = 'eq-mh-rank-name';
      name.textContent = row.name;
      const score = doc.createElement('span');
      score.className = 'eq-mh-rank-score';
      score.textContent = row.score;
      el.append(pos, name, score);
      ranksEl.append(el);
    }

    boardEl.replaceChildren();
    if (ranks.length > 0) {
      const heading = doc.createElement('div');
      heading.className = 'eq-mh-board-title';
      heading.textContent = modeText('hud.ranksTitle');
      const table = doc.createElement('table');
      const thead = doc.createElement('thead');
      const headRow = doc.createElement('tr');
      for (const key of ['hud.rank', 'hud.player', 'hud.score']) {
        const th = doc.createElement('th');
        th.textContent = modeText(key);
        headRow.append(th);
      }
      thead.append(headRow);
      const tbody = doc.createElement('tbody');
      for (const row of ranks) {
        const tr = doc.createElement('tr');
        if (row.isSelf) tr.className = 'is-self';
        for (const text of [String(row.pos), row.name, row.score]) {
          const td = doc.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        tbody.append(tr);
      }
      table.append(thead, tbody);
      boardEl.append(heading, table);
    }
  }

  function render(data) {
    lastData = data;
    renderFoes(data?.foes);
    const view = formatHudView(data);
    const key = JSON.stringify(view);
    if (key === lastRenderKey) {
      syncVisibility();
      return;
    }
    lastRenderKey = key;
    titleEl.textContent = view.title;
    clockEl.textContent = view.clock;
    clockEl.hidden = !view.clock;
    renderLines(view.lines);
    renderRanks(view.ranks);
    syncVisibility();
  }

  function pickIndex(index) {
    if (!activeOffer) return false;
    const card = offerCards[index];
    if (!card) return false;
    const slot = activeOffer.slot;
    activeOffer = null;
    offerCards = [];
    offerEl.replaceChildren();
    syncVisibility();
    onChoose({ type: 'choose', slot, id: card.id });
    return true;
  }

  function renderOffer() {
    offerEl.replaceChildren();
    if (!activeOffer) {
      syncVisibility();
      return;
    }
    const rawItems = Array.isArray(activeOffer.options) && activeOffer.options.length > 0
      ? activeOffer.options
      : activeOffer.ids;
    offerCards = (rawItems ?? [])
      .slice(0, 3)
      .map((item, i) => resolveOfferCard(item, i, activeOffer.slot, undefined, activeOffer.rewards));

    const heading = doc.createElement('div');
    heading.className = 'eq-mh-offer-title';
    heading.textContent = activeOffer.title
      ? modeText(activeOffer.title)
      : resolveOfferTitle(activeOffer.slot);

    const grid = doc.createElement('div');
    grid.className = 'eq-mh-cards';

    offerCards.forEach((card, index) => {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'eq-mh-card';
      btn.dataset.choiceIndex = String(index);
      btn.dataset.choiceId = card.id;

      const head = doc.createElement('div');
      head.className = 'eq-mh-card-head';
      const keyBadge = doc.createElement('span');
      keyBadge.className = 'eq-mh-card-key';
      keyBadge.textContent = card.key;
      head.append(keyBadge);
      if (card.tag) {
        const tag = doc.createElement('span');
        tag.className = 'eq-mh-card-tag';
        tag.textContent = card.tag;
        head.append(tag);
      }

      const cardTitle = doc.createElement('strong');
      cardTitle.className = 'eq-mh-card-title';
      cardTitle.textContent = card.title;

      btn.append(head, cardTitle);
      if (card.subtitle) {
        const sub = doc.createElement('span');
        sub.className = 'eq-mh-card-sub';
        sub.textContent = card.subtitle;
        btn.append(sub);
      }

      btn.addEventListener('click', () => {
        pickIndex(index);
      });
      grid.append(btn);
    });

    offerEl.append(heading, grid);
    syncVisibility();
  }

  function applyResultsPanel(shellRoot, view) {
    if (!shellRoot || !view) return;
    const panel = shellRoot.querySelector?.('[data-eq-panel="results"]');
    if (!panel) return;
    panel.dataset.modeWon = view.won ? 'true' : 'false';
    const titleNode = panel.querySelector?.('[data-eq="results-title"]');
    if (titleNode) titleNode.textContent = view.outcomeTitle;
    const rankNode = panel.querySelector?.('[data-eq="rank"]');
    if (rankNode) rankNode.textContent = view.progress?.value ?? view.rankText;
    const rankLbl = panel.querySelector?.('[data-eq="res-rank-lbl"]');
    if (rankLbl) rankLbl.textContent = view.progress?.label ?? modeText('hud.rank');
    const scoreLbl = panel.querySelector?.('[data-eq="res-kills-lbl"]');
    if (scoreLbl) scoreLbl.textContent = modeText(view.solo ? 'result.kills' : 'hud.score');
    const scoreNode = panel.querySelector?.('[data-eq="result-kills"]');
    if (scoreNode) scoreNode.textContent = String(view.playerScore);
    const deathLbl = panel.querySelector?.('[data-eq="res-deaths-lbl"]');
    const deathNode = panel.querySelector?.('[data-eq="result-deaths"]');
    if (view.marks !== null) {
      if (deathLbl) deathLbl.textContent = modeText('result.marks');
      if (deathNode) deathNode.textContent = String(view.marks);
    } else if (deathNode) {
      deathNode.textContent = String(view.playerDeaths);
    }

    const picker = panel.querySelector?.('[data-eq="district"]');
    if (picker && view.solo) picker.hidden = true;
    const boardHost = panel.querySelector?.('[data-eq="results-board"]');
    if (boardHost) {
      boardHost.replaceChildren();
      if (!view.solo && view.ranks.length > 0) {
        const table = doc.createElement('table');
        table.className = 'eq-res-table';
        const thead = doc.createElement('thead');
        const headRow = doc.createElement('tr');
        for (const key of ['hud.rank', 'hud.player', 'hud.score']) {
          const th = doc.createElement('th');
          th.textContent = modeText(key);
          headRow.append(th);
        }
        thead.append(headRow);
        const tbody = doc.createElement('tbody');
        for (const row of view.ranks) {
          const tr = doc.createElement('tr');
          if (row.isPlayer) tr.className = 'eq-player-row';
          for (const text of [String(row.pos).padStart(2, '0'), row.name, String(row.score)]) {
            const td = doc.createElement('td');
            td.textContent = text;
            tr.append(td);
          }
          tbody.append(tr);
        }
        table.append(thead, tbody);
        boardHost.append(table);
      }
    }
  }

  function handleKeydown(event) {
    if (!activeOffer) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const index = keyToChoiceIndex(event);
    if (index < 0 || index >= offerCards.length) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    pickIndex(index);
  }

  win?.addEventListener?.('keydown', handleKeydown, true);

  const unsubLocale = onLocaleChange(() => {
    lastRenderKey = '';
    if (lastData) render(lastData);
    if (activeOffer) renderOffer();
  });

  function showOffer(command) {
    activeOffer = command ?? null;
    renderOffer();
  }

  function clearOffer() {
    if (!activeOffer) return;
    activeOffer = null;
    offerCards = [];
    offerEl.replaceChildren();
    syncVisibility();
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    syncVisibility();
  }

  function setVisible(next) {
    visible = Boolean(next);
    syncVisibility();
  }

  function setScoped(next) {
    scoped = Boolean(next);
    syncVisibility();
  }

  function setShowAllRanks(next) {
    showAllRanks = Boolean(next);
    syncVisibility();
  }

  function dispose() {
    unsubLocale();
    win?.removeEventListener?.('keydown', handleKeydown, true);
    if (hudTarget) hudTarget.classList.remove('has-mode-hud');
    root.remove?.();
  }

  return {
    element: root,
    render,
    showOffer,
    clearOffer,
    applyResultsPanel,
    hasOffer: () => Boolean(activeOffer),
    setEnabled,
    setVisible,
    setScoped,
    setShowAllRanks,
    chooseIndex: pickIndex,
    dispose,
  };
}
