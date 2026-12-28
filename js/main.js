import { wczytajJezyk } from './i18n.js';

// Po aktualizacji gry telefon sam przechodzi na nową wersję (stan gry jest zapisany, więc nic nie ginie).
const VERSION = new URL(import.meta.url).searchParams.get('v');
async function checkVersion() {
  try {
    const html = await (await fetch(location.pathname, { cache: 'no-store' })).text();
    const latest = html.match(/main\.js\?v=(\d+)/)?.[1];
    if (latest && latest !== VERSION && sessionStorage.getItem('husk-updated') !== latest) {
      sessionStorage.setItem('husk-updated', latest); // najwyżej jedna próba, bez pętli odświeżania
      location.reload();
    }
  } catch { /* brak sieci – gramy na tym, co jest */ }
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

// najpierw język, potem reszta gry; bez „await” na najwyższym poziomie, bo starsze telewizory go nie znają
wczytajJezyk(VERSION).then(() => import('./start.js'));
