import {arcade, cyber} from './cards-cyber.js';
import {harbor, ruins} from './cards-coast.js';
import {ridge, garden} from './cards-highland.js';

// Static cels: the same print can appear in solo, LAN and pause menus at once.
// No document-wide gradient IDs, animation timers, texture downloads or scenes.
const prints = {arcade, cyber, harbor, ridge, ruins, garden};
export function districtSvg(id, cls = '') {
  const print = Object.hasOwn(prints, id) ? prints[id] : arcade;
  return `<svg${cls ? ` class="${cls}"` : ''} aria-hidden="true" viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice">${print}</svg>`;
}
