// „Posłuchaj”: czyta artykuł głosem wbudowanym w telefon lub komputer (Web Speech API). Nic nie wysyła i nic nie kosztuje.
const pasek = document.querySelector('.sluchaj'), mowa = window.speechSynthesis;
if (pasek && mowa && window.SpeechSynthesisUtterance) {
  const [graj, stop, tempo] = ['#graj', '#stop', '#tempo'].map((s) => pasek.querySelector(s));
  const napis = pasek.querySelector('#graj span'), ikona = pasek.querySelector('#graj i'), uwaga = document.querySelector('#glos');
  const { brak: BRAK, blad: BLAD, posluchaj, pauza: napisPauza, wznow } = pasek.dataset;
  const jezyk = document.documentElement.lang, GLOSY = { pl: 'pl-PL', en: 'en-GB', es: 'es-ES', de: 'de-DE', uk: 'uk-UA', fr: 'fr-FR' };

  // Czytamy po kawałku, bo długie teksty niektóre przeglądarki urywają w połowie.
  const kawalki = [];
  for (const el of document.querySelectorAll('.artykul h1, .lead, article h2, article > p, .ramka > *')) {
    const zdania = el.textContent.trim().replace(/([.!?…](?:\s?[”“»")])*)\s+(?=[\p{Lu}„“«¿¡])/gu, '$1\n').split('\n');
    let t = '';
    for (const z of zdania) {
      if (t && t.length + z.length > 160) { kawalki.push({ el, t }); t = ''; }
      t += (t ? ' ' : '') + z;
    }
    kawalki.push({ el, t });
  }

  let nr = 0, stan = 'stop', bieg = 0, teraz = null, straz = 0, mowi = null; // mowi: bez odwołania Chrome potrafi zgubić zdarzenie końca
  const mojGlos = () => {
    const moje = mowa.getVoices().filter((g) => g.lang.toLowerCase().split(/[-_]/)[0] === jezyk);
    return moje.find((g) => g.localService) || moje[0];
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
    napis.textContent = s === 'gra' ? napisPauza : s === 'pauza' ? wznow : posluchaj;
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
    const moj = ++bieg, { el, t } = kawalki[nr], glos = mojGlos();
    const nadal = (f) => (e) => { if (moj === bieg) f(e); };
    mowi = new SpeechSynthesisUtterance(t);
    mowi.lang = glos?.lang.replace('_', '-') || GLOSY[jezyk];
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
    straz = setTimeout(nadal(() => blad(mojGlos() ? BLAD : BRAK)), 6000);
    mowa.speak(mowi);
  };

  graj.onclick = () => {
    uwaga.hidden = true;
    if (stan === 'gra') return pauza();
    if (mowa.getVoices().length && !mojGlos()) return blad(BRAK);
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
