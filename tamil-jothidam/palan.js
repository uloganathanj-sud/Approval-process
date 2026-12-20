/* YUKI ஜாதக கணிப்பான் — பலன் texts and rule-based predictions.
   Needs astro.js (window.Jothidam). */
(function (root) {
  const J = root.Jothidam;

  /* கிரகம் ராசியில் இருந்தால் பலன் — 9 planets × 12 signs (0 = மேஷம்) */
  const SIGN_PALAN = {
    Su: ['தன்னம்பிக்கை, தலைமைப் பதவி, அரசு வழி ஆதாயம். உச்சம் பெறுவதால் புகழும் அதிகாரமும் கிடைக்கும்; கோபத்தைக் கட்டுப்படுத்த வேண்டும்.',
      'நிதானமான உழைப்பு, நிலையான வருமானம், கலை – இசை ரசனை. குடும்பச் செல்வத்தைக் காப்பவர்; பிடிவாதம் வரலாம்.',
      'அறிவுக் கூர்மை, பேச்சு – எழுத்துத் திறன், கணக்கு – வியாபாரத்தில் ஆர்வம். பல துறை அறிவு கிடைக்கும்.',
      'உணர்ச்சிமிக்கவர், குடும்பம் – தாய் மீது பற்று. மக்கள் தொடர்பு, பயணம் சார்ந்த தொழில் நன்மை; மனச்சஞ்சலம் வரலாம்.',
      'ஆட்சி பெற்ற சூரியன் — கம்பீரம், தலைமை, அரசு – நிர்வாகப் பதவி யோகம். தந்தை வழி ஆதரவு உண்டு.',
      'நுணுக்கமான உழைப்பு, கணக்கு, மருத்துவம், சேவைத் துறையில் திறமை. உடல்நலத்தில் கவனம் தேவை.',
      'நீச சூரியன் — தன்னம்பிக்கையில் ஏற்ற இறக்கம், பிறரைச் சார்ந்திருக்கும் நிலை வரலாம். கூட்டு முயற்சியால் முன்னேற்றம்; தந்தையுடன் கருத்து வேறுபாடு வரலாம்.',
      'மன உறுதி, ஆராய்ச்சித் திறன், ரகசியம் காக்கும் குணம். மருத்துவம், காவல், பொறியியல் துறைகள் ஏற்றவை.',
      'நேர்மை, தர்மச் சிந்தனை, உயர்கல்வி, ஆசிரியர் – ஆலோசகர் பணி. தந்தை, பெரியோர் ஆசி கிடைக்கும்.',
      'கடின உழைப்பு, பொறுப்பு, மெதுவான ஆனால் உறுதியான முன்னேற்றம். தந்தையுடன் தூரம் அல்லது கருத்து வேறுபாடு வரலாம்.',
      'சமூக சேவை, புதுமைச் சிந்தனை, குழுவாகப் பணியாற்றும் திறன். மேலதிகாரிகளுடன் சில சிக்கல்கள் வரலாம்.',
      'ஆன்மிக நாட்டம், கருணை, கற்பனை வளம். வெளிநாடு, கடல் சார்ந்த தொடர்புகள் நன்மை தரும்.'],
    Mo: ['வேகமான மனம், துணிச்சல், உடனடி முடிவுகள். பொறுமை குறைவு; தாயிடம் சுதந்திரமான உறவு.',
      'உச்ச சந்திரன் — அமைதியான, நிலையான மனம், அழகு, கலை, சுக வாழ்க்கை. தாய் வழி ஆதரவும் செல்வமும் உண்டு.',
      'சுறுசுறுப்பான மனம், பேச்சுத் திறன், நகைச்சுவை, பல விஷயங்களில் ஆர்வம். மனம் அடிக்கடி மாறும்; எழுத்து, ஊடகம், வியாபாரம் நன்மை.',
      'ஆட்சி பெற்ற சந்திரன் — அன்பு, பாசம், கற்பனை, தாய் மீது மிகுந்த பற்று. மக்களின் அன்பைப் பெறுவார்; உணர்ச்சி வசப்படுதல் அதிகம்.',
      'பெருந்தன்மையான மனம், கௌரவம், தலைமை விருப்பம். பாராட்டை விரும்புவார்; தாராள குணம்.',
      'பகுப்பாய்வு மனம், ஒழுங்கு, சுத்தம். சிறிய விஷயங்களுக்கும் கவலைப்படும் தன்மை; சேவை, கணக்கு, மருத்துவத் துறை ஏற்றது.',
      'சமநிலையான மனம், அழகுணர்ச்சி, நட்பு. பிறரை மகிழ்விக்க விரும்புவார்; கூட்டுத் தொழில் நன்மை.',
      'நீச சந்திரன் — ஆழமான உணர்ச்சிகள், மனதில் ரகசியம், சந்தேகம் வரலாம். மன உறுதி அதிகம்; தியானம், வழிபாடு மன அமைதி தரும்.',
      'நம்பிக்கையான மனம், நேர்மை, தர்ம – ஆன்மிக நாட்டம். பயணம், கல்வி மீது விருப்பம்.',
      'நடைமுறை மனம், பொறுப்புணர்வு, கடின உழைப்பு. உணர்ச்சிகளை வெளிக்காட்டுவது குறைவு; இளமையிலேயே பொறுப்புகள் அதிகம்.',
      'சுதந்திரமான, புதுமையான சிந்தனை, மனிதநேயம். நண்பர் வட்டம் பெரியது; தனிமையையும் விரும்புவார்.',
      'இரக்கமும் கற்பனையும் நிறைந்த மனம், ஆன்மிகம், கலை, இசை. பிறர் துயரைத் தன் துயராக உணர்வார்.'],
    Ma: ['ஆட்சி பெற்ற செவ்வாய் — துணிச்சல், வேகம், போட்டியில் வெற்றி. நிலம், வாகனம் யோகம்; சகோதரர் ஆதரவு. அவசரம் தவிர்க்கவும்.',
      'உறுதியான உழைப்பு, சொத்து சேர்க்கும் ஆர்வம். பிடிவாதம், குடும்பத்தில் வாக்குவாதம் வரலாம்.',
      'கூர்மையான பேச்சு, விவாதத் திறன், தொழில்நுட்ப அறிவு. சகோதரர்களுடன் கருத்து வேறுபாடு வரலாம்.',
      'நீச செவ்வாய் — உணர்ச்சி வசப்பட்ட கோபம், வீடு – சொத்து விஷயங்களில் தாமதம். பொறுமையுடன் செயல்பட்டால் நன்மை.',
      'தலைமைத் துணிச்சல், அரசு அல்லது நிர்வாகத் துறையில் முன்னேற்றம், தன்மானம் அதிகம்.',
      'திட்டமிட்ட உழைப்பு; தொழில்நுட்பம், மருத்துவம், இயந்திரத் துறையில் திறமை. விமர்சனப் பேச்சைக் குறைக்கவும்.',
      'கூட்டுத் தொழிலில் ஆர்வம், ஆனால் உறவுகளில் வாக்குவாதம் வரலாம். வாழ்க்கைத் துணையுடன் விட்டுக்கொடுத்தல் அவசியம்.',
      'ஆட்சி பெற்ற செவ்வாய் — மன உறுதி; ஆராய்ச்சி, மருத்துவம், காவல், பொறியியல் துறையில் வெற்றி. நிலம் – சொத்து சேரும்.',
      'தர்மத்துக்காகப் போராடும் குணம்; விளையாட்டு, பயணம், உயர்கல்வியில் ஆர்வம்.',
      'உச்ச செவ்வாய் — ஒழுக்கமான துணிச்சல், கடின உழைப்பில் பெரிய வெற்றி; நிலம், வீடு, உயர் பதவி யோகம்.',
      'புதுமை, தொழில்நுட்பம், சமூகப் போராட்டங்களில் ஈடுபாடு. நண்பர்களுடன் சில சிக்கல்கள் வரலாம்.',
      'மென்மையான வெளித்தோற்றம், உள்ளே உறுதி. ஆன்மிகம், மருத்துவம், கடல் சார்ந்த பணிகள்; அதிகச் செலவைக் கவனிக்கவும்.'],
    Me: ['வேகமான சிந்தனை, சட்டென்று பேசும் தன்மை, புதிய யோசனைகள். அவசர முடிவுகளைத் தவிர்க்கவும்.',
      'நடைமுறை அறிவு; கணக்கு, நிதி, வியாபாரத் திறன். இனிமையான பேச்சு.',
      'ஆட்சி பெற்ற புதன் — கூர்மையான அறிவு; பேச்சு, எழுத்து, ஊடகம், வியாபாரத்தில் சிறப்பு. பல மொழித் திறன்.',
      'நினைவாற்றல், கற்பனை, உணர்ச்சியுடன் கூடிய பேச்சு. மனம் சார்ந்த முடிவுகள் எடுப்பார்.',
      'அதிகாரப் பேச்சு, திட்டமிடல், நிர்வாக அறிவு. அரசு அல்லது நிர்வாகத் துறை நன்மை.',
      'உச்ச புதன் — மிகச் சிறந்த பகுப்பாய்வு அறிவு; கணக்கு, கணினி, மருத்துவம், ஆடிட், எழுத்துத் துறைகளில் உயர்வு.',
      'சமநிலையான பேச்சு, ராஜதந்திரம், வியாபார ஒப்பந்தங்கள், கலை – வடிவமைப்புத் திறன்.',
      'ஆழ்ந்த ஆராய்ச்சி அறிவு, ரகசியங்களை அறியும் திறன், கூர்மையான பேச்சு.',
      'தத்துவம், சட்டம், ஆசிரியப் பணி, உயர்கல்வியில் ஆர்வம். சில நேரம் விவரங்களில் கவனக் குறைவு.',
      'நடைமுறை, திட்டமிட்ட அறிவு; நிர்வாகம், கணக்கு. பொறுமையான கற்றல்.',
      'அறிவியல், தொழில்நுட்பம், புதுமைச் சிந்தனை, குழு விவாதத் திறன்.',
      'நீச புதன் — கற்பனை வளம் அதிகம், ஆனால் கணக்கு, முடிவெடுத்தலில் குழப்பம் வரலாம். கலை, கவிதை, ஆன்மிகத்தில் சிறப்பு.'],
    Ju: ['தலைமை, தர்ம உணர்வு, தைரியமான முடிவுகள். ஆசிரியர், ஆலோசகர் பணி நன்மை.',
      'செல்வம், குடும்ப மகிழ்ச்சி, நிதித் துறையில் முன்னேற்றம். இனிமையான பேச்சு.',
      'கல்வி, எழுத்து, ஆலோசனை, வியாபார அறிவு. பல துறைகளில் அறிவு; முடிவெடுப்பதில் தயக்கம் வரலாம்.',
      'உச்ச குரு — சிறந்த யோகம். ஞானம், செல்வம், நற்குழந்தைகள், சமூக மதிப்பு, குடும்ப மகிழ்ச்சி.',
      'கௌரவம், அரசு – நிர்வாகப் பதவி, தலைமை. குழந்தைகளால் பெருமை.',
      'நுணுக்கமான அறிவு; சேவை, கணக்கு, மருத்துவம். சிறிய தடைகளைத் தாண்டி முன்னேற்றம்.',
      'நியாய உணர்வு; சட்டம், ஆலோசனை, கூட்டுத் தொழில் நன்மை. நல்ல வாழ்க்கைத் துணை அமையும்.',
      'ஆழ்ந்த ஆன்மிக, ஆராய்ச்சி அறிவு. மறைமுக வழிகளில் செல்வம், காப்பீடு / பரம்பரைச் சொத்து யோகம்.',
      'ஆட்சி பெற்ற குரு — தர்மம், ஞானம், உயர்கல்வி, ஆசிரியர் – ஆன்மிக வழிகாட்டி யோகம். அதிர்ஷ்டம் துணை நிற்கும்.',
      'நீச குரு — உழைப்பின் மூலமே முன்னேற்றம்; குழந்தைகள், செல்வ விஷயங்களில் தாமதம். பெரியோர் ஆசி, குரு வழிபாடு நன்மை.',
      'மனிதநேயம், சமூக சேவை, அறிவியல் – தொழில்நுட்ப ஞானம், நல்ல நண்பர்கள்.',
      'ஆட்சி பெற்ற குரு — ஆன்மிகம், கருணை, ஞானம், தான – தர்மம். வெளிநாடு / புனித யாத்திரை யோகம்.'],
    Ve: ['உணர்ச்சிமிக்க காதல், வேகமான ஈர்ப்பு. திருமண வாழ்வில் பொறுமையும் புரிதலும் தேவை; கலைத் துறையில் ஆர்வம்.',
      'ஆட்சி பெற்ற சுக்கிரன் — அழகு, கலை, இசை, சுகபோகம், வாகனம், செல்வம். அன்பான, நிலையான திருமண வாழ்க்கை.',
      'நகைச்சுவை, பேச்சால் ஈர்க்கும் தன்மை, கலை – ஊடகத் திறன். பல நட்புகள்; உறவுகளில் நிலைத்தன்மை தேவை.',
      'அன்பான, பாசமான உறவுகள், வீடு – குடும்ப சுகம், தாய் வழி ஆதரவு. உணர்ச்சிமிக்க காதல்.',
      'கவர்ச்சியான தோற்றம், கலை – அழகு மீது ஆர்வம், ஆடம்பர விருப்பம். வாழ்க்கைத் துணை கௌரவமானவர்; அகம்பாவ மோதல்களைத் தவிர்க்கவும்.',
      'நீச சுக்கிரன் — காதல், திருமண விஷயங்களில் எதிர்பார்ப்பு அதிகம், திருப்தி குறைவு; திருமணத்தில் தாமதம் வரலாம். விட்டுக்கொடுத்தல் உறவை மேம்படுத்தும்.',
      'ஆட்சி பெற்ற சுக்கிரன் — கலை, அழகு, நட்பு, இனிய திருமண வாழ்க்கை. கூட்டுத் தொழில், வடிவமைப்பு, ஃபேஷன் துறை நன்மை.',
      'ஆழமான, தீவிரமான உணர்ச்சிகள், காதலில் உரிமை உணர்வு. மறைமுக வழிகளில் செல்வம்; பொறாமையைத் தவிர்க்கவும்.',
      'நேர்மையான அன்பு, பயண விருப்பம்; தூர இடத்திலிருந்து அல்லது வேறு பின்னணியிலிருந்து வாழ்க்கைத் துணை அமையலாம்.',
      'பொறுப்பான, நிலையான உறவுகள்; வயதில் அல்லது அனுபவத்தில் முதிர்ந்த துணை. கலைத் தொழிலில் உழைப்பால் உயர்வு.',
      'நட்பிலிருந்து காதல், சுதந்திரமான உறவு, புதுமையான கலை ரசனை. நண்பர்கள் மூலம் ஆதாயம்.',
      'உச்ச சுக்கிரன் — தெய்வீகமான அன்பு, கலை, இசை, சுகபோகம். அன்பும் புரிதலும் நிறைந்த திருமண வாழ்க்கை.'],
    Sa: ['நீச சனி — பொறுமையின்மை, உழைப்புக்கேற்ற பலன் தாமதம், அதிகாரிகளுடன் சிக்கல். ஒழுக்கமும் பொறுமையும் வளர்த்தால் பிற்காலத்தில் உயர்வு.',
      'நிலையான உழைப்பு, நிலம் – சொத்து சேர்க்கை, நிதி ஒழுக்கம். மெதுவான ஆனால் உறுதியான முன்னேற்றம்.',
      'திட்டமிட்ட சிந்தனை; எழுத்து, கணக்கு, தொழில்நுட்பம். கல்வியில் சிறிய தடைகளைத் தாண்டி வெற்றி.',
      'குடும்ப, வீட்டுப் பொறுப்புகள் அதிகம், மனச் சுமை. தாயின் உடல்நலத்தில் கவனம்.',
      'அதிகாரிகள், தந்தையுடன் கருத்து வேறுபாடு வரலாம். கடின உழைப்பால் நிர்வாகப் பதவி.',
      'நுணுக்கமான, ஒழுங்கான உழைப்பு; சேவை, கணக்கு, மருத்துவத் துறையில் நிலைத்த வேலை.',
      'உச்ச சனி — நீதி உணர்வு, பொறுப்பான தலைமை, நீண்ட கால வெற்றி, சமூக மதிப்பு. சட்டம், நிர்வாகம் சிறப்பு.',
      'ஆழ்ந்த ஆராய்ச்சி, பொறுமை, ரகசியப் பணிகள். உடல்நலம், திடீர் மாற்றங்களில் கவனம்.',
      'தர்ம வழியில் உழைப்பு; ஆசிரியர், ஆலோசகர், சட்டப் பணி. உயர்கல்வியில் தாமதமான வெற்றி.',
      'ஆட்சி பெற்ற சனி — ஒழுக்கம், பொறுப்பு, கடின உழைப்பால் உயர் பதவி, நிலையான செல்வம்.',
      'ஆட்சி பெற்ற சனி — சமூக சேவை, தொழில்நுட்பம், பெரிய நிறுவனங்களில் நிலையான வளர்ச்சி.',
      'ஆன்மிக ஒழுக்கம், தனிமை விருப்பம்; வெளிநாடு, மருத்துவமனை, சேவை நிறுவனங்கள் தொடர்பான பணிகள். செலவுகளைக் கட்டுப்படுத்தவும்.'],
    Ra: ['திடீர் துணிச்சல், புதிய முயற்சிகள், போட்டிகளில் வெற்றி. அவசரமும் கோபமும் தவிர்க்கவும்.',
      'ராகு வலுவான இடம் — செல்வம், சொத்து, ஆடம்பரம் சேரும்; பேராசையைக் கட்டுப்படுத்தவும்.',
      'தொழில்நுட்பம், ஊடகம், தகவல் தொடர்பில் திடீர் வளர்ச்சி; தந்திரமான அறிவு.',
      'உணர்ச்சிக் குழப்பம், வீடு / இடமாற்றம் அதிகம். தாயின் உடல்நலத்தில் கவனம்.',
      'புகழ், அதிகாரத்துக்கான ஆசை; அரசியல், பொதுவாழ்வில் திடீர் உயர்வு. அகம்பாவம் தவிர்க்கவும்.',
      'பகுப்பாய்வு; மருத்துவம், கணினித் துறையில் திறமை. போட்டியாளர்களை வெல்லும் சக்தி.',
      'கூட்டுத் தொழில், வெளிநாட்டுத் தொடர்புகள்; உறவுகளில் எதிர்பாராத திருப்பங்கள்.',
      'மறைமுக பயம், திடீர் மாற்றங்கள்; ஆராய்ச்சி, மருத்துவம், ஜோதிடம் போன்ற துறைகளில் ஆர்வம்.',
      'பாரம்பரியத்துக்கு மாறான சிந்தனை, வெளிநாட்டுக் கல்வி / பயணம், தத்துவத் தேடல்.',
      'கடின உழைப்பால் பதவி, பெரிய நிறுவனங்களில் வளர்ச்சி, அரசியல் தொடர்பு.',
      'புதுமை, தொழில்நுட்பம், சமூக வலைத்தளம், பெரிய நட்பு வட்டம் மூலம் ஆதாயம்.',
      'ஆன்மிகத் தேடல், வெளிநாட்டு வாசம், கற்பனை வளம்; செலவுகளில் கவனம்.'],
    Ke: ['உள்ளுணர்வு, தைரியம், ஆன்மிக வீரம்; திடீர் முடிவுகள்.',
      'செல்வம், குடும்ப விஷயங்களில் பற்றின்மை; சேமிப்பிலும் பேச்சிலும் கவனம்.',
      'ஆழ்ந்த சிந்தனை, ஆனால் பேச்சில் தயக்கம்; ஆன்மிக நூல்களில் ஆர்வம்.',
      'தாய், வீடு விஷயங்களில் பற்றின்மை; உள்ளுணர்வு அதிகம்.',
      'புகழ் மீது ஆசை குறைவு, ஆன்மிகத் தலைமை; குழந்தைகள் விஷயத்தில் கவனம்.',
      'மருத்துவம், மூலிகை, ஆராய்ச்சித் திறன்; உடல்நலத்தில் சிறு குறைகள்.',
      'உறவுகளில் பற்றின்மை; வாழ்க்கைத் துணையுடன் புரிதல் தேவை.',
      'கேது வலுவான இடம் — ஆன்மிக ஞானம், மறைவு சாஸ்திரங்கள், ஜோதிடம், தியானத்தில் சிறப்பு.',
      'தர்மம், ஞானம், மோட்ச நாட்டம்; தந்தை / குருவுடன் தூரம்.',
      'தொழிலில் திடீர் மாற்றங்கள்; பதவி மீது பற்றின்மை, ஆனால் சேவை மனப்பான்மை.',
      'நண்பர்கள், லாபம் விஷயங்களில் பற்றின்மை; மனிதநேய சேவை.',
      'மோட்ச காரகன் — ஆழ்ந்த ஆன்மிகம், தியானம், பக்தி; உலக விஷயங்களில் பற்றின்மை.']
  };

  const HOUSE = ['', 'உடல், தோற்றம், குணம், ஆரோக்கியம்', 'பணம், குடும்பம், பேச்சு, ஆரம்பக் கல்வி', 'தைரியம், இளைய சகோதரர், சிறு பயணங்கள், முயற்சி',
    'தாய், வீடு, வாகனம், சுகம், கல்வி', 'குழந்தைகள், புத்தி, பூர்வ புண்ணியம், காதல்', 'நோய், கடன், எதிரிகள், போட்டி, அன்றாட வேலை',
    'திருமணம், வாழ்க்கைத் துணை, கூட்டுத் தொழில்', 'ஆயுள், திடீர் மாற்றங்கள், மறைவு விஷயங்கள், பரம்பரைச் சொத்து', 'அதிர்ஷ்டம், தந்தை, தர்மம், உயர்கல்வி, தூரப் பயணம்',
    'தொழில், பதவி, கௌரவம்', 'லாபம், வருமானம், மூத்த சகோதரர், நண்பர்கள், ஆசைகள் நிறைவேறுதல்', 'செலவு, வெளிநாடு, தூக்கம், மோட்சம்'];
  const KARAKA = { Su: 'ஆத்மா, தந்தை, அதிகாரம்', Mo: 'மனம், தாய்', Ma: 'தைரியம், நிலம், சகோதரர்', Me: 'புத்தி, பேச்சு, வியாபாரம்', Ju: 'ஞானம், குழந்தைகள், செல்வம்', Ve: 'காதல், திருமணம், சுகம்', Sa: 'உழைப்பு, ஆயுள், பொறுப்பு', Ra: 'ஆசை, வெளிநாடு, திடீர் மாற்றம்', Ke: 'ஞானம், பற்றின்மை' };

  function isBenefic(k, h) {
    if (k === 'Ju' || k === 'Ve' || k === 'Me') return true;
    if (k === 'Mo') return h.panchang.tithiN < 15 || h.panchang.tithiN >= 25;
    return false;
  }
  function housePalan(k, h) {
    const p = h.planets[k], n = p.house, ben = isBenefic(k, h), dig = p.dignity;
    let t;
    if (ben) {
      if ([1, 4, 7, 10, 5, 9, 2, 11].includes(n)) t = `இந்த விஷயங்களில் நன்மையும் வளர்ச்சியும் உண்டு.`;
      else if (n === 3) t = `முயற்சிகள் படிப்படியாக வெற்றி தரும்; சகோதரர்களால் ஆதரவு.`;
      else t = `இந்த விஷயங்களில் சில சவால்கள் வரலாம்; சுப கிரகம் என்பதால் பாதிப்பு குறைவு.`;
    } else {
      if ([3, 6, 11].includes(n)) t = `பாவ கிரகம் இந்த இடத்தில் வலுப் பெறும் — எதிரிகளை வெல்லுதல், முயற்சியில் வெற்றி, வருமான உயர்வு.`;
      else if (n === 10 && ['Su', 'Ma', 'Sa', 'Ra'].includes(k)) t = `தொழிலில் உறுதி, உழைப்பால் உயர் பதவி, அதிகாரம்.`;
      else if (n === 1) t = `உடல்நலத்திலும் கோபத்திலும் கவனம்; தன்னம்பிக்கை அதிகம்.`;
      else t = `இந்த விஷயங்களில் தடைகள் அல்லது தாமதம் வரலாம்; கவனமும் பொறுமையும் தேவை.`;
    }
    if (dig === 'உச்சம்' || dig === 'ஆட்சி') t += ` ${dig} பெற்றிருப்பதால் நற்பலன் கூடும்.`;
    if (dig === 'நீசம்') t += ' நீசம் பெற்றிருப்பதால் பலன் குறையும்; பரிகார வழிபாடு நன்மை.';
    if (p.retro && k !== 'Ra' && k !== 'Ke') t += ' வக்கிரத்தில் இருப்பதால் பலன்கள் தாமதமாக, மறுபரிசீலனைக்குப் பின் கிடைக்கும்.';
    return { house: n, theme: HOUSE[n], text: t };
  }

  const kendra = n => [1, 4, 7, 10].includes(n);
  const rel = (a, b) => ((b - a + 12) % 12) + 1; // b is n-th from a
  const lordOf = s => J.RASI_LORD[s];

  /* யோகங்கள் */
  function yogas(h) {
    const P = h.planets, out = [], lg = P.La.sign;
    if (kendra(rel(P.Mo.sign, P.Ju.sign))) out.push(['கஜகேசரி யோகம்', 'குரு சந்திரனுக்குக் கேந்திரத்தில் — புகழ், செல்வம், அறிவு, சமூக மதிப்பு.']);
    if (P.Su.sign === P.Me.sign) out.push(['புத ஆதித்ய யோகம்', 'சூரியன் – புதன் சேர்க்கை — கூர்மையான அறிவு, கல்வியில் சிறப்பு, நிர்வாகத் திறன்.']);
    if (P.Mo.sign === P.Ma.sign) out.push(['சந்திர மங்கள யோகம்', 'சந்திரன் – செவ்வாய் சேர்க்கை — சொந்த முயற்சியில் பணம் சேர்க்கும் திறன்.']);
    const MAHA = { Ma: ['ருசக யோகம்', 'தைரியம், நிலம், தலைமை, வீரம்.'], Me: ['பத்ர யோகம்', 'அறிவு, பேச்சுத் திறன், கல்வி, வியாபார வெற்றி.'], Ju: ['ஹம்ச யோகம்', 'ஞானம், நற்குணம், சமூக மதிப்பு, செல்வம்.'], Ve: ['மாளவ்ய யோகம்', 'அழகு, கலை, சுகபோகம், வாகனம், இனிய திருமண வாழ்க்கை.'], Sa: ['சச யோகம்', 'ஒழுக்கம், உழைப்பால் உயர் பதவி, பலர் மீது அதிகாரம்.'] };
    for (const k in MAHA) {
      const p = P[k];
      if (kendra(p.house) && (p.dignity === 'உச்சம்' || p.dignity === 'ஆட்சி')) out.push([MAHA[k][0] + ' (பஞ்ச மகா புருஷ யோகம்)', MAHA[k][1]]);
    }
    // லக்னாதிபதி கேந்திர / திரிகோணத்தில்
    const l1 = lordOf(lg);
    if ([1, 4, 5, 7, 9, 10].includes(P[l1].house)) out.push(['லக்னாதிபதி பலம்', `லக்னாதிபதி ${J.PL[l1].ta} ${P[l1].house}ம் வீட்டில் — வாழ்க்கையில் நிலையான முன்னேற்றம், நல்ல உடல்நலம்.`]);
    // ராஜ யோகம்: கேந்திர அதிபதி + திரிகோண அதிபதி சேர்க்கை
    const kl = [1, 4, 7, 10].map(n => lordOf((lg + n - 1) % 12)), tl = [5, 9].map(n => lordOf((lg + n - 1) % 12));
    const raja = [];
    for (const a of new Set(kl)) for (const b of new Set(tl)) if (a !== b && P[a].sign === P[b].sign) raja.push(`${J.PL[a].ta} + ${J.PL[b].ta}`);
    if (raja.length) out.push(['ராஜ யோகம்', `கேந்திர – திரிகோண அதிபதிகள் சேர்க்கை (${raja.join(', ')}) — பதவி, புகழ், செல்வ உயர்வு.`]);
    // தன யோகம்: 2, 11 அதிபதி சேர்க்கை
    const l2 = lordOf((lg + 1) % 12), l11 = lordOf((lg + 10) % 12);
    if (l2 !== l11 && P[l2].sign === P[l11].sign) out.push(['தன யோகம்', `2ம் அதிபதி – 11ம் அதிபதி சேர்க்கை — பணவரவு, சேமிப்பு நன்றாக இருக்கும்.`]);
    // விபரீத ராஜ யோகம்
    const dus = [6, 8, 12].map(n => lordOf((lg + n - 1) % 12));
    if (dus.some(k => [6, 8, 12].includes(P[k].house) && k !== l1)) out.push(['விபரீத ராஜ யோகம்', 'மறைவு ஸ்தான அதிபதி மறைவு ஸ்தானத்தில் — கஷ்டங்களுக்குப் பின் எதிர்பாராத உயர்வு.']);
    // சகட யோகம் (குரு சந்திரனுக்கு 6/8/12)
    if ([6, 8, 12].includes(rel(P.Mo.sign, P.Ju.sign))) out.push(['சகட யோகம்', 'குரு சந்திரனுக்கு 6, 8, 12ல் — வாழ்க்கையில் ஏற்ற இறக்கங்கள்; தொடர் முயற்சி தேவை.']);
    return out;
  }

  /* தசா பலன்: dasa lord + its house */
  function dasaPalan(k, h) {
    const p = h.planets[k];
    return `${J.PL[k].ta} ${J.RASI[p.sign]} ராசியில், ${p.house}ம் வீட்டில் (${HOUSE[p.house]}) இருப்பதால், இந்தக் காலத்தில் இந்த விஷயங்கள் முக்கியமாகும். ${housePalan(k, h).text}`;
  }

  /* ---------- திருமணம் ---------- */
  const ASPECT = { Ma: [4, 7, 8], Ju: [5, 7, 9], Sa: [3, 7, 10], Ra: [5, 7, 9], Ke: [5, 7, 9] };
  const aspects = (k, from, to) => (ASPECT[k] || [7]).includes(rel(from, to));
  const DIRECTION = ['கிழக்கு', 'தெற்கு', 'மேற்கு', 'வடக்கு'];

  function marriage(h) {
    const P = h.planets, lg = P.La.sign, s7 = (lg + 6) % 12, L7 = lordOf(s7), female = h.sex === 'F';
    const occ7 = Object.keys(P).filter(k => k !== 'La' && P[k].sign === s7);
    const asp7 = Object.keys(P).filter(k => k !== 'La' && P[k].sign !== s7 && aspects(k, P[k].sign, s7));
    const strong = new Set([L7, ...occ7, 'Ve']);
    if (female) strong.add('Ju');
    const medium = new Set([...asp7, lordOf((lg + 1) % 12), lordOf((lg + 10) % 12), lordOf(lg), lordOf(P.Ve.sign)]);
    for (const n of ['Ra', 'Ke']) if (strong.has(lordOf(P[n].sign)) || P[n].house === 1) medium.add(n);
    const w = k => strong.has(k) ? 3 : medium.has(k) ? 2 : 0;

    // தாமத காரணிகள்
    const delay = [];
    if (P.Sa.sign === s7 || aspects('Sa', P.Sa.sign, s7)) delay.push('சனி 7ம் வீட்டில் இருக்கிறார் / பார்க்கிறார்');
    if (P.Sa.sign === P.Ve.sign) delay.push('சனி – சுக்கிரன் சேர்க்கை');
    if (P.Ve.dignity === 'நீசம்') delay.push('சுக்கிரன் நீசம்');
    if ([6, 8, 12].includes(P[L7].house)) delay.push(`7ம் அதிபதி ${J.PL[L7].ta} ${P[L7].house}ம் வீட்டில் மறைவு`);
    if (P.Ra.sign === s7 || P.Ke.sign === s7) delay.push('ராகு / கேது 7ம் வீட்டில்');
    if (P.Ma.sign === s7) delay.push('செவ்வாய் 7ம் வீட்டில்');
    const late = delay.length >= 2;
    const ageFit = a => late ? (a < 22 ? -3 : a < 26 ? 0 : a <= 33 ? 2 : a <= 37 ? 1 : -1) : (a < 20 ? -3 : a < 22 ? 0 : a <= 30 ? 2 : a <= 34 ? 1 : a <= 38 ? 0 : -1);

    // மாதம்தோறும் மதிப்பீடு (18 – 45 வயது)
    const months = [], b = h.birth;
    for (let i = 18 * 12; i <= 45 * 12; i++) {
      const t = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + i, 15));
      const d = h.dasa.list.find(x => t >= x.start && t < x.end);
      if (!d) continue;
      const bh = d.bhukti.find(x => t >= x.start && t < x.end);
      const tr = J.slowSigns(t);
      let s = w(d.lord) * 1.5 + (bh ? w(bh.lord) * 2 : 0) + ageFit(i / 12);
      const juOn7 = tr.Ju === s7 || aspects('Ju', tr.Ju, s7), juOnL7 = tr.Ju === P[L7].sign || aspects('Ju', tr.Ju, P[L7].sign);
      const guruBalam = [2, 5, 7, 9, 11].includes(rel(P.Mo.sign, tr.Ju));
      const saOn7 = tr.Sa === s7 || aspects('Sa', tr.Sa, s7) || tr.Sa === P[L7].sign || aspects('Sa', tr.Sa, P[L7].sign);
      if (juOn7) s += 2; if (juOnL7) s += 1; if (guruBalam) s += 1.5; if (saOn7 && juOn7) s += 1;
      months.push({ t, s, age: i / 12, d: d.lord, bh: bh && bh.lord, juOn7, guruBalam, saOn7 });
    }
    const max = Math.max(...months.map(m => m.s));
    const thr = max - 3;
    const wins = [];
    let cur = null;
    for (const m of months) {
      if (m.s >= thr) { if (cur && m.t - cur.end < 40 * 86400000) { cur.end = m.t; cur.peak = Math.max(cur.peak, m.s); cur.ms.push(m); } else { cur = { start: m.t, end: m.t, peak: m.s, ms: [m] }; wins.push(cur); } }
      else cur = null;
    }
    const describe = wn => {
      const m = wn.ms.reduce((a, b) => (b.s > a.s ? b : a));
      const why = [];
      if (strong.has(m.d) || medium.has(m.d)) why.push(`${J.PL[m.d].ta} தசை`);
      if (m.bh && (strong.has(m.bh) || medium.has(m.bh))) why.push(`${J.PL[m.bh].ta} புக்தி`);
      if (m.juOn7) why.push('குரு 7ம் வீட்டைப் பார்க்கும் / கடக்கும் காலம்');
      if (m.guruBalam) why.push('குரு பலம்');
      return { start: wn.start, end: wn.end, peak: wn.peak, age: Math.floor(wn.ms[0].age), why, d: m.d, bh: m.bh };
    };
    const top = [...wins].sort((a, b) => b.peak - a.peak || a.start - b.start).slice(0, 4).sort((a, b) => a.start - b.start).map(describe);
    // இனி வரும் காலத்தில் சிறந்த காலங்கள் (இப்போதிலிருந்து)
    const now = new Date(), fut = months.filter(m => m.t > now);
    let upcoming = [];
    if (fut.length) {
      const fmax = Math.max(...fut.map(m => m.s)), fw = [];
      let c = null;
      for (const m of fut) {
        if (m.s >= fmax - 2) { if (c && m.t - c.end < 40 * 86400000) { c.end = m.t; c.peak = Math.max(c.peak, m.s); c.ms.push(m); } else { c = { start: m.t, end: m.t, peak: m.s, ms: [m] }; fw.push(c); } }
        else c = null;
      }
      upcoming = fw.sort((a, b) => b.peak - a.peak || a.start - b.start).slice(0, 3).sort((a, b) => a.start - b.start).map(describe);
    }

    // காதல் / நிச்சயத் திருமணம்
    const L5 = lordOf((lg + 4) % 12);
    const love = P[L5].sign === P[L7].sign || P[L5].sign === s7 || P[L7].house === 5 || P.Ve.sign === P.Ra.sign || (P.Ve.house === 5);

    return {
      s7, L7, occ7, asp7, delay, late, love, top, upcoming,
      spouseTrait: s7, direction: DIRECTION[s7 % 4],
      venus: P.Ve, l7house: P[L7].house, strong: [...strong], female
    };
  }

  /* ---------- குடும்பம் ---------- */
  const ROLE_DEFAULT = ['குடும்பத் தலைவர்', 'குடும்பத் தலைவி', 'முதல் குழந்தை', 'இரண்டாம் குழந்தை'];
  function relation(a, b) {
    // a, b: horoscopes; mutual moon-sign position
    const r = rel(a.profile.rasi, b.profile.rasi), r2 = rel(b.profile.rasi, a.profile.rasi);
    const la = lordOf(a.profile.rasi), lb = lordOf(b.profile.rasi);
    const fr = la === lb || (J.FRIENDS[la] && J.FRIENDS[la].f.includes(lb)) || (J.FRIENDS[lb] && J.FRIENDS[lb].f.includes(la));
    const en = la !== lb && ((J.FRIENDS[la] && J.FRIENDS[la].e.includes(lb)) || (J.FRIENDS[lb] && J.FRIENDS[lb].e.includes(la)));
    let score, text;
    if ([6, 8].includes(r)) { score = 1; text = 'சஷ்டாஷ்டகம் (6–8) — கருத்து வேறுபாடுகள் வரலாம்; பொறுமையும் விட்டுக்கொடுத்தலும் தேவை.'; }
    else if ([2, 12].includes(r)) { score = 2; text = 'த்விர்த்வாதசம் (2–12) — பண / செலவு விஷயங்களில் புரிதல் தேவை.'; }
    else if ([5, 9].includes(r)) { score = 4; text = 'திரிகோணம் (5–9) — இயல்பான அன்பும் ஒத்துழைப்பும்.'; }
    else if (r === 7) { score = 4; text = 'சமசப்தமம் (1–7) — ஒருவருக்கொருவர் நிறைவு செய்யும் உறவு.'; }
    else if (r === 1) { score = 3; text = 'ஒரே ராசி — ஒத்த சிந்தனை; ஒரே நேரத்தில் கோசார பாதிப்பு வரலாம்.'; }
    else if ([3, 11].includes(r)) { score = 3; text = 'லாப – முயற்சி ஸ்தானம் (3–11) — ஒருவருக்கொருவர் உதவியாக இருப்பர்.'; }
    else { score = 3; text = 'கேந்திரம் (4–10) — பொறுப்புகளைப் பகிர்ந்துகொள்ளும் உறவு.'; }
    if (fr) { score += 0.5; text += ` ராசி அதிபதிகள் (${J.PL[la].ta} – ${J.PL[lb].ta}) நட்பு.`; }
    if (en) { score -= 0.5; text += ` ராசி அதிபதிகள் (${J.PL[la].ta} – ${J.PL[lb].ta}) பகை.`; }
    return { r, r2, score: Math.max(0, Math.min(5, score)), text };
  }


  /* ---------- எதிர்காலப் பலன் (வருடம் தோறும்) ---------- */
  const JU_GOC = ['', 'இடமாற்றம், மன அழுத்தம், செலவு; ஆரோக்கியத்தில் கவனம்.', 'பணவரவு, குடும்ப மகிழ்ச்சி, சுப காரியங்கள் கைகூடும்.', 'முயற்சிகளில் தடை, பதவி / இட மாற்றம்; பொறுமை தேவை.',
    'வீடு, உறவினர் விஷயங்களில் சிக்கல், மனக் கவலை.', 'குழந்தைகளால் மகிழ்ச்சி, புத்தி தெளிவு, பதவி உயர்வு, சுப காரியம்.', 'எதிரிகள், கடன், உடல்நல விஷயங்களில் கவனம்.',
    'திருமணம், கூட்டுத் தொழில் நன்மை, பயணம், மகிழ்ச்சி.', 'தடைகள், வீண் அலைச்சல்; உடல்நலத்தில் கவனம்.', 'அதிர்ஷ்டம், தந்தை / பெரியோர் ஆதரவு, ஆன்மிகப் பயணம், செல்வ வளம்.',
    'தொழிலில் மாற்றம், பணிச் சுமை; கௌரவத்தைக் காக்கவும்.', 'லாபம், வருமான உயர்வு, ஆசைகள் நிறைவேறும்.', 'சுப செலவுகள், தூரப் பயணம்; சேமிப்பில் கவனம்.'];
  const SA_GOC = ['', 'ஜென்மச் சனி — உடல், மன அழுத்தம், பொறுப்புகள் அதிகம்.', 'பாதச் சனி — குடும்பத்தில் வாக்குவாதம், பணச் செலவு.', 'முயற்சியில் வெற்றி, தைரியம், வருமான உயர்வு.',
    'அர்த்தாஷ்டமச் சனி — வீடு, தாய், வாகன விஷயங்களில் கவனம்.', 'குழந்தைகள், முதலீடுகளில் கவனம்; மனக் குழப்பம்.', 'எதிரிகளை வெல்லுதல், கடன் தீருதல், உடல்நலம் மேம்படும்.',
    'கண்டகச் சனி — வாழ்க்கைத் துணை, கூட்டாளிகளுடன் புரிதல் தேவை.', 'அஷ்டமச் சனி — தடைகள்; உடல்நலம், பண விஷயங்களில் மிகுந்த கவனம்.', 'தந்தை, அதிர்ஷ்ட விஷயங்களில் தாமதம்; தர்ம காரியங்கள் நன்மை.',
    'தொழிலில் உழைப்பு அதிகம், பொறுப்பு உயர்வு.', 'லாபம், நிலையான வருமானம், ஆசைகள் நிறைவேறும்.', 'விரயச் சனி — செலவு, தூக்கமின்மை, வெளியூர் அலைச்சல்.'];
  const houseGood = (k, h) => {
    const n = h.planets[k].house;
    return isBenefic(k, h) ? [1, 2, 4, 5, 7, 9, 10, 11].includes(n) : [3, 6, 10, 11].includes(n);
  };
  function futureYears(h, count) {
    const moon = h.planets.Mo.sign, y0 = new Date().getFullYear(), out = [];
    for (let y = y0; y < y0 + count; y++) {
      const ju = {}, sa = {};
      for (let m = 0; m < 12; m++) {
        const t = new Date(Date.UTC(y, m, 15)), s = J.slowSigns(t);
        const a = rel(moon, s.Ju), b = rel(moon, s.Sa);
        ju[a] = (ju[a] || 0) + 1; sa[b] = (sa[b] || 0) + 1;
      }
      const main = o => +Object.keys(o).sort((a, b) => o[b] - o[a])[0];
      const jh = main(ju), sh = main(sa);
      const ys = new Date(Date.UTC(y, 0, 1)), ye = new Date(Date.UTC(y + 1, 0, 1));
      const periods = [];
      for (const d of h.dasa.list) for (const b of d.bhukti) if (b.end > ys && b.start < ye && b.end > h.birth) periods.push({ d: d.lord, b: b.lord, start: b.start, end: b.end });
      let score = 0;
      score += [2, 5, 7, 9, 11].includes(jh) ? 2 : [1, 3, 4, 6, 8, 10, 12].includes(jh) ? -0.5 : 0;
      score += [3, 6, 11].includes(sh) ? 2 : [1, 2, 4, 7, 8, 12].includes(sh) ? -1.5 : 0;
      const mid = periods.find(p => new Date(Date.UTC(y, 6, 1)) >= p.start && new Date(Date.UTC(y, 6, 1)) < p.end) || periods[0];
      if (mid) { score += houseGood(mid.d, h) ? 1 : -0.5; score += houseGood(mid.b, h) ? 1 : -0.5; }
      const stars = Math.max(1, Math.min(5, Math.round(3 + score / 1.6)));
      out.push({ year: y, age: y - h.birth.getUTCFullYear(), jh, sh, ju: JU_GOC[jh], sa: SA_GOC[sh], jhMulti: Object.keys(ju).length > 1, shMulti: Object.keys(sa).length > 1, periods, mid, stars });
    }
    return out;
  }
  function lifeStages(h) {
    const by = h.birth.getUTCFullYear();
    return h.dasa.list.map(d => ({ lord: d.lord, from: d.start.getUTCFullYear() - by, to: d.end.getUTCFullYear() - by, start: d.start, end: d.end, good: houseGood(d.lord, h), house: h.planets[d.lord].house }));
  }

  /* ---------- சிறந்த பொருத்த நட்சத்திரங்கள் ---------- */
  function bestMatches(nak, pada, sex) {
    const me = { nak, rasi: Math.floor((nak * 4 + pada - 1) / 9) }, seen = {}, good = [], avoid = [];
    for (let n = 0; n < 27; n++) for (let p = 1; p <= 4; p++) {
      const o = { nak: n, rasi: Math.floor((n * 4 + p - 1) / 9) }, key = n + '-' + o.rasi;
      if (seen[key]) { seen[key].padas.push(p); continue; }
      const r = sex === 'M' ? J.porutham(o, me) : J.porutham(me, o);
      const ok = k => r.res.find(x => x.name.startsWith(k)).ok;
      const w = r.score + (ok('ராசிப்') ? 0.4 : 0) + (ok('கணப்') ? 0.3 : 0) + (ok('யோனிப்') ? 0.2 : 0) + (ok('தின') ? 0.2 : 0);
      const e = { nak: n, rasi: o.rasi, padas: [p], score: r.score, w, r, sameStar: n === nak };
      seen[key] = e;
      (r.rajju && r.vedha && !e.sameStar ? good : avoid).push(e);
    }
    good.sort((a, b) => b.w - a.w || a.nak - b.nak);
    return { good, avoid };
  }


  /* ---------- அந்தரம் (sub-periods of a bhukti) ---------- */
  function antaram(bhukti) {
    const len = bhukti.end - bhukti.start, i0 = J.DASA_ORDER.indexOf(bhukti.lord), out = [];
    let t = bhukti.start.getTime();
    for (let j = 0; j < 9; j++) {
      const l = J.DASA_ORDER[(i0 + j) % 9], d = len * J.DASA_YEARS[l] / 120;
      out.push({ lord: l, start: new Date(t), end: new Date(t + d) }); t += d;
    }
    return out;
  }

  /* ---------- இன்றைய பஞ்சாங்கம், நல்ல நேரம், ராகு காலம் ---------- */
  const RAHU = [8, 2, 7, 5, 6, 4, 3], YAMA = [5, 4, 3, 2, 1, 7, 6], KULI = [7, 6, 5, 4, 3, 2, 1];
  const HORA_SEQ = ['Su', 'Ve', 'Me', 'Mo', 'Sa', 'Ju', 'Ma'], DAY_LORD = ['Su', 'Mo', 'Ma', 'Me', 'Ju', 'Ve', 'Sa'];
  const GOOD_HORA = ['Ju', 'Ve', 'Me', 'Mo'];
  function nextChange(fn, start, hours) {
    const v0 = fn(start); let lo = start.getTime(), hi = null;
    for (let h = 1; h <= (hours || 40); h++) { const t = lo + 3600000; if (fn(new Date(t)) !== v0) { hi = t; break; } lo = t; }
    if (hi == null) return null;
    while (hi - lo > 30000) { const m = (lo + hi) / 2; if (fn(new Date(m)) === v0) lo = m; else hi = m; }
    return new Date(hi);
  }
  function dailyPanchang(y, m, d, lat, lon, tz) {
    const mid = J.fromLocal(y, m, d, 0, 0, tz);
    const rise = J.sunEvent(+1, mid, lat, lon) || J.fromLocal(y, m, d, 6, 0, tz);
    const set = J.sunEvent(-1, rise, lat, lon) || J.fromLocal(y, m, d, 18, 0, tz);
    const nextRise = J.sunEvent(+1, new Date(rise.getTime() + 3600000), lat, lon) || new Date(rise.getTime() + 86400000);
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const day = set - rise, part = day / 8, seg = n => ({ start: new Date(rise.getTime() + (n - 1) * part), end: new Date(rise.getTime() + n * part) });
    const rahu = seg(RAHU[wd]), yama = seg(YAMA[wd]), kuli = seg(KULI[wd]);
    const noon = new Date(rise.getTime() + day / 2), abhijit = wd === 3 ? null : { start: new Date(noon - day / 30), end: new Date(noon.getTime() + day / 30) };
    // day horas
    const hl = day / 12, i0 = HORA_SEQ.indexOf(DAY_LORD[wd]), horas = [];
    for (let i = 0; i < 12; i++) horas.push({ lord: HORA_SEQ[(i0 + i) % 7], start: new Date(rise.getTime() + i * hl), end: new Date(rise.getTime() + (i + 1) * hl) });
    const bad = [rahu, yama, kuli];
    const nalla = [];
    for (const h of horas) if (GOOD_HORA.includes(h.lord)) {
      let pieces = [[h.start.getTime(), h.end.getTime()]];
      for (const b of bad) pieces = pieces.flatMap(([a, c]) => { const s = b.start.getTime(), e = b.end.getTime(); if (e <= a || s >= c) return [[a, c]]; const r = []; if (s > a) r.push([a, s]); if (e < c) r.push([e, c]); return r; });
      for (const [a, c] of pieces) if (c - a >= 20 * 60000) {
        const last = nalla[nalla.length - 1];
        if (last && Math.abs(last.end - a) < 60000) last.end = new Date(c); else nalla.push({ start: new Date(a), end: new Date(c), lord: h.lord });
      }
    }
    // panchang elements at sunrise with end times
    const ms = t => J.moonSunSid(t);
    const tithiF = t => { const x = ms(t); return Math.floor((((x.moon - x.sun) % 360) + 360) % 360 / 12); };
    const nakF = t => Math.floor(ms(t).moon / (360 / 27));
    const yogaF = t => { const x = ms(t); return Math.floor(((x.moon + x.sun) % 360) / (360 / 27)); };
    const signF = t => Math.floor(ms(t).moon / 30);
    const tn = tithiF(rise), nk = nakF(rise), yg = yogaF(rise), ms0 = signF(rise);
    const tithiName = tn === 14 ? 'பௌர்ணமி' : tn === 29 ? 'அமாவாசை' : J.TITHI[tn % 15];
    const h = J.horoscope({ y, m, d, h: J.localParts(rise, tz).h, mi: J.localParts(rise, tz).mi, tz, lat, lon });
    return {
      rise, set, nextRise, wd, rahu, yama, kuli, abhijit, horas, nalla,
      tithi: tithiName, paksha: tn < 15 ? 'வளர்பிறை' : 'தேய்பிறை', tithiEnd: nextChange(tithiF, rise),
      nak: nk, nakEnd: nextChange(nakF, rise), yoga: J.YOGA[yg], yogaEnd: nextChange(yogaF, rise),
      moonSign: ms0, moonSignEnd: nextChange(signF, rise, 60), chandrashtama: (ms0 + 12 - 7) % 12,
      tamil: h.panchang
    };
  }

  /* ---------- இன்றைய ராசிபலன் ---------- */
  const MOON_GOC = ['', 'மன மகிழ்ச்சி, நல்ல உணவு, சுறுசுறுப்பான நாள். புதிய முயற்சிகளைத் தொடங்கலாம்.', 'பண விஷயங்களில் கவனம்; பேச்சில் நிதானம் தேவை. குடும்பத்தில் அனுசரித்துச் செல்லவும்.',
    'முயற்சிகள் வெற்றி பெறும், சகோதரர் உதவி கிடைக்கும், தைரியம் கூடும்.', 'மனச் சஞ்சலம், வீட்டில் சிறு பிரச்சனைகள் வரலாம்; பயணத்தில் கவனம்.', 'குழந்தைகள் விஷயத்தில் கவனம்; திட்டங்களில் சிறு தாமதம். பொறுமையாகச் செயல்படவும்.',
    'எதிர்ப்புகள் விலகும், உடல்நலம் மேம்படும், கடன் பிரச்சனைகள் குறையும்.', 'நட்பு, வாழ்க்கைத் துணையுடன் மகிழ்ச்சி, சுப செய்தி வந்து சேரும்.', 'சந்திராஷ்டமம் — முக்கிய முடிவுகள், புதிய முயற்சிகள், நீண்ட பயணங்களைத் தவிர்க்கவும்; பொறுமை தேவை.',
    'பெரியோர் ஆசி, ஆன்மிக ஈடுபாடு; சிறு தடைகள் வந்து விலகும்.', 'தொழிலில் முன்னேற்றம், பாராட்டு, காரிய வெற்றி கிடைக்கும் நாள்.', 'லாபம், பணவரவு, ஆசைகள் நிறைவேறும் நாள்.', 'செலவு அதிகம், தூக்கக் குறைவு; வீண் அலைச்சலைத் தவிர்க்கவும்.'];
  const COLORS = { Su: 'ஆரஞ்சு', Mo: 'வெள்ளை', Ma: 'சிவப்பு', Me: 'பச்சை', Ju: 'மஞ்சள்', Ve: 'இளஞ்சிவப்பு', Sa: 'நீலம்' };
  const NUMS = { Su: 1, Mo: 2, Ju: 3, Ra: 4, Me: 5, Ve: 6, Ke: 7, Sa: 8, Ma: 9 };
  function rasiDaily(y, m, d, tz) {
    const t = J.fromLocal(y, m, d, 6, 0, tz), ms0 = Math.floor(J.moonSunSid(t).moon / 30);
    const chg = nextChange(x => Math.floor(J.moonSunSid(x).moon / 30), t, 18);
    const tr = J.slowSigns(t), wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(), dl = DAY_LORD[wd];
    return J.RASI.map((_, r) => {
      const hse = rel(r, ms0);
      let st = [1, 3, 6, 7, 10, 11].includes(hse) ? 4 : [2, 5, 9].includes(hse) ? 3 : hse === 8 ? 1 : 2;
      if ([2, 5, 7, 9, 11].includes(rel(r, tr.Ju))) st += 0.5;
      if ([1, 2, 4, 7, 8, 12].includes(rel(r, tr.Sa))) st -= 0.5;
      if ([3, 6, 11].includes(rel(r, tr.Sa))) st += 0.5;
      const lord = J.RASI_LORD[r];
      return { rasi: r, house: hse, text: MOON_GOC[hse], stars: Math.max(1, Math.min(5, Math.round(st))), chandrashtama: hse === 8,
        next: chg ? { at: chg, house: rel(r, (ms0 + 1) % 12) } : null, color: COLORS[lord] + ', ' + COLORS[dl], num: NUMS[lord] + ', ' + NUMS[dl] };
    });
  }

  /* ---------- முழு ஜாதகப் பொருத்தம் ---------- */
  const PAPA = { Ma: 1, Sa: 1, Ra: 1, Ke: 1, Su: 0.5 };
  function papaPoints(h) {
    const P = h.planets; let total = 0;
    for (const ref of [P.La.sign, P.Mo.sign, P.Ve.sign]) for (const k in PAPA) if ([1, 2, 4, 7, 8, 12].includes(rel(ref, P[k].sign))) total += PAPA[k];
    return total;
  }
  function fullMatch(boy, girl) {
    const star = J.porutham({ nak: girl.profile.nak, rasi: girl.profile.rasi }, { nak: boy.profile.nak, rasi: boy.profile.rasi });
    const chv = h => { const c = h.doshams.chevvai; return (c.lagna || c.moon) && !c.exempt; };
    const cb = chv(boy), cg = chv(girl);
    const chevvai = { boy: cb, girl: cg, ok: cb === cg, text: cb === cg ? (cb ? 'இருவருக்கும் செவ்வாய் தோஷம் — சமம் (பொருந்தும்)' : 'இருவருக்கும் செவ்வாய் தோஷம் இல்லை') : `${cb ? 'ஆணுக்கு' : 'பெண்ணுக்கு'} மட்டும் செவ்வாய் தோஷம் — சமமில்லை` };
    const sb = boy.doshams.sarpa, sg = girl.doshams.sarpa;
    const sarpa = { ok: sb === sg || !sg, text: sb === sg ? (sb ? 'இருவருக்கும் ராகு – கேது தோஷம் — சமம்' : 'இருவருக்கும் ராகு – கேது தோஷம் இல்லை') : `${sb ? 'ஆணுக்கு' : 'பெண்ணுக்கு'} மட்டும் ராகு – கேது தோஷம்` };
    const pb = papaPoints(boy), pg = papaPoints(girl);
    const papa = { boy: pb, girl: pg, ok: pb >= pg, text: `பாப புள்ளிகள்: ஆண் ${pb}, பெண் ${pg} — ${pb >= pg ? 'ஆணுக்குச் சமம் அல்லது அதிகம் (பொருந்தும்)' : 'பெண்ணுக்கு அதிகம் (சாம்யம் இல்லை)'}` };
    // தசா சந்தி: இருவரின் மகா தசை மாற்றம் 6 மாதத்துக்குள் (அடுத்த 15 ஆண்டுகளில்)
    const now = Date.now(), lim = now + 15 * 365.25 * 86400000;
    const ch = h => h.dasa.list.map(d => d.end.getTime()).filter(t => t > now && t < lim);
    let sandhi = null;
    for (const a of ch(boy)) for (const b of ch(girl)) if (Math.abs(a - b) < 182 * 86400000) sandhi = new Date(Math.min(a, b));
    const dasa = { ok: !sandhi, at: sandhi, text: sandhi ? `தசா சந்தி உண்டு — இருவரின் தசையும் ஒரே காலத்தில் (${sandhi.getUTCFullYear()}) மாறுகிறது; அந்த ஆண்டில் கவனம் தேவை.` : 'தசா சந்தி இல்லை — இருவரின் தசை மாற்றங்களும் வெவ்வேறு காலங்களில்.' };
    const cur = h => { const t = new Date(), d = h.dasa.list.find(x => t >= x.start && t < x.end), b = d && d.bhukti.find(x => t >= x.start && t < x.end); return { d, b }; };
    let pts = star.score;
    pts += chevvai.ok ? 1 : -1.5; pts += sarpa.ok ? 0.5 : -0.5; pts += papa.ok ? 1 : -1; pts += dasa.ok ? 0.5 : -0.5;
    const pct = Math.max(0, Math.min(100, Math.round(pts / 13 * 100)));
    const fatal = !star.rajju || !star.vedha;
    return { star, chevvai, sarpa, papa, dasa, cur: { boy: cur(boy), girl: cur(girl) }, pct, fatal,
      verdict: fatal ? 'ரஜ்ஜு / வேதை தோஷம் — பொதுவாகத் தவிர்க்கப்படும்' : pct >= 70 ? 'உத்தமம் — நல்ல பொருத்தம்' : pct >= 55 ? 'மத்திமம் — ஏற்கலாம்' : 'பொருத்தம் குறைவு' };
  }

  root.Palan = { SIGN_PALAN, HOUSE, KARAKA, housePalan, yogas, dasaPalan, marriage, relation, isBenefic, ROLE_DEFAULT, futureYears, lifeStages, bestMatches, antaram, dailyPanchang, rasiDaily, fullMatch, papaPoints };
})(typeof window !== 'undefined' ? window : globalThis);
