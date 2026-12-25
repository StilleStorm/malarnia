#!/usr/bin/env bash
# Po eksporcie z repo gry: robi obrazki modeli i wysyła dane/modele/ do repo tekstur. Aplikacje same je zobaczą.
set -euo pipefail
cd "$(dirname "$0")"
python3 zbuduj.py
node miniatury.mjs
tmp=$(mktemp -d)
git clone -q --depth 1 https://github.com/StilleStorm/bau-tekstury.git "$tmp"
rm -rf "$tmp/modele"
cp -r dane/modele "$tmp/modele"
git -C "$tmp" add -A
git -C "$tmp" diff --cached --quiet || { git -C "$tmp" commit -qm "Modele dla Malarni" && git -C "$tmp" push -q; }
rm -rf "$tmp"
echo "Modele wysłane."
