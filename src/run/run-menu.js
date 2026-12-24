// Minimal Expedition setup panel (difficulty, heat, daily run, perk unlocks, resume).
// Mounted by the lobby session; keeps copy terse without explanatory paragraphs.
import { getLocale, isEnglish, onLocaleChange } from '../i18n.js';
import { PERK_DEFS, PERK_PRICES } from './perks.js';
import { PERK_IDS } from './story.js';
import {
  clearRun,
  dailySeed,
  loadProgress,
  loadRun,
  saveProgress,
  todayDateKey,
  unlockPerk,
} from './progress.js';

const DIFFICULTY_OPTIONS = Object.freeze([
  { id: 'easy', zh: '休闲', en: 'Easy' },
  { id: 'standard', zh: '标准', en: 'Standard' },
  { id: 'hard', zh: '精英', en: 'Hard' },
]);

const MENU_STYLES = `
.eq-run-menu {
  display: grid;
  gap: 14px;
  padding: 16px;
  color: #eef3f7;
  background: rgba(15, 22, 30, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  font-family: inherit;
}
.eq-run-bar, .eq-run-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.eq-run-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.eq-run-label {
  font-size: 12px;
  letter-spacing: 0.04em;
  color: #9fb2c2;
  text-transform: uppercase;
}
.eq-run-bank {
  font-size: 14px;
  font-weight: 600;
  color: #f3c169;
}
.eq-run-btn {
  padding: 6px 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  color: #eef3f7;
  font-size: 13px;
  cursor: pointer;
}
.eq-run-btn.is-active {
  border-color: #f3c169;
  background: rgba(243, 193, 105, 0.18);
  color: #fff3d6;
}
.eq-run-btn.is-primary {
  border-color: #ef8a3c;
  background: #d96d27;
  color: #fff;
  font-weight: 600;
}
.eq-run-btn:disabled {
  opacity: 0.42;
  cursor: default;
}
.eq-run-perks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 8px;
}
.eq-run-perk {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 6px;
  padding: 10px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
}
.eq-run-perk.is-owned {
  border-color: rgba(114, 214, 165, 0.35);
}
.eq-run-perk-name {
  font-size: 13px;
  font-weight: 600;
}
.eq-run-perk-effect {
  font-size: 12px;
  color: #a9bac8;
}
`;

function ensureStyles(doc) {
  if (!doc?.head || doc.getElementById('eq-run-menu-style')) return;
  const style = doc.createElement('style');
  style.id = 'eq-run-menu-style';
  style.textContent = MENU_STYLES;
  doc.head.append(style);
}

export function buildRunMenuView({ storage = null, dateStr = todayDateKey(), locale = getLocale() } = {}) {
  const en = isEnglish(locale);
  const progress = loadProgress(storage);
  const saved = loadRun(storage);
  const unlockable = Object.entries(PERK_PRICES).map(([id, price]) => {
    const def = PERK_DEFS[id];
    const owned = progress.unlocked.includes(id);
    return {
      id,
      name: en ? def.name.en : def.name.zh,
      effect: en ? def.effect.en : def.effect.zh,
      core: def.core,
      price,
      owned,
      canBuy: !owned && progress.marks >= price,
    };
  });
  return {
    marks: progress.marks,
    maxHeat: progress.heat,
    hasSave: Boolean(saved),
    savedStation: saved?.station ?? null,
    dailyDate: dateStr,
    dailySeed: dailySeed(dateStr),
    unlockedCount: progress.unlocked.length,
    totalPerks: PERK_IDS.length,
    difficulties: DIFFICULTY_OPTIONS.map(opt => ({ id: opt.id, label: en ? opt.en : opt.zh })),
    unlockable,
  };
}

