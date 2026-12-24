# Android ஆப்

`PaperTrading.apk`-ஐ ஃபோனில் திறந்து இன்ஸ்டால் செய்யவும். Android 8 அல்லது புதியது வேண்டும். iPhone-ல் வேலை செய்யாது.

- எல்லாம் ஃபோனுக்குள்ளேயே ஓடும்; server, login, கட்டணம் இல்லை. பேப்பர் அக்கவுண்ட் ஃபோனில் சேமிக்கப்படும்; ஆப்பை நீக்கினால் அதுவும் போகும்.
- ஆர்டர், ஸ்டாப் லாஸ், அலர்ட் அல்லது ஆட்டோ இருந்தால், மார்க்கெட் நேரத்தில் (கமாடிட்டி இருந்தால் இரவு 11:30 வரை) பின்னணியில் சுமார் 20 நொடிக்கு ஒருமுறை விலையைப் பார்க்கும். அதற்கு "battery optimization" அனுமதி கேட்கும்; கொடுக்காவிட்டால் ஸ்டாப் லாஸ் தாமதமாகலாம். Xiaomi, Oppo, Vivo, Realme ஃபோன்களில் **Autostart**-ம் ஆன் செய்யவும்.

## For developers

`build.sh` lists what it needs. `main.js` and `native.js` run the shared `../app.js` in a web view; `Engine.java` provides requests, storage, notifications and dialogs; `WatchService.java` keeps checking with the screen off. Raise `VERSION` for each update and sign with the same key, which is not in this repository. Without that key an update cannot install over the old app.
