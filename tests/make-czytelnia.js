// Składa strony Czytelni z czytelnia/dane.js i czytelnia/tresc/*.md: npm run czytelnia
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { QUESTIONS } from '../js/questions.js';
import { podpis } from '../js/podpis.js';
import { ARTYKULY, KATEGORIE, rozwin } from '../czytelnia/dane.js';

const ROOT = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const proste = (s) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const odmiana = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const pytan = (n) => `${n} ${odmiana(n, 'pytanie', 'pytania', 'pytań')}`;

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

export const jestTresc = (a) => existsSync(new URL(`czytelnia/tresc/${a.slug}.md`, ROOT));

const LAMPKI = `<div class="lights" aria-hidden="true">${'<i></i>'.repeat(24)}</div>`;
const STOPKA = `<footer class="credit">Wykonanie: <img class="on-light" src="../img/husk-lockup-dark.svg" alt="huSk"><img class="on-dark" src="../img/husk-lockup-light.svg" alt="huSk"><span class="at">@husk</span></footer>`;

const strona = ({ tytul, opis, v, tresc, glos = false }) => `<!DOCTYPE html>
<!-- Plik składany automatycznie (npm run czytelnia). Zmieniaj czytelnia/dane.js i czytelnia/tresc/. -->
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0c2f27">
<meta name="description" content="${esc(opis)}">
<meta property="og:title" content="${esc(tytul)}">
<meta property="og:description" content="${esc(opis)}">
<meta property="og:locale" content="pl_PL">
<title>${esc(tytul)} | Świąteczna Czytelnia</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📖</text></svg>">
<link rel="stylesheet" href="../css/style.css?v=${v}">
<link rel="stylesheet" href="czytelnia.css?v=${v}">
<script type="module" src="czytelnia.js?v=${v}"></script>${glos ? `
<script type="module" src="sluchaj.js?v=${v}"></script>` : ''}
</head>
<body class="czytelnia">
<a class="skok" href="#tresc">Przejdź do treści</a>
<div id="app">${LAMPKI}
${tresc}
</div>
</body>
</html>
`;

