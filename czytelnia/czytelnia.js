// Czytelnia działa w całości w przeglądarce. Bez JavaScriptu nadal da się czytać, brakuje tylko filtrów i listy pytań.
const $ = (sel) => document.querySelector(sel);
const proste = (s) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

// ---------- spis treści: szukanie i tematy ----------
const pole = $('#szukaj');
if (pole) {
  const karty = [...document.querySelectorAll('.karty li')], tematy = [...document.querySelectorAll('.kat button')];
  let kat = '';
  const ile = (n) => `${n} ${n === 1 ? 'artykuł' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'artykuły' : 'artykułów'}`;
  const pokaz = () => {
    const slowa = proste(pole.value).split(/\s+/).filter(Boolean);
    let n = 0;
    for (const k of karty) {
      k.hidden = !((!kat || k.dataset.kat === kat) && slowa.every((s) => k.dataset.szukaj.includes(s)));
      if (!k.hidden) n++;
    }
    for (const t of tematy) t.setAttribute('aria-pressed', t.dataset.kat === kat);
    $('#ile').textContent = ile(n);
    $('#pusto').hidden = n > 0;
  };
  // wybrany temat jest w adresie, więc powrót z artykułu go nie gubi
  const zAdresu = () => {
    let k = '';
    try { k = decodeURIComponent(location.hash.slice(1)); } catch { /* uszkodzony adres */ }
    kat = tematy.some((t) => t.dataset.kat === k) ? k : '';
    pokaz();
  };
  const wybierz = (k) => { kat = k; history.replaceState(null, '', k ? '#' + encodeURIComponent(k) : location.pathname + location.search); pokaz(); };
  tematy.forEach((t) => { t.onclick = () => wybierz(t.dataset.kat); });
  pole.oninput = pokaz;
  $('#wyczysc').onclick = () => { pole.value = ''; wybierz(''); pole.focus(); };
  addEventListener('hashchange', zAdresu);
  addEventListener('pageshow', pokaz); // przeglądarka po „wstecz” przywraca wpisany tekst
  $('.filtry').hidden = false;
  zAdresu();
}

// ---------- artykuł ----------
const toc = $('.toc');
if (toc && matchMedia('(min-width:640px)').matches) toc.open = true;

const spoilery = $('.spoilery');
if (spoilery) {
  let stan = '';
  spoilery.addEventListener('toggle', async () => {
    if (!spoilery.open || stan) return;
    stan = 'wczytuje';
    const miejsce = $('.spoilery .lista');
    try {
      const { QUESTIONS } = await import('../js/questions.js');
      const baza = new Map(QUESTIONS.map((q) => [q.id, q]));
      const ol = document.createElement('ol');
      for (const id of spoilery.dataset.pytania.split(' ')) {
        const q = baza.get(id), li = document.createElement('li'), b = document.createElement('b');
        b.textContent = q.options[q.correct];
        li.append((q.type === 'tf' ? 'Prawda czy fałsz? ' : '') + q.q, b);
        ol.append(li);
      }
      miejsce.replaceChildren(ol);
    } catch {
      stan = ''; // można spróbować jeszcze raz
      miejsce.textContent = 'Nie udało się wczytać pytań. Sprawdź internet, zwiń listę i rozwiń ją ponownie.';
    }
  });
}

// Karta otwarta z trwającej gry: powrót ją zamyka, żeby na jednym telefonie nie otworzyć tej samej gry dwa razy.
try {
  if (new URLSearchParams(location.search).get('z') === 'gry') sessionStorage.setItem('husk-z-gry', '1');
  const powrot = $('#powrot');
  if (powrot && sessionStorage.getItem('husk-z-gry')) powrot.onclick = (e) => {
    e.preventDefault();
    window.close();
    setTimeout(() => { $('#czeka').hidden = false; }, 300);
  };
} catch { /* tryb prywatny: zwykły link do strony głównej */ }
