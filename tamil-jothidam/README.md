# YUKI ஜாதக கணிப்பான் (YUKI Jathaga Kanippan)

Static web app: name + date/time/place of birth → full Tamil horoscope.
Open `index.html` in a browser (no server or build needed), or use the single-file `YUKI-Jathaga-Kanippan.html`, which has everything inlined.

Front page has an index: tap a tile to open that page directly.

Shows: South Indian rasi & navamsa charts, janana panchangam (Tamil year/month/day, vaaram,
tithi, nakshatra, yoga, karana, sunrise, nazhigai), planet positions (Lahiri sidereal),
nakshatra profile (gana, yoni, nadi, rajju, name letters), Vimshottari dasa–bhukti,
doshams (Chevvai, Rahu–Ketu, Kala Sarpa), today's transits (Ezharai/Ashtama Sani, Guru balam),
general predictions, planet-in-sign and planet-in-house predictions, yogas, dasa-wise predictions,
marriage timing (dasa–bhukti + Jupiter transit), numerology, 10-porutham marriage matching and a
combined family horoscope (members' current periods, relationship harmony, remedies).

- `palan.js` – prediction texts and rules (planet palan, yogas, marriage timing, yearly future palan, best-match stars, family).
- Voice input: mic button fills name, gender, date, time and place from speech (Chrome Web Speech API, or the artifact dictation capability).
- `build.py` – builds the single-file `YUKI-Jathaga-Kanippan.html`.
- `astro.js` – calculation engine (uses `astronomy.min.js`, astronomy-engine 2.1.19, MIT).
- Data stays in the browser; saved profiles use localStorage.

## Android app

`YUKI-Jathagam.apk` is the same app in an Android WebView (works offline; mic uses the phone's
speech recogniser). Rebuild with `android/build_apk.sh` (no Gradle needed; see the script for the
Ubuntu packages). The signing keystore is not committed: app updates must be signed with the same key.

## புதிய வசதிகள்
- **இன்றைய ராசிபலன்**: 12 ராசிகளுக்கும் சந்திர கோசாரப் பலன், நட்சத்திர மதிப்பீடு, சந்திராஷ்டமம், அதிர்ஷ்ட நிறம், எண்.
- **நல்ல நேரம், ராகு காலம்**: ஊர் வாரியான சூரிய உதயம், ராகு காலம், எமகண்டம், குளிகை, அபிஜித், நல்ல நேரம், ஹோரைகள், திதி / நட்சத்திரம் / யோகம் முடியும் நேரம்.
- **ஜாதக அறிக்கை (PDF / பகிர்வு)**: முழு ஜாதகம், தசா புக்தி அட்டவணை உட்பட; Android-ல் PDF ஆகச் சேமிக்கலாம், WhatsApp-ல் பகிரலாம்.
- **முழு ஜாதகப் பொருத்தம்**: 10 பொருத்தம், செவ்வாய் / ராகு-கேது தோஷ சாம்யம், பாப சாம்யம், தசா சந்தி, இருவரின் நடப்பு தசா புக்தி.
- **அந்தரம்**: நடப்பு புக்தியின் அந்தரக் காலங்கள்.
