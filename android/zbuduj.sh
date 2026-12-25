#!/bin/bash
# Prywatna aplikacja na telefon (nie do sklepu). Podpis kluczem deweloperskim tego komputera:
# nowa wersja zainstaluje się na starej tylko, gdy jest zbudowana na tym samym komputerze.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
BT=$SDK/build-tools/36.0.0
JAR=$SDK/platforms/android-36/android.jar
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
python3 ../zbuduj.py
mkdir -p "$T/assets" "$T/classes" "$T/dex" wynik
cp ../malarnia.html "$T/assets/"
$BT/aapt2 compile --dir res -o "$T/res.zip"
$BT/aapt2 link -o "$T/baza.apk" -I "$JAR" --manifest AndroidManifest.xml -A "$T/assets" \
  --min-sdk-version 29 --target-sdk-version 34 --version-code "$(date +%s)" --version-name "$(date +%F)" "$T/res.zip"
javac -nowarn -Xlint:-options --release 11 -classpath "$JAR" -d "$T/classes" java/pl/stillestorm/malarnia/*.java
$BT/d8 --release --min-api 29 --lib "$JAR" --output "$T/dex" $(find "$T/classes" -name '*.class')
(cd "$T/dex" && zip -q "$T/baza.apk" classes.dex)
$BT/zipalign -f 4 "$T/baza.apk" "$T/wyrownany.apk"
$BT/apksigner sign --ks "$HOME/.android/debug.keystore" --ks-pass pass:android --ks-key-alias androiddebugkey \
  --key-pass pass:android --v4-signing-enabled false --out wynik/malarnia.apk "$T/wyrownany.apk"
$BT/apksigner verify wynik/malarnia.apk
ls -la wynik/malarnia.apk
