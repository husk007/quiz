# 🎄 Świąteczny quiz

Rodzinny quiz bożonarodzeniowy: pytania i wyniki na telefonie mistrza gry (lub na telewizorze), na telefonach graczy pytanie i odpowiedzi A/B/C/D lub prawda/fałsz. Bez instalowania i zakładania kont.

**Gra: https://husk007.github.io/quiz/**

## Jak grać

1. Mistrz gry otwiera stronę i wybiera **Prowadzę grę**.
2. Ustawia liczbę pytań i czas. Pytania mogą być losowe albo zaznaczone z listy.
3. Udostępnia ekran telefonu na telewizor (najlepiej poziomo).
4. Gracze skanują kod QR i wpisują imię.
5. Mistrz klika **Start!**. Gdy wszyscy odpowiedzą albo minie czas, pojawia się wynik. Gracze widzą wtedy u siebie poprawną odpowiedź i ciekawostkę.

Poprawna odpowiedź daje 500 punktów i do 500 dodatkowych za szybkość. Remis oznacza to samo miejsce.
W jednej grze żadne pytanie się nie powtarza. W kolejnych grach losowane są najpierw pytania, których jeszcze nie było, także po zamknięciu pokoju. Pula odnawia się po 12 godzinach przerwy albo przyciskiem „Przywróć całą pulę” w ustawieniach.

Lista 800 pytań z odpowiedziami: [PYTANIA.md](PYTANIA.md) (uwaga, spoiler!). Treść zmienia się w `js/questions.js`, `js/questions2.js` i `js/questions3.js`.

## Uruchomienie na GitHub Pages

*Settings → Pages → Source: Deploy from a branch → `main`, `/ (root)` → Save*. Po minucie lub dwóch strona działa.

## Dobrze wiedzieć

- Mistrz gry musi mieć stronę otwartą na wierzchu. Odświeżenie strony nie przerywa gry.
- Każdy telefon potrzebuje internetu. Jeśli Wi-Fi blokuje połączenie, pomagają dane komórkowe.
- Telefony porozumiewają się przez darmowe publiczne brokery MQTT, przez kilka naraz na wypadek awarii jednego. Wiadomości są szyfrowane kluczem z kodu gry. Kto zna kod, może dołączyć.

## Dla programistów

```
npm install
npm start      # http://localhost:8080
npm test       # baza pytań i logika
npm run e2e    # cała gra: mistrz i trzech graczy w przeglądarce
```

`LIVE=1 npm run e2e` gra przez prawdziwe publiczne brokery. Wykorzystane biblioteki: [MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT); kroje Nunito i Berkshire Swash (OFL).

Wykonanie:

<picture><source media="(prefers-color-scheme: dark)" srcset="img/husk-lockup-light.svg"><img src="img/husk-lockup-dark.svg" alt="huSk" width="200"></picture>
