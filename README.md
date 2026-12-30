# 🎄 Świąteczny quiz

Rodzinny quiz bożonarodzeniowy: pytania i wyniki na telefonie mistrza gry (lub na telewizorze), na telefonach graczy pytanie i odpowiedzi A/B/C/D lub prawda/fałsz. Bez instalowania i zakładania kont.

**Gra: https://husk007.github.io/quiz/**

Na stronie głównej są trzy możliwości: **Quiz z rodziną i przyjaciółmi**, **Sprawdź się** i **Świąteczna Czytelnia**.

## Quiz z rodziną i przyjaciółmi

1. Jedna osoba otwiera stronę, wybiera **Quiz z rodziną i przyjaciółmi**, potem **Załóż grę** i decyduje:
   - **Gram z wami**: wpisuje imię i odpowiada razem z innymi na swoim telefonie. Pytania są losowane i przełączają się same.
   - **Tylko prowadzę**: jej ekran pokazuje pytania i wyniki, najlepiej na telewizorze. Pytania mogą być losowe albo zaznaczone z listy.
2. Ustawia liczbę pytań i czas.
3. Pozostali skanują kod QR i wpisują imię.
4. Po kliknięciu **Start!** wszyscy odpowiadają u siebie. Gdy odpowiedzą albo minie czas, widzą poprawną odpowiedź i ciekawostkę.
5. Przy automatycznym przełączaniu następne pytanie pojawia się po 10 sekundach. Osoba, która założyła grę, ma przyciski **Dalej** i **Pauza**.
6. Na koniec każdy widzi pełną tabelę. **Zagraj jeszcze raz** od razu zaczyna kolejną grę z tymi samymi osobami, a spóźnialscy mogą dołączyć tym samym kodem.

Można też zagrać samemu: **Gram z wami** i od razu **Start!**. Na koniec jest ocena i rekord do pobicia, osobny dla każdej liczby pytań i zapisany na telefonie. Samotne gry nie liczą się do klasyfikacji wieczoru.

Grę można zamknąć w każdej chwili linkiem **Zamknij grę**: gracze i telewizor zobaczą tę informację u siebie. Gry zamykają się też same po 24 godzinach od założenia.

### Gdy ktoś przypadkiem wyjdzie z gry

Osoba, która założyła grę, w każdej chwili może kliknąć **Kod QR**. Gra się wtedy zatrzymuje, a kod widać też na telewizorze. Kto wypadł, skanuje kod i wpisuje to samo imię: jego punkty wracają, także w innej przeglądarce. Można też otworzyć stronę główną i kliknąć **Wróć do gry**. Po kliknięciu **Gramy dalej** na trwające pytanie zostaje co najmniej 10 sekund (albo cały czas na odpowiedź, jeśli jest krótszy).

### Ekran na telewizorze

Pytania i wyniki może pokazywać telewizor, a gra dalej działa na telefonie, na którym ją założono. W przeglądarce telewizora (albo komputera podłączonego do telewizora) otwórz stronę, kliknij **Quiz z rodziną i przyjaciółmi**, wpisz kod gry i wybierz **Ekran na TV**. Pokazuje kod QR, pytania, odliczanie, wyniki i klasyfikację wieczoru. Odpowiedzi graczy nie zdradza przed czasem.

Od drugiej wspólnej gry widać też klasyfikację wieczoru: najpierw liczy się liczba wygranych gier, potem suma punktów. **Zakończ wieczór** pokazuje wszystkim zwycięzcę.

**Czytaj na głos** (przycisk przy numerze pytania, osobno na każdym telefonie, u prowadzącego i na telewizorze) czyta pytania, odpowiedzi i ciekawostki głosem wbudowanym w urządzenie. Bez tego przycisku te same komunikaty dostaje czytnik ekranu (VoiceOver, TalkBack, NVDA). Opcja **Gra z czytaniem na głos** w ustawieniach sprawia, że czas rusza dopiero po odczytaniu pytania, a za szybkość nie ma punktów.

Poprawna odpowiedź daje 500 punktów i do 500 dodatkowych za szybkość: komplet przez pierwsze pół sekundy, potem coraz mniej. Remis oznacza to samo miejsce.
W jednej grze żadne pytanie się nie powtarza. W kolejnych grach losowane są najpierw pytania, których jeszcze nie było, także po zamknięciu pokoju. Pula odnawia się po 12 godzinach przerwy albo przyciskiem „Przywróć całą pulę” w ustawieniach.

Lista 800 pytań z odpowiedziami: [PYTANIA.md](PYTANIA.md) (uwaga, spoiler!). Treść zmienia się w `js/questions.js`, `js/questions2.js` i `js/questions3.js`.

## Języki

Gra działa po polsku, angielsku, hiszpańsku, niemiecku, ukraińsku i francusku. Każdy telefon i telewizor ma własny język: gra bierze go z ustawień przeglądarki, a zmienić go można na stronie głównej, przy wpisywaniu imienia, w ustawieniach gry i w poczekalni. W jednej grze każdy może więc czytać to samo pytanie po swojemu, a czytanie na głos przechodzi na wybrany język. Czytelnia też ma wszystkie sześć języków.

Tłumaczenia poprawia się w katalogu `js/lang`, a przy każdej zmianie trzeba podbić `v=` w `index.html`:

