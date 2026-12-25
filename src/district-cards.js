import {arcade, cyber} from './cards-cyber.js';
import {harbor, ruins} from './cards-coast.js';
import {ridge, garden} from './cards-highland.js';

// Static cels: the same print can appear in solo, LAN and pause menus at once.
// No document-wide gradient IDs, animation timers, texture downloads or scenes.
const vespera = `<path fill="#456585" d="M0 0h360v150H0z"/>
<path fill="#7c8ea0" d="M0 24c84-5 154 2 238-4 45-3 86-1 122 2v52H0z"/>
<path fill="#d8a275" d="M0 44c68-4 134 3 206-3 56-5 104-2 154 3v52H0z"/>
<path fill="#f4cb8e" d="M0 62c72-6 140-2 216-6 52-3 98 1 144 4v38H0z"/>
<path fill="#fff0c6" d="M126 52c14-12 38-15 54-5 14-5 30-1 38 9-28-2-64 1-92-4z"/>
<path fill="#5d6f80" d="M0 78l34-26 28 8 36-22 34 14 28-10 38 12 42-24 38 14 44-20 38 14v48H0z"/>
<path fill="#7b7d85" d="M0 86l46-18 34 10 30-14 44 12 48-16 42 12 52-14 64 12v32H0z"/>
<path fill="#2c6375" d="M0 95h360v55H0z"/>
<path fill="#3e7f90" d="M124 96h112l26 54H98z"/>
<path fill="#e7b67c" d="M156 104h48l6 4h-60zm-8 14h64l7 4h-78zm-10 15h84l8 5h-100z"/>
<path fill="#47515e" d="M18 98V56h6v42zm38 0V56h6v42z"/><path fill="#b84a3b" d="M10 56h62v7H10zm8 7l18 22h-6L16 63zm44 0L44 85h-6l18-22z"/>
<path fill="#c89268" d="M0 94h136v18H0zm224 0h136v18H224z"/>
<path fill="#9d6d56" d="M238 94V68c0-10 18-16 36-16s36 6 36 16v26z"/>
<path fill="#e8b26e" d="M244 92V70c0-8 14-13 30-13s30 5 30 13v22z"/>
<path fill="#5d4c46" d="M0 82h360v11H0z"/>
<path fill="#d7a97a" d="M0 77h360v8H0zm16 8h18v18H16zm46 0h18v18H62zm46 0h18v18h-18zm126 0h18v18h-18zm46 0h18v18h-18zm46 0h18v18h-18z"/>
<path fill="#455666" d="M126 85h108v20H126z"/>
<path fill="#f2c478" d="M136 105V93a44 12 0 0 1 88 0v12h-12V94a32 9 0 0 0-64 0v11z"/>
<path fill="#8e796a" d="M164 88V36h32v52z"/>
<path fill="#e2be8f" d="M168 88V38h24v50z"/>
<path fill="#497f7c" d="M164 38l16-24 16 24z"/>
<circle cx="180" cy="14" r="9.5" fill="none" stroke="#f2c478" stroke-width="2"/>
<circle cx="180" cy="14" r="5.5" fill="none" stroke="#ffdca0" stroke-width="1.3"/>
<circle cx="180" cy="52" r="7.5" fill="#5e493b"/><circle cx="180" cy="52" r="6" fill="#ffda94"/>
<path fill="none" stroke="#473328" stroke-width="1.4" d="M180 48v4l3 2"/>
<path fill="#5d4636" d="M108 112l24-6v36l-24 8zm144 0l-24-6v36l24 8z"/>
<path fill="#9d7448" d="M112 114l18-4v30l-18 6zm136 0l-18-4v30l18 6z"/>`;

const prints = {arcade, cyber, harbor, ridge, ruins, garden, vespera};
export function districtSvg(id, cls = '') {
  const print = Object.hasOwn(prints, id) ? prints[id] : arcade;
  return `<svg${cls ? ` class="${cls}"` : ''} aria-hidden="true" viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice">${print}</svg>`;
}