export function mountRunMenu(container, {
  storage = globalThis.localStorage ?? null,
  doc = globalThis.document,
  locale,
  onStart = () => {},
  onResume = () => {},
  onChange = () => {},
} = {}) {
  if (!container || !doc) return { refresh() {}, getSelection: () => null, dispose() {} };
  ensureStyles(doc);

  let difficulty = 'standard';
  let heat = 0;
  let daily = false;

  const root = doc.createElement('section');
  root.className = 'eq-run-menu';
  root.dataset.eqPanel = 'expedition-menu';
  container.append(root);

  function currentLocale() {
    return locale ?? getLocale();
  }

  function getSelection() {
    const dateStr = todayDateKey();
    return {
      mode: 'expedition',
      difficulty,
      heat,
      daily,
      seed: daily ? dailySeed(dateStr) : null,
    };
  }

  function emitChange() {
    onChange(getSelection());
  }

  function render() {
    const loc = currentLocale();
    const en = isEnglish(loc);
    const view = buildRunMenuView({ storage, locale: loc });
    if (heat > view.maxHeat) heat = view.maxHeat;

    root.replaceChildren();

    // Header: marks balance & primary actions
    const topBar = doc.createElement('div');
    topBar.className = 'eq-run-bar';

    const bank = doc.createElement('span');
    bank.className = 'eq-run-bank';
    bank.dataset.eqRun = 'marks';
    bank.textContent = en ? `Marks ${view.marks}` : `印记 ${view.marks}`;

    const actions = doc.createElement('div');
    actions.className = 'eq-run-group';

    if (view.hasSave) {
      const resumeBtn = doc.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'eq-run-btn is-primary';
      resumeBtn.dataset.eqRun = 'resume';
      resumeBtn.textContent = en
        ? `Resume (Stop ${view.savedStation}/6)`
        : `继续远征（第 ${view.savedStation}/6 站）`;
      resumeBtn.addEventListener('click', () => {
        onResume({ mode: 'expedition', resume: true });
      });
      actions.append(resumeBtn);
    }

    const startBtn = doc.createElement('button');
    startBtn.type = 'button';
    startBtn.className = view.hasSave ? 'eq-run-btn' : 'eq-run-btn is-primary';
    startBtn.dataset.eqRun = 'start';
    startBtn.textContent = en ? 'Start Run' : '开始远征';
    startBtn.addEventListener('click', () => {
      if (view.hasSave) clearRun(storage);
      onStart(getSelection());
    });
    actions.append(startBtn);

    topBar.append(bank, actions);
    root.append(topBar);

    // Controls: difficulty, heat, daily toggle
    const controls = doc.createElement('div');
    controls.className = 'eq-run-row';

    const diffGroup = doc.createElement('div');
    diffGroup.className = 'eq-run-group';
    const diffLabel = doc.createElement('span');
    diffLabel.className = 'eq-run-label';
    diffLabel.textContent = en ? 'Difficulty' : '难度';
    diffGroup.append(diffLabel);
    for (const opt of view.difficulties) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = opt.id === difficulty ? 'eq-run-btn is-active' : 'eq-run-btn';
      btn.dataset.eqDifficulty = opt.id;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        difficulty = opt.id;
        render();
        emitChange();
      });
      diffGroup.append(btn);
    }

    const heatGroup = doc.createElement('div');
    heatGroup.className = 'eq-run-group';
    const heatLabel = doc.createElement('span');
    heatLabel.className = 'eq-run-label';
    heatLabel.textContent = en ? `Heat ${heat}/${view.maxHeat}` : `阶梯 ${heat}/${view.maxHeat}`;
    const heatDown = doc.createElement('button');
    heatDown.type = 'button';
    heatDown.className = 'eq-run-btn';
    heatDown.textContent = '-';
    heatDown.disabled = heat <= 0;
    heatDown.addEventListener('click', () => {
      heat = Math.max(0, heat - 1);
      render();
      emitChange();
    });
    const heatUp = doc.createElement('button');
    heatUp.type = 'button';
    heatUp.className = 'eq-run-btn';
    heatUp.textContent = '+';
    heatUp.disabled = heat >= view.maxHeat;
    heatUp.addEventListener('click', () => {
      heat = Math.min(view.maxHeat, heat + 1);
      render();
      emitChange();
    });
    heatGroup.append(heatLabel, heatDown, heatUp);

    const dailyBtn = doc.createElement('button');
    dailyBtn.type = 'button';
    dailyBtn.className = daily ? 'eq-run-btn is-active' : 'eq-run-btn';
    dailyBtn.dataset.eqRun = 'daily';
    dailyBtn.textContent = en ? `Daily ${view.dailyDate}` : `每日远征 ${view.dailyDate}`;
    dailyBtn.addEventListener('click', () => {
      daily = !daily;
      render();
      emitChange();
    });

    controls.append(diffGroup, heatGroup, dailyBtn);
    root.append(controls);

    // Unlocks grid
    const unlockHeader = doc.createElement('div');
    unlockHeader.className = 'eq-run-label';
    unlockHeader.textContent = en
      ? `Upgrades ${view.unlockedCount}/${view.totalPerks}`
      : `强化解锁 ${view.unlockedCount}/${view.totalPerks}`;
    root.append(unlockHeader);

    const grid = doc.createElement('div');
    grid.className = 'eq-run-perks';
    for (const item of view.unlockable) {
      const card = doc.createElement('div');
      card.className = item.owned ? 'eq-run-perk is-owned' : 'eq-run-perk';

      const name = doc.createElement('div');
      name.className = 'eq-run-perk-name';
      name.textContent = item.core ? `${item.name} · ${en ? 'Core' : '核心'}` : item.name;

      const effect = doc.createElement('div');
      effect.className = 'eq-run-perk-effect';
      effect.textContent = item.effect;

      const buyBtn = doc.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'eq-run-btn';
      buyBtn.dataset.eqUnlock = item.id;
      if (item.owned) {
        buyBtn.disabled = true;
        buyBtn.textContent = en ? 'Unlocked' : '已解锁';
      } else {
        buyBtn.disabled = !item.canBuy;
        buyBtn.textContent = en ? `Unlock (${item.price})` : `解锁 (${item.price})`;
        buyBtn.addEventListener('click', () => {
          const cur = loadProgress(storage);
          const next = unlockPerk(cur, item.id);
          if (next !== cur) {
            saveProgress(storage, next);
            render();
            emitChange();
          }
        });
      }

      card.append(name, effect, buyBtn);
      grid.append(card);
    }
    root.append(grid);
  }

  const unsubLocale = onLocaleChange(() => render());
  render();

  return {
    element: root,
    refresh: render,
    getSelection,
    dispose() {
      unsubLocale();
      root.remove?.();
    },
  };
}
