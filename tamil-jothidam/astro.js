/* Tamil Jothidam calculation engine.
   Planet positions come from astronomy-engine (global `Astronomy`), converted to
   sidereal longitudes with the Lahiri (Chitrapaksha) ayanamsa.
   Works in the browser and in Node (for tests). */
(function (root) {
  const A = root.Astronomy || (typeof require !== 'undefined' ? require('./astronomy.min.js') : null);
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const norm = x => ((x % 360) + 360) % 360;

  /* ---------- Names and tables ---------- */
  const RASI = ['மேஷம்', 'ரிஷபம்', 'மிதுனம்', 'கடகம்', 'சிம்மம்', 'கன்னி', 'துலாம்', 'விருச்சிகம்', 'தனுசு', 'மகரம்', 'கும்பம்', 'மீனம்'];
  const RASI_EN = ['Mesha', 'Rishabha', 'Mithuna', 'Kataka', 'Simha', 'Kanni', 'Thula', 'Vrischika', 'Dhanus', 'Makara', 'Kumbha', 'Meena'];
  // planet keys: Su Mo Ma Me Ju Ve Sa Ra Ke
  const PL = {
    Su: { ta: 'சூரியன்', ab: 'சூரி', en: 'Sun' }, Mo: { ta: 'சந்திரன்', ab: 'சந்', en: 'Moon' },
    Ma: { ta: 'செவ்வாய்', ab: 'செவ்', en: 'Mars' }, Me: { ta: 'புதன்', ab: 'புத', en: 'Mercury' },
    Ju: { ta: 'குரு', ab: 'குரு', en: 'Jupiter' }, Ve: { ta: 'சுக்கிரன்', ab: 'சுக்', en: 'Venus' },
    Sa: { ta: 'சனி', ab: 'சனி', en: 'Saturn' }, Ra: { ta: 'ராகு', ab: 'ராகு', en: 'Rahu' },
    Ke: { ta: 'கேது', ab: 'கேது', en: 'Ketu' }, La: { ta: 'லக்னம்', ab: 'லக்', en: 'Lagna' }
  };
  const RASI_LORD = ['Ma', 'Ve', 'Me', 'Mo', 'Su', 'Me', 'Ve', 'Ma', 'Ju', 'Sa', 'Sa', 'Ju'];
  const NAK = ['அஸ்வினி', 'பரணி', 'கார்த்திகை', 'ரோகிணி', 'மிருகசீரிடம்', 'திருவாதிரை', 'புனர்பூசம்', 'பூசம்', 'ஆயில்யம்', 'மகம்', 'பூரம்', 'உத்திரம்', 'அஸ்தம்', 'சித்திரை', 'சுவாதி', 'விசாகம்', 'அனுஷம்', 'கேட்டை', 'மூலம்', 'பூராடம்', 'உத்திராடம்', 'திருவோணம்', 'அவிட்டம்', 'சதயம்', 'பூரட்டாதி', 'உத்திரட்டாதி', 'ரேவதி'];
  const DASA_ORDER = ['Ke', 'Ve', 'Su', 'Mo', 'Ma', 'Ra', 'Ju', 'Sa', 'Me'];
  const DASA_YEARS = { Ke: 7, Ve: 20, Su: 6, Mo: 10, Ma: 7, Ra: 18, Ju: 16, Sa: 19, Me: 17 };
  const GANA_N = ['தேவ கணம்', 'மனுஷ கணம்', 'ராட்சச கணம்'];
  const GANA = 'DMRMDMDDRRMMDRDRDRRMMDRRMMD'.split('').map(c => 'DMR'.indexOf(c));
  const YONI = ['குதிரை', 'யானை', 'ஆடு', 'பாம்பு', 'பாம்பு', 'நாய்', 'பூனை', 'ஆடு', 'பூனை', 'எலி', 'எலி', 'பசு', 'எருமை', 'புலி', 'எருமை', 'புலி', 'மான்', 'மான்', 'நாய்', 'குரங்கு', 'கீரி', 'குரங்கு', 'சிங்கம்', 'குதிரை', 'சிங்கம்', 'பசு', 'யானை'];
  const YONI_SEX = 'MMFMFFFMMMFMFFMMFMMMMFFFMFF'; // M = ஆண், F = பெண்
  const YONI_ENEMY = [['குதிரை', 'எருமை'], ['யானை', 'சிங்கம்'], ['ஆடு', 'குரங்கு'], ['பாம்பு', 'கீரி'], ['நாய்', 'மான்'], ['பூனை', 'எலி'], ['பசு', 'புலி']];
  const NADI_N = ['ஆதி நாடி', 'மத்திய நாடி', 'அந்திய நாடி'];
  const nadiOf = n => [0, 1, 2, 2, 1, 0][n % 6];
  const RAJJU_N = ['பாத ரஜ்ஜு', 'கடி (தொடை) ரஜ்ஜு', 'நாபி ரஜ்ஜு', 'கண்ட ரஜ்ஜு', 'சிரோ ரஜ்ஜு'];
  const rajjuOf = n => [0, 1, 2, 3, 4, 3, 2, 1, 0][n % 9];
  const DEITY = ['அஸ்வினி தேவர்கள்', 'யமன்', 'அக்னி', 'பிரம்மா', 'சந்திரன்', 'ருத்ரன் (சிவன்)', 'அதிதி', 'பிரகஸ்பதி', 'நாகர்கள்', 'பித்ருக்கள்', 'பகன்', 'அர்யமான்', 'சூரியன் (சவிதா)', 'விஸ்வகர்மா', 'வாயு', 'இந்திராக்னி', 'மித்ரன்', 'இந்திரன்', 'நிருதி', 'வருணன் (அப்பு)', 'விஸ்வதேவர்கள்', 'விஷ்ணு', 'அஷ்ட வசுக்கள்', 'வருணன்', 'அஜ ஏகபாதர்', 'அஹிர்புத்ன்யர்', 'பூஷன்'];
  const TREE = ['எட்டி', 'நெல்லி', 'அத்தி', 'நாவல்', 'கருங்காலி', 'செங்கருங்காலி', 'மூங்கில்', 'அரசு', 'புன்னை', 'ஆலமரம்', 'பலா', 'அலரி', 'அத்தி (வேல்)', 'வில்வம்', 'மருதம்', 'விளா', 'மகிழம்', 'பராய்', 'மா', 'வஞ்சி', 'பலா', 'எருக்கு', 'வன்னி', 'கடம்பு', 'தேமா', 'வேம்பு', 'இலுப்பை'];
  const NAMAK = [['சு', 'சே', 'சோ', 'லா'], ['லீ', 'லூ', 'லே', 'லோ'], ['அ', 'இ', 'உ', 'ஏ'], ['ஒ', 'வ', 'வி', 'வு'], ['வே', 'வோ', 'கா', 'கி'], ['கு', 'க', 'ங', 'ச'], ['கே', 'கோ', 'ஹ', 'ஹி'], ['ஹு', 'ஹே', 'ஹோ', 'ட'], ['டி', 'டு', 'டே', 'டோ'], ['ம', 'மி', 'மு', 'மே'], ['மோ', 'ட', 'டி', 'டு'], ['டே', 'டோ', 'ப', 'பி'], ['பு', 'ஷ', 'ந', 'த'], ['பே', 'போ', 'ர', 'ரி'], ['ரு', 'ரே', 'ரோ', 'தா'], ['தி', 'து', 'தே', 'தோ'], ['ந', 'நி', 'நு', 'நே'], ['நோ', 'ய', 'யி', 'யு'], ['யே', 'யோ', 'ப', 'பி'], ['பு', 'தா', 'ப', 'டா'], ['பே', 'போ', 'ஜ', 'ஜி'], ['ஜு', 'ஜே', 'ஜோ', 'கா'], ['க', 'கி', 'கு', 'கே'], ['கோ', 'ஸ', 'ஸி', 'ஸு'], ['ஸே', 'ஸோ', 'த', 'தி'], ['து', 'ஞ', 'ச', 'தா'], ['தே', 'தோ', 'ச', 'சி']];
  const TITHI = ['பிரதமை', 'துவிதியை', 'திருதியை', 'சதுர்த்தி', 'பஞ்சமி', 'சஷ்டி', 'சப்தமி', 'அஷ்டமி', 'நவமி', 'தசமி', 'ஏகாதசி', 'துவாதசி', 'திரயோதசி', 'சதுர்த்தசி'];
  const YOGA = ['விஷ்கம்பம்', 'பிரீதி', 'ஆயுஷ்மான்', 'சௌபாக்கியம்', 'சோபனம்', 'அதிகண்டம்', 'சுகர்மம்', 'திருதி', 'சூலம்', 'கண்டம்', 'விருத்தி', 'துருவம்', 'வியாகாதம்', 'ஹர்ஷணம்', 'வஜ்ரம்', 'சித்தி', 'வியதீபாதம்', 'வரியான்', 'பரிகம்', 'சிவம்', 'சித்தம்', 'சாத்தியம்', 'சுபம்', 'சுப்பிரம்', 'பிராம்மம்', 'ஐந்திரம்', 'வைதிருதி'];
  const KARANA_MOV = ['பவம்', 'பாலவம்', 'கௌலவம்', 'தைதுலம்', 'கரசை', 'வணிசை', 'பத்திரை (விஷ்டி)'];
  const TMONTH = ['சித்திரை', 'வைகாசி', 'ஆனி', 'ஆடி', 'ஆவணி', 'புரட்டாசி', 'ஐப்பசி', 'கார்த்திகை', 'மார்கழி', 'தை', 'மாசி', 'பங்குனி'];
  const TYEAR = ['பிரபவ', 'விபவ', 'சுக்ல', 'பிரமோதூத', 'பிரஜோற்பத்தி', 'ஆங்கீரச', 'ஸ்ரீமுக', 'பவ', 'யுவ', 'தாது', 'ஈஸ்வர', 'வெகுதான்ய', 'பிரமாதி', 'விக்கிரம', 'விஷு', 'சித்திரபானு', 'சுபானு', 'தாரண', 'பார்த்திப', 'விய', 'சர்வஜித்', 'சர்வதாரி', 'விரோதி', 'விக்ருதி', 'கர', 'நந்தன', 'விஜய', 'ஜய', 'மன்மத', 'துன்முகி', 'ஹேவிளம்பி', 'விளம்பி', 'விகாரி', 'சார்வரி', 'பிலவ', 'சுபகிருது', 'சோபகிருது', 'குரோதி', 'விசுவாவசு', 'பராபவ', 'பிலவங்க', 'கீலக', 'சௌமிய', 'சாதாரண', 'விரோதகிருது', 'பரிதாபி', 'பிரமாதீச', 'ஆனந்த', 'ராட்சச', 'நள', 'பிங்கள', 'காளயுக்தி', 'சித்தார்த்தி', 'ரௌத்திரி', 'துன்மதி', 'துந்துபி', 'ருத்ரோத்காரி', 'ரக்தாட்சி', 'குரோதன', 'அட்சய'];
  const WEEKDAY = ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'];

  // dignity: exaltation, debilitation, own signs (0 = Mesha)
  const DIGNITY = {
    Su: { ex: 0, de: 6, own: [4] }, Mo: { ex: 1, de: 7, own: [3] }, Ma: { ex: 9, de: 3, own: [0, 7] },
    Me: { ex: 5, de: 11, own: [2, 5] }, Ju: { ex: 3, de: 9, own: [8, 11] }, Ve: { ex: 11, de: 5, own: [1, 6] },
    Sa: { ex: 6, de: 0, own: [9, 10] }, Ra: { ex: 1, de: 7, own: [] }, Ke: { ex: 7, de: 1, own: [] }
  };
  const FRIENDS = {
    Su: { f: ['Mo', 'Ma', 'Ju'], e: ['Ve', 'Sa'] }, Mo: { f: ['Su', 'Me'], e: [] },
    Ma: { f: ['Su', 'Mo', 'Ju'], e: ['Me'] }, Me: { f: ['Su', 'Ve'], e: ['Mo'] },
    Ju: { f: ['Su', 'Mo', 'Ma'], e: ['Me', 'Ve'] }, Ve: { f: ['Me', 'Sa'], e: ['Su', 'Mo'] },
    Sa: { f: ['Me', 'Ve'], e: ['Su', 'Mo', 'Ma'] }
  };

  /* ---------- Astronomy ---------- */
  function lahiri(jdUT) {
    const T = (jdUT - 2451545) / 36525, T0 = (2435553.5 - 2451545) / 36525;
    const pA = t => 5028.796195 * t + 1.1054348 * t * t; // general precession, arcsec
    return 23.245524743 + (pA(T) - pA(T0)) / 3600;
  }
  const jdOf = date => date.getTime() / 86400000 + 2440587.5;

  function tropical(body, date) {
    return A.Ecliptic(A.GeoVector(body, date, true)).elon;
  }
  function meanNode(date) {
    const T = (jdOf(date) - 2451545) / 36525;
    return norm(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T);
  }
  function ascendant(date, lat, lon) {
    const t = A.MakeTime(date);
    const ramc = norm(A.SiderealTime(t) * 15 + lon) * D2R;
    const eps = A.e_tilt(t).tobl * D2R, phi = lat * D2R;
    return norm(Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps))) * R2D);
  }
  const BODY = { Su: 'Sun', Mo: 'Moon', Ma: 'Mars', Me: 'Mercury', Ju: 'Jupiter', Ve: 'Venus', Sa: 'Saturn' };

  function siderealPlanets(date) {
    const ay = lahiri(jdOf(date)), out = {};
    const before = new Date(date.getTime() - 43200000), after = new Date(date.getTime() + 43200000);
    for (const k in BODY) {
      const lon = norm(tropical(BODY[k], date) - ay);
      let sp = tropical(BODY[k], after) - tropical(BODY[k], before);
      if (sp > 180) sp -= 360; if (sp < -180) sp += 360;
      out[k] = { lon, speed: sp, retro: sp < 0 && k !== 'Su' && k !== 'Mo' };
    }
    const ra = norm(meanNode(date) - ay);
    out.Ra = { lon: ra, speed: -0.053, retro: true };
    out.Ke = { lon: norm(ra + 180), speed: -0.053, retro: true };
    return { planets: out, ayanamsa: ay };
  }
  /* sidereal signs of the slow planets (for transit timing) */
  function slowSigns(date) {
    const ay = lahiri(jdOf(date));
    return { Ju: Math.floor(norm(tropical('Jupiter', date) - ay) / 30), Sa: Math.floor(norm(tropical('Saturn', date) - ay) / 30) };
  }
  function moonSunSid(date) {
    const ay = lahiri(jdOf(date));
    return { moon: norm(tropical('Moon', date) - ay), sun: norm(tropical('Sun', date) - ay) };
  }
  const sunSid = date => norm(tropical('Sun', date) - lahiri(jdOf(date)));

  /* ---------- Helpers ---------- */
  function dms(x) {
    let d = Math.floor(x), m = Math.floor((x - d) * 60), s = Math.round(((x - d) * 60 - m) * 60);
    if (s === 60) { s = 0; m++; } if (m === 60) { m = 0; d++; }
    return `${d}° ${String(m).padStart(2, '0')}′ ${String(s).padStart(2, '0')}″`;
  }
  function nakOf(lon) {
    const n = Math.floor(lon / (360 / 27)), within = lon - n * 360 / 27;
    return { n, pada: Math.floor(within / (360 / 108)) + 1, frac: within / (360 / 27) };
  }
  const navamsaSign = lon => Math.floor(lon / (30 / 9)) % 12;
  function dignity(k, sign) {
    const d = DIGNITY[k]; if (!d) return '';
    if (d.ex === sign) return 'உச்சம்';
    if (d.de === sign) return 'நீசம்';
    if (d.own.includes(sign)) return 'ஆட்சி';
    const lord = RASI_LORD[sign], f = FRIENDS[k];
    if (!f || lord === k) return '';
    if (f.f.includes(lord)) return 'நட்பு';
    if (f.e.includes(lord)) return 'பகை';
    return 'சமம்';
  }

  /* local date parts from a UT Date and an offset in hours */
  function localParts(date, tz) {
    const d = new Date(date.getTime() + tz * 3600000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: d.getUTCDay() };
  }
  const fromLocal = (y, m, d, h, mi, tz) => new Date(Date.UTC(y, m - 1, d, h, mi) - tz * 3600000);
  function fmtTime(date, tz) {
    const p = localParts(date, tz); let h = p.h % 12 || 12;
    return `${h}:${String(p.mi).padStart(2, '0')} ${p.h < 12 ? 'AM' : 'PM'}`;
  }
  function fmtDate(date, tz) {
    const p = localParts(date, tz);
    return `${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}-${p.y}`;
  }

  function sunEvent(dir, startUT, lat, lon) {
    try {
      const r = A.SearchRiseSet('Sun', new A.Observer(lat, lon, 0), dir, startUT, 1.5);
      return r ? r.date : null;
    } catch (e) { return null; }
  }

  /* moment the sun last entered its current sidereal sign */
  function lastSankranti(date) {
    const sign = Math.floor(sunSid(date) / 30);
    let hi = date.getTime(), lo = hi - 33 * 86400000;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (Math.floor(sunSid(new Date(mid)) / 30) === sign) hi = mid; else lo = mid;
    }
    return new Date(hi);
  }

  /* ---------- Vimshottari dasa ---------- */
  function dasas(moonLon, birth) {
    const nk = nakOf(moonLon), lordIdx = nk.n % 9, yr = 365.2425 * 86400000;
    const first = DASA_ORDER[lordIdx], balance = (1 - nk.frac) * DASA_YEARS[first];
    const list = [];
    let start = birth.getTime() - (DASA_YEARS[first] - balance) * yr; // notional start
    for (let i = 0; i < 9; i++) {
      const lord = DASA_ORDER[(lordIdx + i) % 9], len = DASA_YEARS[lord];
      const s = start, e = start + len * yr;
      const bhukti = [];
      let bs = s;
      for (let j = 0; j < 9; j++) {
        const bl = DASA_ORDER[(lordIdx + i + j) % 9], blen = len * DASA_YEARS[bl] / 120 * yr;
        bhukti.push({ lord: bl, start: new Date(bs), end: new Date(bs + blen) });
        bs += blen;
      }
      list.push({ lord, years: len, start: new Date(Math.max(s, birth.getTime())), end: new Date(e), bhukti });
      start = e;
    }
    return { list, balance, first };
  }

  /* ---------- Main horoscope ---------- */
  function horoscope({ name, y, m, d, h, mi, tz, lat, lon, place }) {
    const birth = fromLocal(y, m, d, h, mi, tz);
    const { planets, ayanamsa } = siderealPlanets(birth);
    const asc = norm(ascendant(birth, lat, lon) - ayanamsa);
    planets.La = { lon: asc, speed: 0, retro: false };
    const lagnaSign = Math.floor(asc / 30);
    for (const k in planets) {
      const p = planets[k];
      p.sign = Math.floor(p.lon / 30);
      p.deg = p.lon - p.sign * 30;
      p.nak = nakOf(p.lon);
      p.nav = navamsaSign(p.lon);
      p.house = ((p.sign - lagnaSign + 12) % 12) + 1;
      p.dignity = dignity(k, p.sign);
    }
    const moon = planets.Mo, sun = planets.Su;

    // Panchangam
    const elong = norm(moon.lon - sun.lon);
    const tithiN = Math.floor(elong / 12);
    const paksha = tithiN < 15 ? 'வளர்பிறை (சுக்ல பட்சம்)' : 'தேய்பிறை (கிருஷ்ண பட்சம்)';
    const tithiName = tithiN === 14 ? 'பௌர்ணமி' : tithiN === 29 ? 'அமாவாசை' : TITHI[tithiN % 15];
    const yogaN = Math.floor(norm(moon.lon + sun.lon) / (360 / 27));
    const kn = Math.floor(elong / 6);
    const karana = kn === 0 ? 'கிம்ஸ்துக்னம்' : kn === 57 ? 'சகுனி' : kn === 58 ? 'சதுஷ்பாதம்' : kn === 59 ? 'நாகவம்' : KARANA_MOV[(kn - 1) % 7];

    // Sunrise, Tamil day, nazhigai
    const lp = localParts(birth, tz);
    let sunrise = sunEvent(+1, fromLocal(lp.y, lp.m, lp.d, 0, 0, tz), lat, lon);
    let tamilDay = new Date(Date.UTC(lp.y, lp.m - 1, lp.d));
    if (sunrise && birth < sunrise) {
      tamilDay = new Date(tamilDay.getTime() - 86400000);
      const pd = tamilDay;
      sunrise = sunEvent(+1, fromLocal(pd.getUTCFullYear(), pd.getUTCMonth() + 1, pd.getUTCDate(), 0, 0, tz), lat, lon);
    }
    const sunset = sunrise ? sunEvent(-1, sunrise, lat, lon) : null;
    const nazh = sunrise ? (birth - sunrise) / 60000 / 24 : null; // 1 நாழிகை = 24 நிமிடம்
    const vaaram = WEEKDAY[tamilDay.getUTCDay()];

    // Tamil month, day, year
    const tMonth = sun.sign;
    const sank = lastSankranti(birth);
    const sp = localParts(sank, tz);
    const sankSet = sunEvent(-1, fromLocal(sp.y, sp.m, sp.d, 0, 0, tz), lat, lon);
    let day1 = Date.UTC(sp.y, sp.m - 1, sp.d);
    if (sankSet && sank > sankSet) day1 += 86400000;
    const tDayNum = Math.round((tamilDay.getTime() - day1) / 86400000) + 1;
    let ty = y; if (m <= 4 && tMonth >= 8) ty--;
    const tYear = TYEAR[(((ty - 1987) % 60) + 60) % 60];

    // Nakshatra profile
    const nk = moon.nak.n;
    const profile = {
      rasi: moon.sign, rasiLord: RASI_LORD[moon.sign], nak: nk, pada: moon.nak.pada,
      nakLord: DASA_ORDER[nk % 9], gana: GANA[nk], yoni: YONI[nk], yoniSex: YONI_SEX[nk] === 'M' ? 'ஆண்' : 'பெண்',
      nadi: nadiOf(nk), rajju: rajjuOf(nk), deity: DEITY[nk], tree: TREE[nk], letters: NAMAK[nk], letter: NAMAK[nk][moon.nak.pada - 1],
      lagna: lagnaSign, lagnaLord: RASI_LORD[lagnaSign]
    };

    // Doshams
    const marsFromLagna = planets.Ma.house;
    const marsFromMoon = ((planets.Ma.sign - moon.sign + 12) % 12) + 1;
    const bad = [2, 4, 7, 8, 12];
    const marsExempt = DIGNITY.Ma.own.includes(planets.Ma.sign) || DIGNITY.Ma.ex === planets.Ma.sign;
    const chevvai = { lagna: bad.includes(marsFromLagna), moon: bad.includes(marsFromMoon), houseL: marsFromLagna, houseM: marsFromMoon, exempt: marsExempt };
    const rahuHouse = planets.Ra.house, ketuHouse = planets.Ke.house;
    const sarpa = [1, 2, 7, 8].includes(rahuHouse) || [1, 2, 7, 8].includes(ketuHouse);
    const ra = planets.Ra.lon;
    const sides = ['Su', 'Mo', 'Ma', 'Me', 'Ju', 'Ve', 'Sa'].map(k => norm(planets[k].lon - ra) < 180);
    const kalaSarpa = sides.every(s => s) || sides.every(s => !s);

    // Dasa
    const dasa = dasas(moon.lon, birth);

    return {
      name, birth, tz, lat, lon, place, ayanamsa, planets, profile,
      panchang: {
        tithi: tithiName, tithiN, paksha, yoga: YOGA[yogaN], karana, vaaram, nak: NAK[nk],
        sunrise, sunset, nazh, tMonth: TMONTH[tMonth], tDay: tDayNum, tYear
      },
      doshams: { chevvai, sarpa, rahuHouse, ketuHouse, kalaSarpa },
      dasa
    };
  }

  /* Current transits relative to the natal moon sign */
  function transits(moonSign, now) {
    const { planets } = siderealPlanets(now || new Date());
    const rel = k => ((Math.floor(planets[k].lon / 30) - moonSign + 12) % 12) + 1;
    const sat = rel('Sa');
    let saniNote = '';
    if (sat === 12) saniNote = 'ஏழரைச் சனி — முதல் இரண்டரை ஆண்டு (விரய சனி)';
    else if (sat === 1) saniNote = 'ஏழரைச் சனி — நடு இரண்டரை ஆண்டு (ஜென்ம சனி)';
    else if (sat === 2) saniNote = 'ஏழரைச் சனி — கடைசி இரண்டரை ஆண்டு (பாத சனி)';
    else if (sat === 8) saniNote = 'அஷ்டமச் சனி';
    else if (sat === 4) saniNote = 'அர்த்தாஷ்டமச் சனி';
    else if (sat === 7) saniNote = 'கண்டகச் சனி';
    const ju = rel('Ju');
    const guruGood = [2, 5, 7, 9, 11].includes(ju);
    return { planets, satHouse: sat, saniNote, juHouse: ju, guruGood, raHouse: rel('Ra') };
  }

  /* ---------- 10 பொருத்தம் (marriage matching) ---------- */
  function porutham(girl, boy) {
    // girl, boy: { nak, rasi }
    const cnt = ((boy.nak - girl.nak + 27) % 27) + 1; // girl → boy, inclusive
    const rc = ((boy.rasi - girl.rasi + 12) % 12) + 1;
    const res = [];
    const add = (name, ok, note) => res.push({ name, ok, note });

    add('தின பொருத்தம்', [2, 4, 6, 8, 0].includes(cnt % 9), `பெண் நட்சத்திரத்திலிருந்து ${cnt}வது`);
    const gg = GANA[girl.nak], bg = GANA[boy.nak];
    const gOk = gg === bg || (gg !== 2 && bg !== 2);
    add('கணப் பொருத்தம்', gOk, `${GANA_N[gg]} – ${GANA_N[bg]}`);
    add('மகேந்திரப் பொருத்தம்', [4, 7, 10, 13, 16, 19, 22, 25].includes(cnt), `${cnt}வது நட்சத்திரம்`);
    add('ஸ்திரீ தீர்க்கப் பொருத்தம்', cnt > 13, cnt > 13 ? '13-க்கு மேல் — உத்தமம்' : '13-க்குள்');
    const gy = YONI[girl.nak], by = YONI[boy.nak];
    const enemy = YONI_ENEMY.some(([a, b]) => (a === gy && b === by) || (a === by && b === gy));
    add('யோனிப் பொருத்தம்', !enemy, `${gy} – ${by}${enemy ? ' (பகை யோனி)' : ''}`);
    add('ராசிப் பொருத்தம்', ![2, 6, 8, 12].includes(rc), `பெண் ராசியிலிருந்து ${rc}வது ராசி`);
    const gl = RASI_LORD[girl.rasi], bl = RASI_LORD[boy.rasi];
    const enemyL = gl !== bl && ((FRIENDS[gl] && FRIENDS[gl].e.includes(bl)) || (FRIENDS[bl] && FRIENDS[bl].e.includes(gl)));
    add('ராசி அதிபதி பொருத்தம்', !enemyL, `${PL[gl].ta} – ${PL[bl].ta}${enemyL ? ' (பகை)' : ''}`);
    const VASYA = [[4, 7], [3, 6], [5], [7, 8], [6], [1, 11], [9], [3, 5], [11], [10, 0], [11], [9]];
    const vOk = VASYA[girl.rasi].includes(boy.rasi) || VASYA[boy.rasi].includes(girl.rasi);
    add('வசியப் பொருத்தம்', vOk, vOk ? 'வசியம் உண்டு' : 'வசியம் இல்லை');
    const rOk = rajjuOf(girl.nak) !== rajjuOf(boy.nak);
    add('ரஜ்ஜுப் பொருத்தம்', rOk, `${RAJJU_N[rajjuOf(girl.nak)]} – ${RAJJU_N[rajjuOf(boy.nak)]}`);
    const VEDHA = [[0, 17], [1, 16], [2, 15], [3, 14], [5, 21], [6, 20], [7, 19], [8, 18], [9, 26], [10, 25], [11, 24], [12, 23], [4, 22], [4, 13], [13, 22]];
    const vedha = VEDHA.some(([a, b]) => (a === girl.nak && b === boy.nak) || (a === boy.nak && b === girl.nak));
    add('வேதைப் பொருத்தம்', !vedha, vedha ? 'வேதை உண்டு' : 'வேதை இல்லை');
    const score = res.filter(r => r.ok).length;
    return { res, score, rajju: rOk, vedha: !vedha };
  }

  /* ---------- Name numerology (Chaldean) ---------- */
  const CHAL = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 8, G: 3, H: 5, I: 1, J: 1, K: 2, L: 3, M: 4, N: 5, O: 7, P: 8, Q: 1, R: 2, S: 3, T: 4, U: 6, V: 6, W: 6, X: 5, Y: 1, Z: 7 };
  const reduce = n => { while (n > 9) n = String(n).split('').reduce((a, b) => a + +b, 0); return n; };
  function numerology(name, y, m, d) {
    const letters = (name || '').toUpperCase().replace(/[^A-Z]/g, '');
    const total = letters.split('').reduce((a, c) => a + CHAL[c], 0);
    return {
      nameTotal: letters ? total : null, name: letters ? reduce(total) : null,
      birth: reduce(d), destiny: reduce(`${y}${m}${d}`.split('').reduce((a, b) => a + +b, 0))
    };
  }

  const api = {
    RASI, RASI_EN, PL, RASI_LORD, NAK, DASA_ORDER, DASA_YEARS, GANA_N, NADI_N, RAJJU_N, TMONTH, WEEKDAY,
    lahiri, slowSigns, moonSunSid, sunEvent, fromLocal, localParts, YOGA, TITHI, TYEAR, KARANA_MOV, DIGNITY, FRIENDS, horoscope, transits, porutham, numerology, dms, fmtTime, fmtDate, nakOf, siderealPlanets, ascendant
  };
  root.Jothidam = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
