#!/bin/bash
# Builds the Android app. Play Protect blocks apps whose target version is well behind the phone's,
# so raise --target-sdk-version (after checking that version's rules) as new Androids come out.
# Needs: aapt2, dalvik-exchange, zipalign, apksigner (Ubuntu packages), a JDK, node.
#   ANDROID_JAR   the Android 14 library, e.g. org.robolectric:android-all from Maven Central
#   KEYSTORE      signing key, alias "paper"; its password in KEYSTORE_PASS. Updates need the same key.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?}" "${KEYSTORE:?}" "${KEYSTORE_PASS:?}"
export KEYSTORE_PASS
OUT=build; rm -rf "$OUT"; mkdir -p "$OUT"/{assets,gen,classes}
node build.mjs "$OUT/assets"
aapt2 compile --dir res -o "$OUT/res.zip"
aapt2 link -I "$ANDROID_JAR" --manifest AndroidManifest.xml --java "$OUT/gen" -A "$OUT/assets" -o "$OUT/base.apk" \
  --min-sdk-version 26 --target-sdk-version 36 --version-code "${VERSION:-1}" --version-name "1.${VERSION:-1}" "$OUT/res.zip"
javac --release 8 -Xlint:-options -encoding UTF-8 -cp "$ANDROID_JAR" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && zip -q base.apk classes.dex)
zipalign -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-key-alias paper --ks-pass env:KEYSTORE_PASS --out "$OUT/PaperTrading.apk" "$OUT/aligned.apk"
apksigner verify --min-sdk-version 26 "$OUT/PaperTrading.apk"
ls -la "$OUT/PaperTrading.apk"
