#!/usr/bin/env bash
# Builds dist/Claw-and-Order-Demo-<version>.apk: the pages in src/ inside a small Android app (android/).
# Needs: npm ci, apt-get install aapt apksigner zipalign dalvik-exchange default-jdk, and ANDROID_JAR set to an
# android.jar for Android 14 or later. Without Google's SDK, this one from Maven Central works (retry if it says 404):
# https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar
# Usage: scripts/build-android.sh <keystore> <version code>
# The keystore's password is in ANDROID_KEY_PASS. Use the same keystore and a higher version code each time,
# or phones that have the app will refuse the new one.
set -euo pipefail
cd "$(dirname "$0")/.."
KEY=$1 CODE=$2 VERSION=$(node -p "require('./package.json').version")
SDK=${ANDROID_JAR:?Set ANDROID_JAR, see the top of this file}
OUT=dist/android; rm -rf "$OUT"; mkdir -p "$OUT"/{assets,classes,gen}

# The pages, with the phone's own scripts slotted in around the shared ones.
cp -r src/. "$OUT/assets/"
cp android/web/* "$OUT/assets/"
cp node_modules/fflate/umd/index.js "$OUT/assets/fflate.js"
node - "$OUT/assets/index.html" <<'JS'
const fs = require('fs'), f = process.argv[2];
let h = fs.readFileSync(f, 'utf8');
const swap = (a, b) => { if (h.split(a).length !== 2) throw new Error(`index.html changed: expected exactly one ${a}`); h = h.replace(a, b); };
swap('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n<link rel="stylesheet" href="phone.css">');
swap('<script src="../node_modules/fflate/umd/index.js"></script>', '<script src="bridge.js"></script>\n<script src="fflate.js"></script>');
swap('<script src="data.js"></script>', '<script src="sample.js"></script>\n<script src="phone.js"></script>\n<script src="data.js"></script>');
fs.writeFileSync(f, h);
JS

aapt2 compile --dir android/res -o "$OUT/res.zip"
aapt2 link -I "$SDK" --manifest android/AndroidManifest.xml --java "$OUT/gen" -A "$OUT/assets" \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "$CODE" --version-name "$VERSION-demo" -o "$OUT/app.apk" "$OUT/res.zip"
javac -nowarn --release 8 -cp "$SDK" -d "$OUT/classes" $(find android/java "$OUT/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && zip -q app.apk classes.dex)
zipalign -f 4 "$OUT/app.apk" "$OUT/aligned.apk"
APK="dist/Claw-and-Order-Demo-$VERSION.apk"
apksigner sign --ks "$KEY" --ks-pass env:ANDROID_KEY_PASS --out "$APK" "$OUT/aligned.apk"
apksigner verify --min-sdk-version 26 "$APK"
ls -l "$APK"
