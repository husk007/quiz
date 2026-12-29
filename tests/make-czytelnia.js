// Składa strony Czytelni z czytelnia/dane.js, czytelnia/tresc i czytelnia/lang: npm run czytelnia
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { QUESTIONS } from '../js/questions.js';
import { podpis } from '../js/podpis.js';
import { ARTYKULY, KATEGORIE, rozwin } from '../czytelnia/dane.js';
import { JEZYKI } from '../js/i18n.js';

const ROOT = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const proste = (s) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// ---------- treść: akapity, „## śródtytuł”, ramka „> **Tytuł**”, **mocno**, *kursywa* ----------
const wiersz = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<em>$1</em>');
export function zMarkdown(md) {
  const naglowki = [];
  const html = md.trim().split(/\n\s*\n/).map((blok) => {
    if (blok.startsWith('## ')) {
      const tekst = blok.slice(3).trim(), id = proste(tekst).replace(/ /g, '-');
      naglowki.push({ id, tekst });
      return `<h2 id="${id}">${wiersz(tekst)}</h2>`;
    }
    if (blok.startsWith('>')) {
      const [tytul, ...reszta] = blok.split('\n').map((l) => l.replace(/^>\s?/, ''));
      return `<aside class="ramka"><b>${esc(tytul.replace(/\*\*/g, ''))}</b><p>${wiersz(reszta.join(' '))}</p></aside>`;
    }
    return `<p>${wiersz(blok.replace(/\n/g, ' '))}</p>`;
  }).join('\n');
  return { html, naglowki, dlugosc: md.split(/\s+/).length };
}

export const plikTresci = (slug, kod = 'pl') => `czytelnia/tresc/${kod === 'pl' ? '' : kod + '/'}${slug}.md`;
export const jestTresc = (a, kod = 'pl') => existsSync(new URL(plikTresci(a.slug, kod), ROOT));

const NAPISY = {}, KAT = {}, ART = {};
for (const kod of Object.keys(JEZYKI)) ({ NAPISY: NAPISY[kod], KAT: KAT[kod] = {}, ART: ART[kod] = {} } = await import(`../czytelnia/lang/${kod}.js`));
/** Język pojawia się w Czytelni dopiero wtedy, gdy ma wszystkie artykuły. */
export const GOTOWE = Object.keys(JEZYKI).filter((kod) => kod === 'pl' || ARTYKULY.every((a) => jestTresc(a, kod) && ART[kod][a.slug]));

const LAMPKI = `<div class="lights" aria-hidden="true">${'<i></i>'.repeat(24)}</div>`;