/** Wszystkie pliki, które powinny leżeć w repozytorium: Map(ścieżka -> treść). */
export function zloz() {
  const v = read('index.html').match(/main\.js\?v=(\d+)/)[1];
  const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
  const gotowe = ARTYKULY.filter(jestTresc).map((a) => {
    const glowne = rozwin(a.pytania), t = zMarkdown(read(`czytelnia/tresc/${a.slug}.md`));
    return { ...a, ...t, glowne, ids: [...new Set([...glowne, ...rozwin(a.takze)])], minuty: Math.max(1, Math.round(t.dlugosc / 180)) };
  });
  const pliki = new Map();

  gotowe.forEach((a, i) => {
    const sasiad = (b, klasa, napis) => (b ? `<a class="${klasa}" rel="${klasa}" href="${b.slug}.html"><small>${napis}</small>${esc(b.tytul)}</a>` : '');
    pliki.set(`czytelnia/${a.slug}.html`, strona({ tytul: a.tytul, opis: a.zajawka, v, glos: true, tresc: `<nav class="gora"><a href="./">← Spis treści</a><a href="./#${encodeURIComponent(a.kategoria)}">${esc(a.kategoria)}</a></nav>
<main class="card artykul" id="tresc" tabindex="-1">
<p class="pora"><b>${a.godzina}</b> ${esc(a.chwila)}</p>
<h1>${esc(a.tytul)}</h1>
<p class="lead">${esc(a.zajawka)}</p>
<p class="meta">${a.minuty} min czytania · Łączy ${pytan(a.ids.length)} z quizu</p>
<div class="sluchaj" role="group" aria-label="Czytanie na głos" hidden><button type="button" class="btn" id="graj"><i aria-hidden="true">▶</i> <span>Posłuchaj</span></button><button type="button" class="btn ghost" id="stop" hidden>Stop</button><label>Tempo <select id="tempo"><option value="0.8">wolniej</option><option value="1" selected>zwykłe</option><option value="1.25">szybciej</option><option value="1.5">bardzo szybko</option></select></label></div>
<p class="uwaga" id="glos" role="alert" hidden></p>
<details class="toc"><summary>W tym artykule</summary><ol>${a.naglowki.map((n) => `<li><a href="#${n.id}">${esc(n.tekst.replace(/^\d+\.\s*/, ''))}</a></li>`).join('')}</ol></details>
<article>
${a.html}
</article>
<p class="powrot"><a class="btn gold big" id="powrot" href="../">Wróć do gry i sprawdź się przy stole</a></p>
<p class="hint" id="czeka" role="status" hidden>Gra czeka w poprzedniej karcie. Tę możesz po prostu zamknąć.</p>
<nav class="obok" aria-label="Inne artykuły">${sasiad(gotowe[i - 1], 'prev', 'Poprzedni')}${sasiad(gotowe[i + 1], 'next', 'Następny')}</nav>
<p class="spis"><a href="./">Wszystkie artykuły</a></p>
${STOPKA}
</main>` }));
  });

  const kategorie = KATEGORIE.filter((k) => gotowe.some((a) => a.kategoria === k));
  const ile = `${gotowe.length} ${odmiana(gotowe.length, 'artykuł', 'artykuły', 'artykułów')}`;
  pliki.set('czytelnia/index.html', strona({ tytul: 'Świąteczna Czytelnia', opis: 'Zabawne artykuły o świętach i tradycjach z całego świata, zrobione z pytań świątecznego quizu.', v, tresc: `<nav class="gora"><a href="../">← Świąteczny quiz</a></nav>
<main class="spis-tresci" id="tresc" tabindex="-1">
<header><h1>Świąteczna Czytelnia</h1><p>Tradycje z całego świata, opowiedziane tak, jak się je opowiada przy stole. Ułożone według zegara Wigilii: od budzika, przez pierwszą gwiazdkę, po powrót z pasterki.</p></header>
<search class="filtry" hidden>
<label for="szukaj">Szukaj</label><input id="szukaj" type="search" placeholder="np. karp, Islandia, Kevin" autocomplete="off">
<div class="kat" role="group" aria-label="Temat"><button type="button" data-kat="" aria-pressed="true">Wszystkie</button>${kategorie.map((k) => `<button type="button" data-kat="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('')}</div>
</search>
<p class="ile" id="ile" role="status">${ile}</p>
<ul class="karty">
${gotowe.map((a) => `<li data-kat="${esc(a.kategoria)}" data-szukaj="${esc(proste([a.tytul, a.zajawka, a.slowa, a.kategoria, a.chwila, ...a.naglowki.map((n) => n.tekst)].join(' ')))}"><a href="${a.slug}.html"><span class="pora"><b>${a.godzina}</b> ${esc(a.chwila)}</span><h2>${esc(a.tytul)}</h2><p>${esc(a.zajawka)}</p><span class="meta">${esc(a.kategoria)} · ${a.minuty} min czytania</span></a></li>`).join('\n')}
</ul>
<p class="pusto" id="pusto" hidden>Nic tu nie pasuje. Spróbuj krótszego słowa albo <button type="button" class="link" id="wyczysc">pokaż wszystkie artykuły</button>.</p>
${STOPKA}
</main>` }));

  pliki.set('js/czytelnia-mapa.js', `// Plik składany automatycznie: npm run czytelnia. [adres, tytuł, podpisy pytań]\nexport const MAPA = [\n${gotowe.map((a) => `  ${JSON.stringify([a.slug, a.tytul, a.glowne.map((id) => podpis(byId.get(id).q)).join(' ')])},`).join('\n')}\n];\n`);
  pliki.set('js/czytelnia.js', read('js/czytelnia.js').replace(/export const ILE = \d+/, `export const ILE = ${gotowe.length}`));
  return pliki;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pliki = zloz();
  for (const f of readdirSync(new URL('czytelnia/', ROOT))) if (f.endsWith('.html') && !pliki.has(`czytelnia/${f}`)) unlinkSync(new URL(`czytelnia/${f}`, ROOT));
  for (const [f, tresc] of pliki) writeFileSync(new URL(f, ROOT), tresc);
  console.log(`Gotowe artykuły: ${pliki.size - 3} z ${ARTYKULY.length}`);
}
