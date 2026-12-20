#!/usr/bin/env bash
# Builds YUKI-Jathagam.apk without Gradle.
# Needs (Ubuntu): openjdk, aapt, zipalign, apksigner, android-sdk-platform-23, dalvik-exchange
set -euo pipefail
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
OUT=build
rm -rf "$OUT"; mkdir -p "$OUT/assets" "$OUT/classes" "$OUT/gen"

python3 ../build.py
cp ../YUKI-Jathaga-Kanippan.html "$OUT/assets/index.html"

aapt package -f -M AndroidManifest.xml -S res -A "$OUT/assets" -I "$SDK" -J "$OUT/gen" -F "$OUT/app.unsigned.apk"
javac -nowarn --release 8 -cp "$SDK" -d "$OUT/classes" src/com/yuki/jathagam/MainActivity.java 2>&1 | grep -v "warning: \[options\]" || true
dalvik-exchange --dex --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && aapt add -f app.unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$OUT/app.unsigned.apk" "$OUT/app.aligned.apk"

# Signing key: keep this file safe; app updates must be signed with the same key.
KS=yuki-release.keystore
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -alias yuki -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "${YUKI_KS_PASS:-yukijathagam}" -keypass "${YUKI_KS_PASS:-yukijathagam}" \
    -dname "CN=YUKI Jathaga Kanippan, O=YUKI, C=IN" 2>&1 | grep -v Picked || true
fi
apksigner sign --ks "$KS" --ks-key-alias yuki --ks-pass "pass:${YUKI_KS_PASS:-yukijathagam}" --out ../YUKI-Jathagam.apk "$OUT/app.aligned.apk" 2>&1 | grep -v Picked || true
apksigner verify --verbose ../YUKI-Jathagam.apk 2>&1 | grep -E "Verified|v2|v3|ERROR" | grep -v Picked || true
ls -la ../YUKI-Jathagam.apk
