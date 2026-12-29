// Czytelnia działa w całości w przeglądarce. Bez JavaScriptu nadal da się czytać, brakuje tylko filtrów i czytania na głos.
const $ = (sel) => document.querySelector(sel);
const proste = (s) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

// ---------- spis treści: szukanie i tematy ----------
const pole = $('#szukaj');
if (pole) {
  const karty = [...document.querySelectorAll('.karty li')], tematy = [...document.querySelectorAll('.kat button')];
  let kat = '';
  const jezyk = document.documentElement.lang, formy = $('#ile').dataset.formy.split('|');
  const ile = (n) => `${n} ${formy[(formy.length > 2 ? ['one', 'few'] : ['one']).indexOf(new Intl.PluralRules(jezyk).select(n))] ?? formy.at(-1)}`;
  const pokaz = () => {
    const slowa = proste(pole.value).split(/[^\p{L}\p{N}]+/u).filter(Boolean); // w spisie słowa są bez znaków przestankowych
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

// Zmiana języka w Czytelni zmienia go też w grze.
for (const a of document.querySelectorAll('[data-jezyk]')) a.onclick = () => { try { localStorage.setItem('husk-jezyk', a.dataset.jezyk); } catch { /* tryb prywatny */ } };

// ---------- artykuł ----------
const toc = $('.toc');
if (toc && matchMedia('(min-width:640px)').matches) toc.open = true;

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
