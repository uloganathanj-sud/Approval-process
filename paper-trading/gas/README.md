# மொபைலில் திறக்க (Google Apps Script)

ஆப் உங்கள் Google அக்கவுண்ட்டில் ஓடும். கம்ப்யூட்டர் ஆஃபில் இருந்தாலும் ஸ்டாப் லாஸ், இலக்கு, அலர்ட், ஆட்டோ நிமிடத்துக்கு ஒருமுறை ஓடும். கட்டணம் இல்லை. கம்ப்யூட்டரில் ஒருமுறை மட்டும் அமைக்க வேண்டும்.

## அமைப்பது

1. https://script.google.com திறந்து **New project** அழுத்தவும். இது உங்கள் சொந்த விஷயம் என்பதால் சொந்த Gmail அக்கவுண்ட் நல்லது.
2. **Code.gs:** இருப்பதை நீக்கிவிட்டு [`dist/Code.gs`](dist/Code.gs) முழுவதையும் paste செய்யவும்.
3. **+ → HTML** அழுத்தி `Index` என்று பெயர் வைக்கவும் (`.html` சேர்க்க வேண்டாம்). இருப்பதை நீக்கிவிட்டு [`dist/Index.html`](dist/Index.html) முழுவதையும் paste செய்யவும்.
4. **Project Settings → Show "appsscript.json"** டிக் செய்து, அந்தக் கோப்பில் [`dist/appsscript.json`](dist/appsscript.json) உள்ளதை paste செய்து **Save** செய்யவும்.
5. மேலே function பட்டியலில் **setup** தேர்ந்து **Run** அழுத்தி அனுமதி கொடுக்கவும். "Google hasn't verified this app" வந்தால் **Advanced → Go to project**; இது உங்கள் சொந்த script. கீழே log-ல் RELIANCE விலை வந்தால் டேட்டா கிடைக்கிறது.
6. **Deploy → New deployment → Web app**. Execute as: **Me**. Who has access: **Only myself**. **Deploy** அழுத்தி `/exec` என்று முடியும் லிங்க்கை copy செய்யவும்.
7. அந்த லிங்க்கை மொபைலில் அதே Google அக்கவுண்ட்டில் திறக்கவும். Chrome மெனுவில் **Add to Home screen** அழுத்தினால் ஆப் போல ஐகான் வரும்.

## தெரிந்துகொள்ள

- விற்பனை, அலர்ட், "வாங்கவா?" கேள்வி, ஆட்டோ ஆர்டர் இவை உங்கள் ஈமெயிலுக்கு வரும்.
- விலையை நிமிடத்துக்கு ஒருமுறைதான் பார்க்கும் (கம்ப்யூட்டர் வடிவம்: 20 நொடி).
- மொபைலில் பல Google அக்கவுண்ட் இருந்து லிங்க் திறக்கவில்லை என்றால், சரியான அக்கவுண்ட்டுக்கு மாறித் திறக்கவும்.
- இதன் பேப்பர் அக்கவுண்ட் கம்ப்யூட்டர் வடிவத்தில் இருந்து தனி.
- நிறுத்த: Apps Script-ல் **Triggers** பக்கத்தில் `tick`-ஐ நீக்கவும்.

## கோடு மாறினால் (for developers)

`npm install && npm run build:gas` makes `dist/` again. Paste both files, then **Deploy → Manage deployments → Edit → New version** keeps the same link.
