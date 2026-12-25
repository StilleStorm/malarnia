#!/usr/bin/env bash
# Nowa wersja aplikacji: ./wydaj.sh  (podbija wersja.txt, buduje APK i daje znać aplikacjom przez repo tekstur)
set -euo pipefail
cd "$(dirname "$0")"
w=$(($(cat wersja.txt) + 1)); echo "$w" > wersja.txt
python3 zbuduj.py
android/zbuduj.sh
git commit -qam "Malarnia, wersja $w" && git push -q
sha=$(gh api repos/StilleStorm/bau-tekstury/contents/wersja.json --jq .sha)
gh api -X PUT repos/StilleStorm/bau-tekstury/contents/wersja.json -f message="Nowa wersja Malarni: $w" -f sha="$sha" \
  -f content="$(printf '{"wersja": %s}' "$w" | base64 -w0)" --jq .commit.sha
gh release create "v$w" android/wynik/malarnia.apk --title "Malarnia $w" --notes "Wersja $w"
echo "Wersja $w gotowa: android/wynik/malarnia.apk"
