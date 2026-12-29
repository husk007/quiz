// Mosty między quizem a Czytelnią. Mapa pytań dogrywa się dopiero wtedy, gdy jest potrzebna, a sieć gry nic o tym nie wie.
import { ile, jezyk, t } from './i18n.js';
import { podpis } from './podpis.js';
import { esc, store } from './ui.js';

export const ILE = 41; // liczba gotowych artykułów; wpisuje ją npm run czytelnia
const JEZYKI_CZYTELNI = ['pl', 'en', 'es', 'de', 'uk', 'fr']; // te języki mają wszystkie artykuły; wpisuje je npm run czytelnia
export const jestCzytelnia = () => ILE > 0 && JEZYKI_CZYTELNI.includes(jezyk);
export const adresCzytelni = () => (jezyk === 'pl' ? 'czytelnia/' : `czytelnia/${jezyk}/`);
export const ileArtykulow = ile(ILE, 'artykuly');

let mapa = null; // podpis pytania -> { slug, tytul }
export function wczytajMape(gotowe = () => {}) {
  if (!jestCzytelnia()) return;
  const v = new URL(import.meta.url).search;
  Promise.all([import('./czytelnia-mapa.js'), jezyk === 'pl' ? { TYTULY: {} } : import(`./lang/${jezyk}-tytuly.js${v}`)]).then(([m, { TYTULY }]) => {
    mapa = new Map();
    for (const [slug, tytul, podpisy] of m.MAPA) for (const p of podpisy.split(' ')) mapa.set(p, { slug, tytul: TYTULY[slug] ?? tytul });
    gotowe();
  }).catch(() => { /* bez mapy gra działa normalnie, tylko bez odnośników */ });
}

export const rozdzial = (pytanie) => {
  const a = mapa?.get(podpis(pytanie));
  return a ? `<p class="chapter">${t`Rozdział: ${esc(a.tytul)}`}</p>` : '';
};

/** Zapamiętuje na tym telefonie, jak poszło pytanie, żeby po grze podsunąć pasujące artykuły. */
export function zapamietaj(gid, pytanie, blad) {
  let log = store('husk-czytelnia');
  if (log?.gid !== gid) log = { gid, pytania: {} };
  const p = podpis(pytanie), wynik = blad ? 1 : 0;
  if (log.pytania[p] === wynik) return;
  log.pytania[p] = wynik;
  store('husk-czytelnia', log);
}
export const wynikiPytan = (teksty) => teksty.map((t) => [podpis(t), 0]);
export const zapamietane = (gid) => {
  const log = store('husk-czytelnia');
  return log?.gid === gid ? Object.entries(log.pytania) : [];
};

/** Od 2 do 4 artykułów: najpierw te z pomyłkami, potem te, z których padło najwięcej pytań. */
export function polecane(wyniki, zrodlo = mapa) {
  const licznik = new Map();
  for (const [p, blad] of wyniki) {
    const a = zrodlo?.get(p);
    if (!a) continue;
    const w = licznik.get(a.slug) || { ...a, bledy: 0, razem: 0 };
    w.bledy += blad;
    w.razem++;
    licznik.set(a.slug, w);
  }
  return [...licznik.values()].sort((a, b) => b.bledy - a.bledy || b.razem - a.razem).slice(0, 4);
}

/** Sekcja na koniec gry. Nowa karta, żeby pokój i „Zagraj jeszcze raz” zostały na miejscu. */
export function doPoczytania(wyniki) {
  const lista = polecane(wyniki);
  if (!lista.length) return '';
  const link = (href, tekst) => `<li><a href="${href}?z=gry" target="_blank" rel="noopener">${tekst}</a></li>`;
  return `<section class="reads"><h2>${t`Poczytaj po grze`}</h2><ul>${lista.map((a) => link(`${adresCzytelni()}${a.slug}.html`, esc(a.tytul))).join('')}${lista.length < 2 ? link(adresCzytelni(), t`Cała Świąteczna Czytelnia`) : ''}</ul><p class="hint">${t`Otworzy się w nowej karcie. Gra poczeka w&nbsp;tej.`}</p></section>`;
}
