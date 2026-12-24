/**
 * Sleek Competitive Futuristic Sniper Scope System (3 Distinct Styles)
 * - tactical : 1 号 · 军工电磁双轨瞄准镜 (Emerald-Cyan Multi-Coated Rim + Clean Hairline)
 * - luminous : 2 号 · 星穹全息光棱瞄准镜 (Ice-Cyan Luminous Halo Rim + Clean Detached Hairline)
 * - shadow   : 3 号 · 暗影数字夜视棱镜瞄准镜 (16-Vertex Chamfered Crimson Prism Rim + Razor Reticle)
 *
 * Signature outer rim / edge glow effects preserved with an ultra-clean, zero-clutter competitive interior.
 * Shared cleanly by both the main game HUD (src/ui.js) and the 3D Armory Showcase (src/armory.js).
 */

import { isEnglish } from './i18n.js';

export const SCOPE_STYLE_IDS = Object.freeze(['tactical', 'luminous', 'shadow']);

export const SCOPE_META = Object.freeze({
  tactical: {
    id: 'tactical',
    index: 1,
    code: 'MK-IV // EM-RAIL',
    name: '军工电磁双轨瞄准镜',
    enName: 'Mil-Spec Twin-Rail Optic',
    zoom: '8.0×',
    diameterPercent: 88,
    accent: '#42f5c8',
    accentAlt: '#f4b56c',
  },
  luminous: {
    id: 'luminous',
    index: 2,
    code: 'ASTRAL PRISM HOLO',
    name: '星穹全息光棱瞄准镜',
    enName: 'Astral Prism Holo Scope',
    zoom: '8.0×',
    diameterPercent: 90,
    accent: '#5af4ff',
    accentAlt: '#ebfcff',
  },
  shadow: {
    id: 'shadow',
    index: 3,
    code: 'UMBRA // NV-PRISM',
    name: '暗影数字夜视棱镜',
    enName: 'Umbra Digital NV Prism',
    zoom: '8.0×',
    accent: '#ff3166',
    accentAlt: '#cf52ff',
  },
});

export function localizedScopeName(style, locale) {
  const meta = SCOPE_META[style] ?? SCOPE_META.luminous;
  return isEnglish(locale) ? (meta.enName ?? meta.name) : meta.name;
}

const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const normalizeStyle = (id) => (SCOPE_STYLE_IDS.includes(id) ? id : 'luminous');

