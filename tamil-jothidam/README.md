# YUKI ஜாதக கணிப்பான் (YUKI Jathaga Kanippan)

Static web app: name + date/time/place of birth → full Tamil horoscope.
Open `index.html` in a browser (no server or build needed), or use the single-file `YUKI-Jathaga-Kanippan.html`, which has everything inlined.

Shows: South Indian rasi & navamsa charts, janana panchangam (Tamil year/month/day, vaaram,
tithi, nakshatra, yoga, karana, sunrise, nazhigai), planet positions (Lahiri sidereal),
nakshatra profile (gana, yoni, nadi, rajju, name letters), Vimshottari dasa–bhukti,
doshams (Chevvai, Rahu–Ketu, Kala Sarpa), today's transits (Ezharai/Ashtama Sani, Guru balam),
general predictions, numerology and 10-porutham marriage matching.

- `astro.js` – calculation engine (uses `astronomy.min.js`, astronomy-engine 2.1.19, MIT).
- Data stays in the browser; saved profiles use localStorage.
