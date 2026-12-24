export const app = document.getElementById('app');
export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* tryb prywatny */ }
  return null;
}

export const credit = '<footer class="credit">Wykonanie: <img class="on-light" src="img/husk-lockup-dark.svg" alt="huSk"><img class="on-dark" src="img/husk-lockup-light.svg" alt="huSk"></footer>';

const BULBS = 24;
export const lights = () => `<div class="lights" aria-hidden="true">${'<i></i>'.repeat(BULBS)}</div>`;
/** Girlanda jest zegarem: żaróweczki gasną wraz z upływem czasu (fraction 1 → 0). */
export function setLights(fraction) {
  const on = Math.ceil(fraction * BULBS);
  document.querySelectorAll('.lights i').forEach((b, i) => b.classList.toggle('off', i >= on));
}

export function snow() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'snow';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 26; i++) {
    const f = document.createElement('i');
    const size = 3 + Math.random() * 6;
    f.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${9 + Math.random() * 12}s;animation-delay:${-Math.random() * 20}s`;
    box.append(f);
  }
  document.body.prepend(box);
}

/** Nie pozwala wygasić ekranu w trakcie gry. */
export function keepAwake() {
  const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
  ask();
  document.addEventListener('visibilitychange', ask);
  document.addEventListener('click', ask, { once: true });
}
