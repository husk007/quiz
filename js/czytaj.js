// Czytanie gry na głos: głosem wbudowanym w urządzenie albo, gdy jest wyłączone, przez czytnik ekranu.
import { jezyk, JEZYKI, t } from './i18n.js';
import { LETTERS } from './logic.js';
import { store } from './ui.js';

const mowa = window.speechSynthesis, KLUCZ = 'husk-czytaj';
export const umie = !!(mowa && window.SpeechSynthesisUtterance);
const BRAK = t`To urządzenie nie ma polskiego głosu. Dodaj go w ustawieniach (szukaj: „zamiana tekstu na mowę”).`;

let wlaczone = umie && store(KLUCZ) === true;
let stan = null, wynik = '', ostatni = '', uwaga = '', czeka = false;
let odrysuj = () => {}, region = null;
let kolejka = []; // trzymamy odwołania, bo Chrome potrafi zgubić wypowiedź, której nikt nie pamięta

const mojGlos = () => {
  const moje = mowa.getVoices().filter((g) => g.lang.toLowerCase().split(/[-_]/)[0] === jezyk);
  return moje.find((g) => g.localService) || moje[0];
};

const zdanie = (x) => (/[.!?…]["”“»]?$/.test(x) ? x : x + '.');
export const tekstOdpowiedzi = (o) => (o.length === 2 ? t`Prawda czy fałsz?` : o.map((x, i) => `${LETTERS[i]}: ${zdanie(x)}`).join(' '));
export const tekstPytania = (s) => `${t`Pytanie ${s.qi + 1} z ${s.qn}`}. ${zdanie(s.question || '')}`;
export const tekstWyniku = (s) => `${t`Poprawna odpowiedź`}: ${zdanie(s.options[s.correct])} ${s.note || ''}`;

/** Cały tekst obecnego ekranu; dalszyCiag = pytanie już było, zostały odpowiedzi. */
function tekst(dalszyCiag) {
  if (!stan || stan.paused) return '';
  switch (stan.phase) {
    case 'read': return tekstPytania(stan);
    case 'question': return (dalszyCiag ? '' : tekstPytania(stan) + ' ') + tekstOdpowiedzi(stan.options);
    case 'reveal': return `${wynik} ${tekstWyniku(stan)}`.trim();
    case 'end': return wynik;
    default: return '';
  }
}

function cisza() {
  kolejka = [];
  if (umie) mowa.cancel();
}

/** Mówi tekst; dopisz = po tym, co właśnie jest czytane. */
function powiedz(co, dopisz = false) {
  if (!wlaczone) { if (region) region.textContent = co; return; }
  if (!dopisz) cisza();
  if (!co) return;
  const glos = mojGlos();
  if (!glos && mowa.getVoices().length) { zglos(BRAK); return; }
  // po jednym zdaniu lub dwóch, bo długie teksty niektóre przeglądarki urywają w połowie
  const kawalki = [''];
  for (const z of co.replace(/([.!?…][”"“»]?)\s+/g, '$1\n').split('\n')) {
    if (kawalki.at(-1) && kawalki.at(-1).length + z.length > 160) kawalki.push('');
    kawalki[kawalki.length - 1] += (kawalki.at(-1) ? ' ' : '') + z;
  }
  for (const k of kawalki) {
    const u = new SpeechSynthesisUtterance(k);
    u.lang = glos?.lang.replace('_', '-') || JEZYKI[jezyk].glos;
    if (glos) u.voice = glos;
    u.onend = () => { kolejka = kolejka.filter((x) => x !== u); };
    u.onerror = (e) => {
      if (!kolejka.includes(u)) return;
      if (e.error === 'not-allowed') czeka = true; // po odświeżeniu strony głos rusza dopiero po dotknięciu
      else if (/unavailable/.test(e.error)) zglos(BRAK);
    };
    kolejka.push(u);
    mowa.speak(u);
  }
}
function zglos(co) { if (uwaga !== co) { uwaga = co; odrysuj(); } }

/** Wołane przy każdej zmianie stanu gry; to samo nie jest czytane dwa razy. */
export function czytajGre(s, w = '') {
  const klucz = [s.gid, s.qi, s.phase, !!s.paused].join(':');
  stan = s;
  wynik = w;
  if (klucz === ostatni) return;
  const dalszyCiag = ostatni === [s.gid, s.qi, 'read', false].join(':') && s.phase === 'question';
  ostatni = klucz;
  powiedz(tekst(dalszyCiag), dalszyCiag);
}
/** Krótki komunikat, np. po wybraniu odpowiedzi; przerywa czytanie. */
export const komunikat = (co) => powiedz(co);

const guzik = (co, napis) => `<button type="button" class="link" id="glos-${co}" data-glos="${co}">${napis}</button>`;
/** Przyciski czytania; tam, gdzie nie ma jeszcze czego powtarzać, tylko włącznik. */
export const przyciski = (powtorz = true) => (!umie ? '' : `<span class="glosy">${wlaczone ? (powtorz ? guzik('powtorz', '🔁 ' + t`Powtórz`) : '') + guzik('wylacz', '🔇 ' + t`Cisza`) : guzik('wlacz', '🔊 ' + t`Czytaj na głos`)}</span>`);
export const uwagaGlosu = () => (wlaczone && uwaga ? `<p class="hint glos-uwaga" role="alert">${uwaga}</p>` : '');

/** Jedno podpięcie na stronę. czytnik = komunikaty także dla czytnika ekranu. */
export function wlaczCzytanie(naZmiane, czytnik = false) {
  odrysuj = naZmiane;
  if (czytnik && !region) {
    region = document.createElement('p');
    region.className = 'sr';
    region.setAttribute('role', 'status');
    document.body.append(region);
  }
  if (!umie) return;
  mowa.getVoices(); // pierwsze wywołanie dopiero zamawia listę głosów
  document.addEventListener('click', (e) => {
    const co = e.target.closest?.('[data-glos]')?.dataset.glos;
    if (co === 'wlacz' || co === 'wylacz') {
      cisza();
      wlaczone = co === 'wlacz';
      uwaga = '';
      store(KLUCZ, wlaczone);
      if (region) region.textContent = '';
      odrysuj();
    }
    if (co === 'wlacz' || co === 'powtorz' || (czeka && wlaczone)) {
      czeka = false;
      powiedz(tekst(false) || (co === 'wlacz' ? t`Czytanie na głos jest włączone.` : ''));
    }
  });
  addEventListener('pagehide', cisza);
}