- `de.txt` (i podobnie pozostałe) to pytania, po jednym w wierszu: `numer|pytanie|odpowiedź|odpowiedź|odpowiedź|odpowiedź|ciekawostka`. Odpowiedzi stoją w tej samej kolejności co po polsku. Jeden znak `=` zamiast czterech odpowiedzi oznacza „takie same jak po polsku”. Prawda/fałsz: `numer|pytanie|ciekawostka`.
- `de.js` to przyciski i komunikaty: po lewej tekst polski, po prawej tłumaczenie. `{0}` i `{1}` to miejsca na liczby i imiona.

Gdy dojdzie nowe pytanie albo napis, `npm test` wskaże, czego brakuje w którym języku.

## Sprawdź się

Gra dla jednej osoby: 15 losowych pytań, 20 sekund na każde, punkty jak we wspólnej grze, ale z pełnym 1000 za odpowiedź w ciągu 2 sekund. Po odpowiedzi widać ciekawostkę, a następne pytanie rusza dopiero po kliknięciu. Odświeżenie strony nie przerywa gry ani nie zatrzymuje zegara.

Wynik z pierwszej dziesiątki można wpisać do **rankingu 10 najlepszych wyników**, wspólnego dla wszystkich urządzeń. Imię lub pseudonim widzi każdy, kto otworzy ranking.

- Ranking działa bez serwera i opłat: lista jest zapamiętaną wiadomością na tych samych publicznych brokerach co gra. Każde urządzenie, które otworzy „Sprawdź się”, przechowuje kopię i uzupełnia nią brokery, które listę zgubiły.
- To zabawa, a nie zabezpieczony system: publiczne brokery nie dają gwarancji, a ktoś znający się na programowaniu może dopisać zmyślony wynik.
- Żeby zacząć ranking od zera (na przykład przez niestosowne imię), podbij `SEZON` w `js/ranking.js` i wszystkie `v=` w `index.html`, a potem uruchom `npm run czytelnia`.

## Świąteczna Czytelnia

Artykuły o świętach na podstawie pytań z quizu: https://husk007.github.io/quiz/czytelnia/. Po grze quiz podpowiada te, które pasują do pytań z rundy, najpierw do pomyłek.

- `czytelnia/dane.js`: tytuły, zajawki, słowa do wyszukiwarki i przydział wszystkich 800 pytań.
- `czytelnia/tresc/<slug>.md`: teksty. Działają akapity, `## śródtytuł`, `**mocno**`, `*kursywa*` i ramka: `> **Tytuł**`, a w następnym wierszu `> treść`.
- `npm run czytelnia` składa z tego gotowe strony. Artykuł bez pliku z tekstem nie pojawia się ani w spisie, ani w quizie.
- `czytelnia/tresc/<język>/<slug>.md`: tłumaczenia tekstów, z tą samą liczbą śródtytułów, akapitów i ramek co po polsku.
- `czytelnia/lang/<język>.js`: napisy na stronach Czytelni, nazwy tematów oraz tytuły, zajawki i słowa do wyszukiwarki. Język pojawia się na stronie dopiero wtedy, gdy ma komplet artykułów.
- `czytelnia/sluchaj.js`: przycisk „Posłuchaj”. Czyta głosem wbudowanym w urządzenie, bez dodatkowych usług.

Nowe pytanie w quizie trzeba dopisać do artykułu w `dane.js`; pilnuje tego `npm test`.

## Uruchomienie na GitHub Pages

*Settings → Pages → Source: Deploy from a branch → `main`, `/ (root)` → Save*. Po minucie lub dwóch strona działa.

## Dobrze wiedzieć

- Telefon, na którym założono grę, musi mieć stronę otwartą na wierzchu, także gdy jego właściciel gra. Odświeżenie strony nie przerywa gry.
- Każdy telefon potrzebuje internetu. Jeśli Wi-Fi blokuje połączenie, pomagają dane komórkowe.
- Telefony porozumiewają się przez darmowe publiczne brokery MQTT, przez kilka naraz na wypadek awarii jednego. Wiadomości są szyfrowane kluczem z kodu gry. Kto zna kod, może dołączyć.

## Dla programistów

```
npm install
npm start      # http://localhost:8080
npm test       # baza pytań, logika i Czytelnia
npm run e2e    # cała gra: mistrz i trzech graczy w przeglądarce
npm run e2e:gram  # cała gra, w której mistrz też odpowiada
npm run e2e:powrot  # pauza z kodem QR i powrót gracza
npm run e2e:sprawdz  # „Sprawdź się” i wspólny ranking na dwóch urządzeniach
npm run e2e:koniec  # zamykanie gry, ręczne i po 24 godzinach
npm run e2e:jezyki  # jedna gra w sześciu językach
npm run e2e:czytelnia  # spis, artykuły, „Posłuchaj” i odnośniki po grze
npm run czytelnia  # składa strony Czytelni
```

`LIVE=1 npm run e2e` gra przez prawdziwe publiczne brokery. Wykorzystane biblioteki: [MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT); kroje Nunito i Berkshire Swash (OFL).

Wykonanie:

<picture><source media="(prefers-color-scheme: dark)" srcset="img/husk-lockup-light.svg"><img src="img/husk-lockup-dark.svg" alt="huSk" width="200"></picture>
