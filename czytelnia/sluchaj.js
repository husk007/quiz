// „Posłuchaj”: czyta artykuł głosem wbudowanym w telefon lub komputer (Web Speech API). Nic nie wysyła i nic nie kosztuje.
const pasek = document.querySelector('.sluchaj'), mowa = window.speechSynthesis;
if (pasek && mowa && window.SpeechSynthesisUtterance) {
  const [graj, stop, tempo] = ['#graj', '#stop', '#tempo'].map((s) => pasek.querySelector(s));
  const napis = pasek.querySelector('#graj span'), ikona = pasek.querySelector('#graj i'), uwaga = document.querySelector('#glos');
  const BRAK = 'To urządzenie nie ma polskiego głosu. Dodaj go w ustawieniach telefonu (szukaj: „zamiana tekstu na mowę” albo „treść mówiona”) i odśwież stronę.';
  const BLAD = 'Nie udało się uruchomić czytania. Spróbuj jeszcze raz albo otwórz stronę w innej przeglądarce.';

  // Czytamy po kawałku, bo długie teksty niektóre przeglądarki urywają w połowie.
  const kawalki = [];
  for (const el of document.querySelectorAll('.artykul h1, .lead, article h2, article > p, .ramka > *')) {
    const zdania = el.textContent.trim().replace(/([.!?…][”")]*)\s+(?=[\p{Lu}„])/gu, '$1\n').split('\n');
    let t = '';
    for (const z of zdania) {
      if (t && t.length + z.length > 160) { kawalki.push({ el, t }); t = ''; }
      t += (t ? ' ' : '') + z;
    }
    kawalki.push({ el, t });
  }

  let nr = 0, stan = 'stop', bieg = 0, teraz = null, straz = 0, mowi = null; // mowi: bez odwołania Chrome potrafi zgubić zdarzenie końca
  const polski = () => {
    const pl = mowa.getVoices().filter((g) => /^pl\b/i.test(g.lang.replace('_', '-')));
    return pl.find((g) => g.localService) || pl[0];
  };
  const widac = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const zaznacz = (el) => {
    if (el === teraz) return;
    const sledzi = !teraz || widac(teraz); // kto przewinął gdzie indziej, tego nie ciągniemy z powrotem
    teraz?.classList.remove('czytane');
    teraz = el;
    if (!el) return;
    el.classList.add('czytane');
    const r = el.getBoundingClientRect();
    if (sledzi && (r.top < pasek.offsetHeight + 8 || r.bottom > innerHeight)) el.scrollIntoView({ block: 'center' });
  };
  const ustaw = (s) => {
    stan = s;
    napis.textContent = s === 'gra' ? 'Pauza' : s === 'pauza' ? 'Wznów' : 'Posłuchaj';
    ikona.textContent = s === 'gra' ? '⏸' : '▶';
    stop.hidden = s === 'stop';
    pasek.classList.toggle('dziala', s !== 'stop');
  };
  // Zwykłe pause() nie działa na Androidzie, więc przerywamy i pamiętamy miejsce.
  const przerwij = () => { bieg++; clearTimeout(straz); mowa.cancel(); };
  const pauza = () => { przerwij(); ustaw('pauza'); };
  const koniec = () => { przerwij(); nr = 0; zaznacz(null); ustaw('stop'); };
  const blad = (tekst) => { pauza(); uwaga.textContent = tekst; uwaga.hidden = false; };

  const czytaj = () => {
    if (nr >= kawalki.length) return koniec();
    const moj = ++bieg, { el, t } = kawalki[nr], glos = polski();
    const nadal = (f) => (e) => { if (moj === bieg) f(e); };
    mowi = new SpeechSynthesisUtterance(t);
    mowi.lang = 'pl-PL';
    if (glos) mowi.voice = glos;
    mowi.rate = +tempo.value;
    mowi.onstart = nadal(() => clearTimeout(straz));
    mowi.onend = nadal(() => { clearTimeout(straz); nr++; czytaj(); });
    mowi.onerror = nadal((e) => {
      if (/interrupted|canceled/.test(e.error)) pauza(); // przerwał nam telefon, np. rozmową
      else blad(/unavailable/.test(e.error) ? BRAK : BLAD);
    });
    zaznacz(el);
    ustaw('gra');
    clearTimeout(straz);
    straz = setTimeout(nadal(() => blad(polski() ? BLAD : BRAK)), 6000);
    mowa.speak(mowi);
  };

  graj.onclick = () => {
    uwaga.hidden = true;
    if (stan === 'gra') return pauza();
    if (mowa.getVoices().length && !polski()) return blad(BRAK);
    mowa.cancel();
    czytaj();
  };
  stop.onclick = () => { koniec(); graj.focus(); };
  try { const t = localStorage.getItem('husk-tempo'); if ([...tempo.options].some((o) => o.value === t)) tempo.value = t; } catch { /* tryb prywatny */ }
  tempo.onchange = () => {
    try { localStorage.setItem('husk-tempo', tempo.value); } catch { /* tryb prywatny */ }
    if (stan === 'gra') { przerwij(); czytaj(); }
  };
  mowa.getVoices(); // pierwsze wywołanie dopiero zamawia listę głosów
  mowa.cancel();    // głos z poprzedniej strony
  addEventListener('pagehide', () => { if (stan === 'gra') pauza(); });
  pasek.hidden = false;
}