/** Strony w jednym języku. Polskie leżą w czytelnia/, pozostałe w czytelnia/<kod>/. */
function strony(kod, pliki, v) {
  const N = NAPISY[kod], kat = (k) => KAT[kod][k] ?? k;
  const katalog = kod === 'pl' ? 'czytelnia/' : `czytelnia/${kod}/`, tu = kod === 'pl' ? '' : '../', korzen = tu + '../';
  const formy = (n, co) => { const f = N[co].split('|'), i = ['one', 'few', 'many'].indexOf(new Intl.PluralRules(kod).select(n)); return `${n} ${(f.length > 2 ? f[i] : f[i === 0 ? 0 : 1]) ?? f.at(-1)}`; };
  const w = (wzor, x) => wzor.replace('{0}', x);
  const doJezyka = (inny, plik) => `${tu}${inny === 'pl' ? '' : inny + '/'}${plik}` || './';
  const jezyki = (plik) => (GOTOWE.length < 2 ? '' : `<nav class="jezyki" aria-label="${N.jezyki}"><span aria-hidden="true">🌐</span>${GOTOWE.map((k) => (k === kod ? `<b lang="${k}" aria-current="true">${JEZYKI[k].nazwa}</b>` : `<a lang="${k}" hreflang="${k}" data-jezyk="${k}" href="${doJezyka(k, plik)}">${JEZYKI[k].nazwa}</a>`)).join('')}</nav>\n`);
  const stopka = `<footer class="credit">${N.wykonanie} <img class="on-light" src="${korzen}img/husk-lockup-dark.svg" alt="huSk"><img class="on-dark" src="${korzen}img/husk-lockup-light.svg" alt="huSk"><span class="at">@husk</span></footer>`;

  const strona = ({ tytul, opis, tresc, glos = false }) => `<!DOCTYPE html>
<!-- Plik składany automatycznie (npm run czytelnia). Zmieniaj czytelnia/dane.js, czytelnia/tresc/ i czytelnia/lang/. -->
<html lang="${kod}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0c2f27">
<meta name="description" content="${esc(opis)}">
<meta property="og:title" content="${esc(tytul)}">
<meta property="og:description" content="${esc(opis)}">
<meta property="og:locale" content="${N.lokalizacja}">
<title>${esc(tytul)} | ${N.nazwa}</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📖</text></svg>">
<link rel="stylesheet" href="${korzen}css/style.css?v=${v}">
<link rel="stylesheet" href="${tu}czytelnia.css?v=${v}">
<script async src="https://husk-labs.com/assets/tag.js"></script>
<script type="module" src="${tu}czytelnia.js?v=${v}"></script>${glos ? `
<script type="module" src="${tu}sluchaj.js?v=${v}"></script>` : ''}
</head>
<body class="czytelnia">
<a class="skok" href="#tresc">${N.skok}</a>
<div id="app">${LAMPKI}
${tresc}
</div>
</body>
</html>
`;

  const gotowe = ARTYKULY.filter((a) => jestTresc(a, kod)).map((a) => {
    const t = zMarkdown(read(plikTresci(a.slug, kod)));
    const [tytul, zajawka, slowa, chwila] = ART[kod][a.slug] || [a.tytul, a.zajawka, a.slowa, a.chwila];
    return { ...a, ...t, tytul, zajawka, slowa, chwila, kategoria: kat(a.kategoria), ids: new Set([...rozwin(a.pytania), ...rozwin(a.takze)]).size, minuty: Math.max(1, Math.round(t.dlugosc / 180)) };
  });

  gotowe.forEach((a, i) => {
    const sasiad = (b, klasa, napis) => (b ? `<a class="${klasa}" rel="${klasa}" href="${b.slug}.html"><small>${napis}</small>${esc(b.tytul)}</a>` : '');
    pliki.set(`${katalog}${a.slug}.html`, strona({ tytul: a.tytul, opis: a.zajawka, glos: true, tresc: `<nav class="gora"><a href="./">← ${N.spis}</a><a href="./#${encodeURIComponent(a.kategoria)}">${esc(a.kategoria)}</a></nav>
<main class="card artykul" id="tresc" tabindex="-1">
<p class="pora"><b>${a.godzina}</b> ${esc(a.chwila)}</p>
<h1>${esc(a.tytul)}</h1>
<p class="lead">${esc(a.zajawka)}</p>
<p class="meta">${w(N.min, a.minuty)} · ${w(N.laczy, formy(a.ids, 'pytania'))}</p>
<div class="sluchaj" role="group" aria-label="${N.czytanie}" data-posluchaj="${N.posluchaj}" data-pauza="${N.pauza}" data-wznow="${N.wznow}" data-brak="${N.brak}" data-blad="${N.blad}" hidden><button type="button" class="btn" id="graj"><i aria-hidden="true">▶</i> <span>${N.posluchaj}</span></button><button type="button" class="btn ghost" id="stop" hidden>${N.stop}</button><label>${N.tempo} <select id="tempo">${[0.8, 1, 1.25, 1.5].map((x, n) => `<option value="${x}"${x === 1 ? ' selected' : ''}>${N.tempa[n]}</option>`).join('')}</select></label></div>
<p class="uwaga" id="glos" role="alert" hidden></p>
<details class="toc"><summary>${N.wArt}</summary><ol>${a.naglowki.map((n) => `<li><a href="#${n.id}">${esc(n.tekst.replace(/^\d+\.\s*/, ''))}</a></li>`).join('')}</ol></details>
<article>
${a.html}
</article>
<p class="powrot"><a class="btn gold big" id="powrot" href="${korzen}">${N.wroc}</a></p>
<p class="hint" id="czeka" role="status" hidden>${N.czeka}</p>
<nav class="obok" aria-label="${N.inne}">${sasiad(gotowe[i - 1], 'prev', N.poprzedni)}${sasiad(gotowe[i + 1], 'next', N.nastepny)}</nav>
<p class="spis"><a href="./">${N.wszystkieArt}</a></p>
${jezyki(a.slug + '.html')}${stopka}
</main>` }));
  });

  const kategorie = KATEGORIE.map(kat).filter((k) => gotowe.some((a) => a.kategoria === k));
  pliki.set(`${katalog}index.html`, strona({ tytul: N.nazwa, opis: N.opis, tresc: `<nav class="gora"><a href="${korzen}">← ${N.quiz}</a></nav>
<main class="spis-tresci" id="tresc" tabindex="-1">
<header><h1>${N.nazwa}</h1><p>${N.wstep}</p></header>
${jezyki('')}<search class="filtry" hidden>
<label for="szukaj">${N.szukaj}</label><input id="szukaj" type="search" placeholder="${N.przyklad}" autocomplete="off">
<div class="kat" role="group" aria-label="${N.temat}"><button type="button" data-kat="" aria-pressed="true">${N.wszystkie}</button>${kategorie.map((k) => `<button type="button" data-kat="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('')}</div>
</search>
<p class="ile" id="ile" role="status" data-formy="${N.artykuly}">${formy(gotowe.length, 'artykuly')}</p>
<ul class="karty">
${gotowe.map((a) => `<li data-kat="${esc(a.kategoria)}" data-szukaj="${esc(proste([a.tytul, a.zajawka, a.slowa, a.kategoria, a.chwila, ...a.naglowki.map((n) => n.tekst)].join(' ')))}"><a href="${a.slug}.html"><span class="pora"><b>${a.godzina}</b> ${esc(a.chwila)}</span><h2>${esc(a.tytul)}</h2><p>${esc(a.zajawka)}</p><span class="meta">${esc(a.kategoria)} · ${w(N.min, a.minuty)}</span></a></li>`).join('\n')}
</ul>
<p class="pusto" id="pusto" hidden>${w(N.pusto, `<button type="button" class="link" id="wyczysc">${N.pokaz}</button>`)}</p>
${stopka}
</main>` }));

  if (kod !== 'pl') pliki.set(`js/lang/${kod}-tytuly.js`, `// Plik składany automatycznie: npm run czytelnia. Tytuły artykułów.\nexport const TYTULY = {\n${gotowe.map((a) => `  ${JSON.stringify(a.slug)}: ${JSON.stringify(a.tytul)},`).join('\n')}\n};\n`);
  return gotowe;
}

/** Wszystkie pliki, które powinny leżeć w repozytorium: Map(ścieżka -> treść). */
export function zloz() {
  const v = read('index.html').match(/main\.js\?v=(\d+)/)[1];
  const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
  const pliki = new Map();
  let gotowe;
  for (const kod of GOTOWE) { const g = strony(kod, pliki, v); gotowe ??= g; }
  pliki.set('js/czytelnia-mapa.js', `// Plik składany automatycznie: npm run czytelnia. [adres, tytuł, podpisy pytań]\nexport const MAPA = [\n${gotowe.map((a) => `  ${JSON.stringify([a.slug, a.tytul, rozwin(a.pytania).map((id) => podpis(byId.get(id).q)).join(' ')])},`).join('\n')}\n];\n`);
  pliki.set('js/czytelnia.js', read('js/czytelnia.js').replace(/export const ILE = \d+/, `export const ILE = ${gotowe.length}`).replace(/const JEZYKI_CZYTELNI = \[.*?\]/, `const JEZYKI_CZYTELNI = [${GOTOWE.map((k) => `'${k}'`).join(', ')}]`));
  return pliki;
}

/** Strony leżące teraz w repozytorium. */
export const stareStrony = () => ['', ...Object.keys(JEZYKI).map((k) => k + '/')].filter((d) => existsSync(new URL(`czytelnia/${d}`, ROOT)))
  .flatMap((d) => readdirSync(new URL(`czytelnia/${d}`, ROOT)).filter((f) => f.endsWith('.html')).map((f) => `czytelnia/${d}${f}`));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pliki = zloz();
  for (const f of stareStrony()) if (!pliki.has(f)) unlinkSync(new URL(f, ROOT));
  for (const [f, tresc] of pliki) {
    mkdirSync(new URL('./', new URL(f, ROOT)), { recursive: true });
    writeFileSync(new URL(f, ROOT), tresc);
  }
  for (const kod of Object.keys(JEZYKI)) console.log(`${kod}: ${ARTYKULY.filter((a) => jestTresc(a, kod) && (kod === 'pl' || ART[kod][a.slug])).length} z ${ARTYKULY.length} artykułów${GOTOWE.includes(kod) ? '' : ' (jeszcze ukryty)'}`);
}
