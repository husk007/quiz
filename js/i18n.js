// Języki. Kluczem tłumaczenia jest polski tekst, a gra przez sieć zawsze mówi po polsku: każde urządzenie tłumaczy u siebie.
export const JEZYKI = {
  pl: { nazwa: 'Polski', glos: 'pl-PL' },
  en: { nazwa: 'English', glos: 'en-GB' },
  es: { nazwa: 'Español', glos: 'es-ES' },
  de: { nazwa: 'Deutsch', glos: 'de-DE' },
  uk: { nazwa: 'Українська', glos: 'uk-UA' },
  fr: { nazwa: 'Français', glos: 'fr-FR' },
};
const KLUCZ = 'husk-jezyk';

/** Najpierw wybór z tego urządzenia. Potem polski, jeśli jest wśród języków przeglądarki, a na końcu pierwszy, który znamy. */
export function wybierzJezyk(zapisany, przegladarka) {
  if (Object.hasOwn(JEZYKI, zapisany || '')) return zapisany;
  const kody = (przegladarka || []).map((k) => k.toLowerCase().split(/[-_]/)[0]);
  return kody.includes('pl') ? 'pl' : kody.find((k) => Object.hasOwn(JEZYKI, k)) || 'pl';
}
let zapisany = null;
try { zapisany = localStorage.getItem(KLUCZ); } catch { /* tryb prywatny */ }
export let jezyk = typeof document === 'undefined' ? 'pl' : wybierzJezyk(zapisany, navigator.languages);

let napisy = {}, pytania = null; // pytania: treść po polsku -> { q, note, opcje: Map(po polsku -> tłumaczenie) }

/** Plik pytań: numer|pytanie|odpowiedzi w kolejności z bazy|ciekawostka. Prawda/fałsz bez odpowiedzi. */
export function czytajPytania(tekst) {
  const m = new Map();
  for (const w of tekst.split('\n')) {
    if (!w.trim() || w.startsWith('#')) continue;
    const [id, q, ...reszta] = w.split('|').map((x) => x.trim());
    const note = reszta.pop();
    m.set(id, { q, note, options: reszta.join() === '=' ? [] : reszta }); // „=” oznacza odpowiedzi takie jak po polsku
  }
  return m;
}

/** Wczytuje wybrany język. Bez sieci lub przy błędzie gra zostaje po polsku. */
export async function wczytajJezyk(v = '') {
  if (jezyk !== 'pl') {
    try {
      const [m, tekst, baza] = await Promise.all([
        import(`./lang/${jezyk}.js?v=${v}`),
        fetch(new URL(`./lang/${jezyk}.txt?v=${v}`, import.meta.url)).then((r) => { if (!r.ok) throw r.status; return r.text(); }),
        import('./questions.js'),
      ]);
      const przeklad = czytajPytania(tekst);
      napisy = m.NAPISY;
      pytania = new Map();
      for (const q of baza.QUESTIONS) {
        const p = przeklad.get(q.id);
        if (p) pytania.set(q.q, { q: p.q, note: p.note, opcje: new Map(q.options.map((o, i) => [o, q.type === 'tf' ? tr(o) : p.options[i] ?? o])) });
      }
    } catch { jezyk = 'pl'; napisy = {}; pytania = null; }
  }
  document.documentElement.lang = jezyk;
  document.title = tr('Świąteczny quiz');
}

const wstaw = (wzor, w) => wzor.replace(/\{(\d)\}/g, (_, i) => w[i]);
/** tr('Pytanie {0} z {1}', 2, 5) */
export const tr = (klucz, ...w) => wstaw(napisy[klucz] ?? klucz, w);
/** t`Pytanie ${2} z ${5}` */
export const t = (s, ...w) => tr(s.reduce((a, x, i) => `${a}{${i - 1}}${x}`), ...w);

const FORMY = { pytania: 'pytanie|pytania|pytań', wygrane: 'wygrana|wygrane|wygranych', artykuly: 'artykuł|artykuły|artykułów' };
const KOLEJNOSC = { pl: ['one', 'few', 'many'], uk: ['one', 'few', 'many'] };
/** Liczba z odmienionym rzeczownikiem: ile(3, 'pytania') → „3 pytania”. */
export function ile(n, co) {
  const formy = (napisy['#' + co] ?? FORMY[co]).split('|');
  const i = (KOLEJNOSC[jezyk] || ['one']).indexOf(new Intl.PluralRules(jezyk).select(n));
  return `${n} ${formy[i] ?? formy.at(-1)}`;
}

/** Stan gry z treścią pytania w języku tego urządzenia; po = polska treść, potrzebna Czytelni. */
export function przeloz(s) {
  const p = s.question && pytania?.get(s.question);
  const wynik = { ...s, po: s.question, cat: s.cat && tr(s.cat) };
  if (p) Object.assign(wynik, { question: p.q, note: s.note && p.note, options: s.options && s.options.map((o) => p.opcje.get(o) ?? o) });
  return wynik;
}
/** To samo dla wpisu z bazy pytań. */
export function przelozPytanie(q) {
  const { question, note, options, cat } = przeloz({ question: q.q, note: q.note, options: q.options, cat: q.cat });
  return { ...q, q: question, note, options, cat };
}

/** Wybór języka. Strona wczytuje się od nowa, ale gra jest zapisana, więc nic nie ginie. */
export const wyborJezyka = () => `<label class="jezyk"><span aria-hidden="true">🌐</span><span class="sr">${jezyk === 'pl' ? 'Język' : tr('Język')} / Language</span><select data-jezyk>${Object.entries(JEZYKI).map(([k, j]) => `<option value="${k}" lang="${k}" ${k === jezyk ? 'selected' : ''}>${j.nazwa}</option>`).join('')}</select></label>`;
if (typeof document !== 'undefined') document.addEventListener('change', (e) => {
  if (!e.target.matches?.('[data-jezyk]')) return;
  try { localStorage.setItem(KLUCZ, e.target.value); } catch { /* tryb prywatny */ }
  location.reload();
});