// ---------------------------------------------------------------------------
// Precision SVG Geometry Helpers
// ---------------------------------------------------------------------------
function buildRadialTicks(cx, cy, rInner, rOuter, stepDeg, boldEveryDeg, skipPred) {
  const fine = [];
  const bold = [];
  for (let deg = 0; deg < 360; deg += stepDeg) {
    if (skipPred && skipPred(deg)) continue;
    const rad = ((deg - 90) * Math.PI) / 180;
    const isBold = deg % boldEveryDeg === 0;
    const r0 = isBold ? rInner - 4 : rInner;
    const x1 = (cx + Math.cos(rad) * r0).toFixed(1);
    const y1 = (cy + Math.sin(rad) * r0).toFixed(1);
    const x2 = (cx + Math.cos(rad) * rOuter).toFixed(1);
    const y2 = (cy + Math.sin(rad) * rOuter).toFixed(1);
    (isBold ? bold : fine).push(`M${x1} ${y1}L${x2} ${y2}`);
  }
  return { fine: fine.join(''), bold: bold.join('') };
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const s = ((startDeg - 90) * Math.PI) / 180;
  const e = ((endDeg - 90) * Math.PI) / 180;
  const x1 = (cx + r * Math.cos(s)).toFixed(2);
  const y1 = (cy + r * Math.sin(s)).toFixed(2);
  const x2 = (cx + r * Math.cos(e)).toFixed(2);
  const y2 = (cy + r * Math.sin(e)).toFixed(2);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M${x1} ${y1}A${r} ${r} 0 ${large} ${sweep} ${x2} ${y2}`;
}

// ---------------------------------------------------------------------------
// Scope 1: Tactical — Emerald-Cyan Multi-Coated Rim + Ultra-Clean Hairline
// ---------------------------------------------------------------------------
function buildTacticalMarkup() {
  const ticks = buildRadialTicks(500, 500, 449, 458, 6, 30, (d) => d % 90 === 0);
  const sideArcLen = 2 * Math.PI * 442 * (56 / 360);
  const leftArcTrack = describeArc(500, 500, 442, 242, 298);
  const rightArcTrack = describeArc(500, 500, 442, 118, 62);
  const bottomChargeLen = 2 * Math.PI * 462 * (40 / 360);
  const bottomChargeTrack = describeArc(500, 500, 462, 160, 200);

  return `
    <div class="eq-scope-layer eq-scope-tactical" data-scope-layer="tactical">
      <div class="eq-scope-circular-shell eq-scope-tactical-shell">
        <div class="eq-scope-lens-fx eq-scope-tactical-lens"></div>
        <svg class="eq-scope-svg eq-scope-svg-housing" viewBox="0 0 1000 1000" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="eq-tac-em" x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stop-color="#f4b56c" />
              <stop offset="52%" stop-color="#42f5c8" />
              <stop offset="100%" stop-color="#a8ffea" />
            </linearGradient>
          </defs>
          <!-- Multi-coated machined rim & chromatic edge rings -->
          <circle cx="500" cy="500" r="482" stroke="#142026" stroke-width="18" />
          <circle cx="500" cy="500" r="470" stroke="#3ef2c8" stroke-opacity="0.46" stroke-width="2" />
          <circle cx="500" cy="500" r="466" stroke="#f4b56c" stroke-opacity="0.26" stroke-width="1" />
          <circle cx="500" cy="500" r="459" stroke="#0b1216" stroke-width="2.5" />

          <!-- Subtle outer rim ticks -->
          <path d="${ticks.fine}" stroke="#95ded0" stroke-opacity="0.24" stroke-width="1" />
          <path d="${ticks.bold}" stroke="#42f5c8" stroke-opacity="0.58" stroke-width="1.5" />

          <!-- Signature thin luminous outer edge arcs -->
          <path d="${leftArcTrack}" stroke="#1a3234" stroke-opacity="0.65" stroke-width="3.6" stroke-linecap="round" />
          <path d="${rightArcTrack}" stroke="#1a3234" stroke-opacity="0.65" stroke-width="3.6" stroke-linecap="round" />
          <path class="eq-tac-charge-arc" data-scope-arc="tactical-left" d="${leftArcTrack}"
                stroke="url(#eq-tac-em)" stroke-width="2.8" stroke-linecap="round"
                stroke-dasharray="${sideArcLen.toFixed(2)}" stroke-dashoffset="0" />
          <path class="eq-tac-charge-arc" data-scope-arc="tactical-right" d="${rightArcTrack}"
                stroke="url(#eq-tac-em)" stroke-width="2.8" stroke-linecap="round"
                stroke-dasharray="${sideArcLen.toFixed(2)}" stroke-dashoffset="0" />

          <!-- Whisper-thin subtle bottom rim charge glow -->
          <path d="${bottomChargeTrack}" stroke="#172c2e" stroke-opacity="0.55" stroke-width="2.8" stroke-linecap="round" />
          <path class="eq-tac-charge-arc" data-scope-arc="tactical-bottom" d="${bottomChargeTrack}"
                stroke="#42f5c8" stroke-opacity="0.82" stroke-width="2.2" stroke-linecap="round"
                stroke-dasharray="${bottomChargeLen.toFixed(2)}" stroke-dashoffset="0" />
        </svg>

        <!-- Dead-center ultra-clean competitive reticle -->
        <svg class="eq-scope-svg eq-scope-svg-reticle" viewBox="0 0 1000 1000" fill="none" aria-hidden="true">
          <!-- Restrained slim outer duplex posts -->
          <path d="M500 32 V272 M500 728 V968 M32 500 H272 M728 500 H968"
                stroke="#070a0d" stroke-width="5.2" stroke-linecap="butt" />
          <path d="M500 38 V270 M500 730 V962 M38 500 H270 M730 500 H962"
                stroke="#293b42" stroke-width="1.1" />
          <polygon points="497.4,270 502.6,270 500.8,296 499.2,296" fill="#090e12" />
          <polygon points="497.4,730 502.6,730 500.8,704 499.2,704" fill="#090e12" />
          <polygon points="270,497.4 270,502.6 296,500.8 296,499.2" fill="#090e12" />
          <polygon points="730,497.4 730,502.6 704,500.8 704,499.2" fill="#090e12" />

          <!-- Subtle dark halo for daylight Harbor & neon Night Tide contrast -->
          <path d="M500 294 V488 M500 512 V706 M294 500 H488 M512 500 H706"
                stroke="#04080a" stroke-opacity="0.68" stroke-width="2.2" />

          <!-- Razor-fine precision hairlines -->
          <path d="M500 294 V488 M500 512 V706 M294 500 H488 M512 500 H706"
                stroke="#dcfff5" stroke-opacity="0.88" stroke-width="1.0" />

          <!-- Minimal fine horizontal windage ticks (2 per side) -->
          <path d="M396 496 V504 M448 496.5 V503.5 M552 496.5 V503.5 M604 496 V504"
                stroke="#dcfff5" stroke-opacity="0.72" stroke-width="1.0" />

          <!-- 3 minimal fine ballistic drop dots -->
          <circle cx="500" cy="548" r="1.8" fill="#42f5c8" />
          <circle cx="500" cy="592" r="1.8" fill="#42f5c8" />
          <circle cx="500" cy="636" r="1.8" fill="#f4b56c" />

          <!-- Tiny sharp illuminated center dot -->
          <circle cx="500" cy="500" r="3.6" fill="#04080a" fill-opacity="0.52" />
          <circle cx="500" cy="500" r="2.0" fill="#42f5c8" />
          <circle cx="500" cy="500" r="0.9" fill="#ffffff" />
        </svg>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Scope 2: Luminous — Ice-Cyan Concentric Halo Rim + Pure Detached Hairline
// ---------------------------------------------------------------------------
function buildLuminousMarkup() {
  const rimTicks = buildRadialTicks(500, 500, 434, 442, 10, 30, (d) => d % 90 === 0);
  const plasmaLen = 2 * Math.PI * 454 * (162 / 360);
  const plasmaLeft = describeArc(500, 500, 454, 189, 351);
  const plasmaRight = describeArc(500, 500, 454, 171, 9);

  return `
    <div class="eq-scope-layer eq-scope-luminous" data-scope-layer="luminous">
      <div class="eq-scope-circular-shell eq-scope-luminous-shell">
        <div class="eq-scope-lens-fx eq-scope-luminous-lens"></div>

        <!-- Signature Concentric Ice-Cyan Outer Halo & Plasma Perimeter Ring -->
        <svg class="eq-scope-svg eq-scope-svg-housing" viewBox="0 0 1000 1000" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="eq-lum-plasma" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#3cd2ff" />
              <stop offset="50%" stop-color="#86fbff" />
              <stop offset="100%" stop-color="#f5ffff" />
            </linearGradient>
          </defs>

          <!-- Luminous concentric outer crystal halo rings -->
          <circle cx="500" cy="500" r="478" stroke="#6ceeff" stroke-opacity="0.56" stroke-width="2.6" />
          <circle cx="500" cy="500" r="467" stroke="#e4ffff" stroke-opacity="0.62" stroke-width="1.2" />
          <circle cx="500" cy="500" r="446" stroke="#5af4ff" stroke-opacity="0.22" stroke-width="1" />

          <!-- Subtle diagonal prism edge pins -->
          <path d="M167 167 L186 186 M833 167 L814 186 M167 833 L186 814 M833 833 L814 814"
                stroke="#d2fcff" stroke-opacity="0.68" stroke-width="2" stroke-linecap="round" />

          <!-- Perimeter luminous plasma charge rings (hugging outer rim) -->
          <path d="${plasmaLeft}" stroke="#164258" stroke-opacity="0.45" stroke-width="5.2" stroke-linecap="round" />
          <path d="${plasmaRight}" stroke="#164258" stroke-opacity="0.45" stroke-width="5.2" stroke-linecap="round" />
          <path class="eq-lum-plasma-arc" data-scope-arc="luminous-left" d="${plasmaLeft}"
                stroke="url(#eq-lum-plasma)" stroke-width="3.6" stroke-linecap="round"
                stroke-dasharray="${plasmaLen.toFixed(2)}" stroke-dashoffset="0" />
          <path class="eq-lum-plasma-arc" data-scope-arc="luminous-right" d="${plasmaRight}"
                stroke="url(#eq-lum-plasma)" stroke-width="3.6" stroke-linecap="round"
                stroke-dasharray="${plasmaLen.toFixed(2)}" stroke-dashoffset="0" />

          <!-- Minimalist outer edge ticks -->
          <path d="${rimTicks.fine}" stroke="#7ef6ff" stroke-opacity="0.22" stroke-width="0.9" />
          <path d="${rimTicks.bold}" stroke="#dcfeff" stroke-opacity="0.55" stroke-width="1.35" />
        </svg>

        <!-- Ultra-Clean Dead-Center Detached Holographic Hairlines -->
        <svg class="eq-scope-svg eq-scope-svg-reticle" viewBox="0 0 1000 1000" fill="none" aria-hidden="true">
          <!-- Subtle dark halo behind thin hairlines -->
          <path d="M312 500 H486 M514 500 H688 M500 328 V486 M500 514 V678"
                stroke="#03121a" stroke-opacity="0.55" stroke-width="2.2" />

          <!-- Pure detached thin ice-cyan hairlines -->
          <path d="M312 500 H486 M514 500 H688 M500 328 V486 M500 514 V678"
                stroke="#c8fbff" stroke-opacity="0.86" stroke-width="1.0" />

          <!-- 3 whisper-fine minimal drop micro-ticks -->
          <path d="M493 546 H507 M491 588 H509 M489 630 H511"
                stroke="#03121a" stroke-opacity="0.52" stroke-width="2.2" />
          <path d="M493 546 H507 M491 588 H509 M489 630 H511"
                stroke="#8af8ff" stroke-opacity="0.88" stroke-width="1.05" />

          <!-- Crisp tiny glowing center dot -->
          <circle cx="500" cy="500" r="3.8" fill="#041520" fill-opacity="0.46" />
          <circle cx="500" cy="500" r="2.1" fill="#5af4ff" />
          <circle cx="500" cy="500" r="1.0" fill="#ffffff" />
        </svg>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Scope 3: Shadow — 16-Vertex Chamfered Crimson Prism Rim + Razor Reticle
// ---------------------------------------------------------------------------
function buildShadowMarkup() {
  // Iconic 16-vertex angular stealth dark-prism aperture inside viewBox 0 0 1000 880 (center 500, 440)
  const prismOuter = '210,44 790,44 928,182 928,360 906,386 906,494 928,520 928,698 790,836 210,836 72,698 72,520 94,494 94,386 72,360 72,182';
  const prismInner = '218,56 782,56 916,190 916,354 894,380 894,500 916,526 916,690 782,824 218,824 84,690 84,526 106,500 106,380 84,354 84,190';
  const prismHolePath =
    'M210 44 L790 44 L928 182 L928 360 L906 386 L906 494 L928 520 L928 698 L790 836 L210 836 L72 698 L72 520 L94 494 L94 386 L72 360 L72 182 Z';

  return `
    <div class="eq-scope-layer eq-scope-shadow" data-scope-layer="shadow">
      <div class="eq-scope-prism-shell">
        <!-- Seamless blackout + iconic glowing chamfered dark-prism outer frame -->
        <svg class="eq-scope-svg eq-scope-prism-mask-svg" viewBox="0 0 1000 880" fill="none" overflow="visible" aria-hidden="true">
          <defs>
            <clipPath id="eq-shd-clip">
              <polygon points="${prismOuter}" />
            </clipPath>
            <radialGradient id="eq-shd-vignette" cx="50%" cy="50%" r="54%">
              <stop offset="64%" stop-color="#0a0208" stop-opacity="0" />
              <stop offset="86%" stop-color="#280416" stop-opacity="0.28" />
              <stop offset="100%" stop-color="#0e0209" stop-opacity="0.82" />
            </radialGradient>
            <linearGradient id="eq-shd-edge" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#ff2e63" />
              <stop offset="50%" stop-color="#cf4dff" />
              <stop offset="100%" stop-color="#ff2e63" />
            </linearGradient>
          </defs>

          <!-- Subtle dark-crimson peripheral edge vignette only (zero grid, crystal-clear center!) -->
          <g clip-path="url(#eq-shd-clip)">
            <rect x="60" y="34" width="880" height="812" fill="url(#eq-shd-vignette)" />
          </g>

          <!-- Seamless even-odd full-viewport blackout surrounding the prism -->
          <path d="M-5000 -5000 H6000 V6000 H-5000 Z ${prismHolePath}" fill="#040207" fill-rule="evenodd" />

          <!-- Glowing faceted crimson-magenta prism border -->
          <polygon class="eq-shd-prism-rim" points="${prismOuter}" stroke="url(#eq-shd-edge)" stroke-opacity="0.90" stroke-width="3.2" />
          <polygon points="${prismInner}" stroke="#ff487c" stroke-opacity="0.30" stroke-width="1.2" />

          <!-- Restrained corner bevel rim accents -->
          <path d="M214 66 H284 M716 66 H786 M214 814 H284 M716 814 H786"
                stroke="#ff366c" stroke-opacity="0.72" stroke-width="2.2" />
          <path d="M104 202 L144 162 M896 202 L856 162 M104 678 L144 718 M896 678 L856 718"
                stroke="#d65cff" stroke-opacity="0.65" stroke-width="1.8" />

          <!-- Whisper-thin charge glow integrated cleanly into bottom bevel edge -->
          <line x1="360" y1="816" x2="640" y2="816" stroke="#2d0c1b" stroke-width="2.8" stroke-linecap="round" />
          <line class="eq-shd-charge-edge" data-scope-arc="shadow-bottom" x1="360" y1="816" x2="640" y2="816"
                stroke="#ff386d" stroke-opacity="0.88" stroke-width="2.2" stroke-linecap="round"
                stroke-dasharray="280" stroke-dashoffset="0" />
        </svg>

        <!-- Dead-Center Ultra-Clean Crimson Hairline & Delicate Hollow Diamond -->
        <svg class="eq-scope-svg eq-scope-svg-reticle" viewBox="0 0 1000 880" fill="none" aria-hidden="true">
          <!-- Subtle dark contrast halo -->
          <path d="M188 440 H486 M514 440 H812 M500 156 V426 M500 454 V708"
                stroke="#070108" stroke-opacity="0.68" stroke-width="2.4" />

          <!-- Razor-sharp thin crimson hairlines -->
          <path d="M188 440 H486 M514 440 H812 M500 156 V426 M500 454 V708"
                stroke="#ff3d73" stroke-opacity="0.88" stroke-width="1.05" />

          <!-- Minimal fine windage & drop ticks -->
          <path d="M396 436 V444 M448 436.5 V443.5 M552 436.5 V443.5 M604 436 V444"
                stroke="#ff8fb2" stroke-opacity="0.78" stroke-width="1.0" />
          <path d="M494 488 H506 M492 532 H508 M490 576 H510"
                stroke="#070108" stroke-opacity="0.62" stroke-width="2.2" />
          <path d="M494 488 H506 M492 532 H508 M490 576 H510"
                stroke="#ff5c8e" stroke-opacity="0.88" stroke-width="1.05" />

          <!-- Delicate tiny hollow diamond center lock + pinpoint -->
          <polygon points="500,432 508,440 500,448 492,440"
                   stroke="#070108" stroke-opacity="0.74" stroke-width="2.8" />
          <polygon points="500,432 508,440 500,448 492,440"
                   stroke="#ff366c" stroke-width="1.25" />
          <circle cx="500" cy="440" r="3.2" fill="#080109" fill-opacity="0.56" />
          <circle cx="500" cy="440" r="1.8" fill="#ff366c" />
          <circle cx="500" cy="440" r="0.85" fill="#ffffff" />
        </svg>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Shared Stylesheet (auto-injected once into document.head for pixel-identical
// presentation across index.html and armory.html)
// ---------------------------------------------------------------------------
export const SCOPE_STYLES_CSS = `
.eq-scope-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
  --scope-px: 0px;
  --scope-py: 0px;
  --scope-charge: 1;
}

.eq-scope-layer {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  opacity: 0;
  visibility: hidden;
  transition: opacity 140ms ease-out;
}

.eq-scope-stage[data-scope-style="tactical"] .eq-scope-tactical,
.eq-scope-stage[data-scope-style="luminous"] .eq-scope-luminous,
.eq-scope-stage[data-scope-style="shadow"] .eq-scope-shadow {
  opacity: 1;
  visibility: visible;
}

/* Circular optical barrels (Tactical & Luminous) */
.eq-scope-circular-shell {
  position: relative;
  width: min(${SCOPE_META.tactical.diameterPercent}vh, ${SCOPE_META.tactical.diameterPercent}vw);
  width: calc(min(100dvh, 100dvw) * ${(SCOPE_META.tactical.diameterPercent / 100).toFixed(2)});
  max-width: ${SCOPE_META.tactical.diameterPercent}%;
  max-height: ${SCOPE_META.tactical.diameterPercent}%;
  aspect-ratio: 1;
  border-radius: 50%;
  box-shadow: 0 0 0 220vmax #030508;
  will-change: transform;
  animation: eq-scope-enter 160ms cubic-bezier(0.16, 1, 0.3, 1);
}

.eq-scope-tactical-shell {
  border: 2px solid rgba(56, 92, 96, 0.85);
  box-shadow:
    0 0 18px rgba(66, 245, 200, 0.18),
    0 0 0 3px #0c1317,
    0 0 0 5px rgba(66, 245, 200, 0.28),
    0 0 0 220vmax #030507,
    inset 0 0 36px rgba(4, 12, 14, 0.82),
    inset 0 0 76px rgba(34, 212, 174, 0.10);
}

.eq-scope-luminous-shell {
  width: min(${SCOPE_META.luminous.diameterPercent}vh, ${SCOPE_META.luminous.diameterPercent}vw);
  width: calc(min(100dvh, 100dvw) * ${(SCOPE_META.luminous.diameterPercent / 100).toFixed(2)});
  max-width: ${SCOPE_META.luminous.diameterPercent}%;
  max-height: ${SCOPE_META.luminous.diameterPercent}%;
  border: 1.5px solid rgba(132, 246, 255, 0.80);
  box-shadow:
    0 0 28px rgba(82, 240, 255, 0.36),
    0 0 0 2px rgba(18, 48, 66, 0.85),
    0 0 0 220vmax rgba(2, 6, 12, 0.96),
    inset 0 0 40px rgba(5, 22, 34, 0.68),
    inset 0 0 84px rgba(100, 242, 255, 0.16);
}

/* Faceted stealth prism container (Shadow) */
.eq-scope-prism-shell {
  position: relative;
  width: min(94%, 94dvw, calc(min(100dvh, 100dvw) * 1.04));
  aspect-ratio: 1000 / 880;
  max-width: 94%;
  max-height: min(92%, 92dvh);
  will-change: transform;
  animation: eq-scope-enter 160ms cubic-bezier(0.16, 1, 0.3, 1);
}

/* Subtle glass optical sheen confined strictly to outer rim */
.eq-scope-lens-fx {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
  transform: translate3d(var(--scope-px), var(--scope-py), 0);
}

.eq-scope-tactical-lens {
  background:
    radial-gradient(circle closest-side, transparent 78%, rgba(36, 210, 172, 0.10) 91%, rgba(6, 14, 16, 0.68) 100%),
    conic-gradient(from 38deg, rgba(66, 245, 200, 0.08), transparent 18%, rgba(244, 181, 108, 0.06) 42%, transparent 62%, rgba(66, 245, 200, 0.09) 85%, transparent);
  -webkit-mask: radial-gradient(circle closest-side, transparent 72%, #000 100%);
  mask: radial-gradient(circle closest-side, transparent 72%, #000 100%);
}

.eq-scope-luminous-lens {
  background:
    radial-gradient(circle closest-side, transparent 76%, rgba(124, 246, 255, 0.16) 91%, rgba(10, 34, 52, 0.62) 100%),
    conic-gradient(from 120deg, rgba(220, 255, 255, 0.14), transparent 22%, rgba(90, 244, 255, 0.16) 50%, transparent 74%, rgba(200, 244, 255, 0.12));
  -webkit-mask: radial-gradient(circle closest-side, transparent 70%, #000 100%);
  mask: radial-gradient(circle closest-side, transparent 70%, #000 100%);
}

/* SVG layering: outer rim shifts subtly with eye-box parallax, reticle stays dead-center! */
.eq-scope-svg {
  position: absolute;
  inset: 0;
  width: 100% !important;
  height: 100% !important;
  display: block;
}

.eq-scope-svg-housing {
  transform: translate3d(var(--scope-px), var(--scope-py), 0);
  transition: transform 40ms linear;
}

.eq-scope-prism-mask-svg {
  transform: translate3d(calc(var(--scope-px) * 0.65), calc(var(--scope-py) * 0.65), 0);
}

.eq-scope-svg-reticle {
  filter: drop-shadow(0 0 1.5px rgba(0, 0, 0, 0.85));
}

.eq-scope-luminous .eq-scope-svg-reticle {
  filter: drop-shadow(0 0 3px rgba(90, 244, 255, 0.45));
}

.eq-scope-shadow .eq-scope-svg-reticle {
  filter: drop-shadow(0 0 3.5px rgba(255, 46, 102, 0.50));
}

/* Rim glow & subtle charge arc transitions */
.eq-tac-charge-arc,
.eq-lum-plasma-arc,
.eq-shd-charge-edge {
  transition: stroke-dashoffset 45ms linear;
}

.eq-tac-charge-arc {
  filter: drop-shadow(0 0 6px rgba(66, 245, 200, 0.60));
}

.eq-lum-plasma-arc {
  filter: drop-shadow(0 0 8px rgba(90, 244, 255, 0.80));
}

.eq-shd-prism-rim {
  filter: drop-shadow(0 0 8px rgba(255, 46, 102, 0.72));
}

.eq-shd-charge-edge {
  filter: drop-shadow(0 0 5px rgba(255, 49, 102, 0.75));
}

/* Subtle Fire Recoil Kick & Peripheral Edge Flash */
.eq-scope-recoil-flash {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
}

.eq-scope-stage[data-scope-style="tactical"] .eq-scope-recoil-flash {
  background: radial-gradient(circle at center, transparent 48%, rgba(66, 245, 200, 0.14) 84%, transparent 100%);
}

.eq-scope-stage[data-scope-style="luminous"] .eq-scope-recoil-flash {
  background: radial-gradient(circle at center, transparent 46%, rgba(90, 244, 255, 0.20) 84%, transparent 100%);
}

.eq-scope-stage[data-scope-style="shadow"] .eq-scope-recoil-flash {
  background: radial-gradient(circle at center, transparent 46%, rgba(255, 56, 110, 0.18) 84%, transparent 100%);
}

.eq-scope-stage.is-firing .eq-scope-recoil-flash {
  animation: eq-scope-flash 240ms ease-out both;
}

.eq-scope-stage.is-firing .eq-scope-circular-shell,
.eq-scope-stage.is-firing .eq-scope-prism-shell {
  animation: eq-scope-kick 240ms cubic-bezier(0.18, 0.88, 0.32, 1) both;
}

@keyframes eq-scope-enter {
  from { opacity: 0; transform: scale(1.04); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes eq-scope-flash {
  0% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes eq-scope-kick {
  0% { transform: translate3d(0, 0, 0) scale(1); }
  18% { transform: translate3d(0, -9px, 0) scale(1.024); }
  55% { transform: translate3d(0, 2px, 0) scale(0.997); }
  100% { transform: translate3d(0, 0, 0) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .eq-scope-circular-shell,
  .eq-scope-prism-shell {
    animation: none !important;
  }
}
`;

function ensureScopeStyles() {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('eq-scope-styles');
  if (existing) {
    existing.textContent = SCOPE_STYLES_CSS;
    return;
  }
  const styleEl = document.createElement('style');
  styleEl.id = 'eq-scope-styles';
  styleEl.textContent = SCOPE_STYLES_CSS;
  document.head.appendChild(styleEl);
}

// ---------------------------------------------------------------------------
// Interactive Scope Overlay Controller
// ---------------------------------------------------------------------------
export function createScopeOverlay(container, { style = 'luminous' } = {}) {
  ensureScopeStyles();

  const stage = document.createElement('div');
  stage.className = 'eq-scope-stage';
  stage.dataset.scopeStyle = normalizeStyle(style);
  stage.innerHTML = `
    ${buildTacticalMarkup()}
    ${buildLuminousMarkup()}
    ${buildShadowMarkup()}
    <div class="eq-scope-recoil-flash" aria-hidden="true"></div>
  `;
  container.replaceChildren(stage);

  const tacSideArcs = [
    stage.querySelector('[data-scope-arc="tactical-left"]'),
    stage.querySelector('[data-scope-arc="tactical-right"]'),
  ].filter(Boolean);
  const tacBottomArc = stage.querySelector('[data-scope-arc="tactical-bottom"]');
  const tacSideLen = 2 * Math.PI * 442 * (56 / 360);
  const tacBottomLen = 2 * Math.PI * 462 * (40 / 360);

  const lumArcs = [
    stage.querySelector('[data-scope-arc="luminous-left"]'),
    stage.querySelector('[data-scope-arc="luminous-right"]'),
  ].filter(Boolean);
  const lumArcLen = 2 * Math.PI * 454 * (162 / 360);

  const shadowEdgeBar = stage.querySelector('[data-scope-arc="shadow-bottom"]');
  const shadowEdgeLen = 280;

  let activeStyle = normalizeStyle(style);
  let visible = false;
  let breathClock = 0;
  let smoothPx = 0;
  let smoothPy = 0;
  let fireRemaining = 0;

  function setStyle(nextStyle) {
    const clean = normalizeStyle(nextStyle);
    if (clean === activeStyle) return;
    activeStyle = clean;
    stage.dataset.scopeStyle = clean;
  }

  function setVisible(nextVisible) {
    const flag = Boolean(nextVisible);
    if (flag === visible) return;
    visible = flag;
    stage.classList.toggle('is-visible', flag);
    if (!flag) {
      fireRemaining = 0;
      stage.classList.remove('is-firing');
    }
  }

  function triggerFire() {
    if (!visible) return;
    stage.classList.remove('is-firing');
    void stage.offsetWidth;
    stage.classList.add('is-firing');
    fireRemaining = 0.26;
  }

  function update({
    style: nextStyle,
    charge = 1,
    ammo = 5,
    reloading = false,
    swayX = 0,
    swayY = 0,
    dt = 0.016,
  } = {}) {
    if (nextStyle) setStyle(nextStyle);

    const step = clamp(dt, 0, 0.1);
    if (fireRemaining > 0) {
      fireRemaining = Math.max(0, fireRemaining - step);
      if (fireRemaining === 0) stage.classList.remove('is-firing');
    }
    const c = clamp(Number.isFinite(charge) ? charge : 1, 0, 1);
    const ready = !reloading && c >= 0.99;

    stage.style.setProperty('--scope-charge', c.toFixed(3));
    stage.classList.toggle('is-charging', !ready);
    stage.classList.toggle('is-low-ammo', ammo <= 1);

    // Subtle organic breath + mouse eye-box parallax (outer rim/vignette only; center dot stays dead-center!)
    breathClock = (breathClock + step) % 60;
    const breathX = Math.sin(breathClock * 1.15) * 1.4;
    const breathY = Math.cos(breathClock * 1.65) * 1.8;
    const targetPx = clamp(swayX, -1, 1) * 9.0 + breathX;
    const targetPy = clamp(swayY, -1, 1) * 8.0 + breathY;
    const k = Math.min(1, step * 12);
    smoothPx += (targetPx - smoothPx) * k;
    smoothPy += (targetPy - smoothPy) * k;
    stage.style.setProperty('--scope-px', `${smoothPx.toFixed(2)}px`);
    stage.style.setProperty('--scope-py', `${smoothPy.toFixed(2)}px`);

    // Subtle rim charge glows (zero interior clutter!)
    const tacSideOffset = (tacSideLen * (1 - c)).toFixed(2);
    for (const arc of tacSideArcs) arc.style.strokeDashoffset = tacSideOffset;
    if (tacBottomArc) tacBottomArc.style.strokeDashoffset = (tacBottomLen * (1 - c)).toFixed(2);

    const lumOffset = (lumArcLen * (1 - c)).toFixed(2);
    for (const arc of lumArcs) arc.style.strokeDashoffset = lumOffset;

    if (shadowEdgeBar) {
      shadowEdgeBar.style.strokeDashoffset = (shadowEdgeLen * (1 - c)).toFixed(2);
    }
  }

  update({ style: activeStyle, charge: 1, ammo: 5, reloading: false, dt: 0 });

  return {
    element: stage,
    setStyle,
    setVisible,
    update,
    triggerFire,
    getStyle: () => activeStyle,
  };
}
