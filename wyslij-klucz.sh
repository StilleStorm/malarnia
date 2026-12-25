#!/usr/bin/env bash
# Plik z instrukcją i kluczem dla osoby, która będzie malować. Klucz wpisuje się w okienku; nie trafia na ekran,
# do repo ani do historii poleceń. Po wysłaniu plik usuń.
set -euo pipefail
klucz=$(zenity --password --title="Wklej klucz do Malarni" 2>/dev/null | tr -cd 'A-Za-z0-9_')
[ -n "$klucz" ] || { echo "Nie podano klucza."; exit 1; }
dir="$HOME/malarnia-wysylka"
mkdir -p -m 700 "$dir"
umask 077
cat > "$dir/malarnia-klucz.md" <<KONIEC
# Malarnia: jak zacząć

1. Zainstaluj aplikację z linku z maila (telefon zapyta o zgodę na instalację z tego źródła).
2. Otwórz Malarnię. Wpisz swój nick i swój e-mail.
3. Skopiuj klucz z dołu tego pliku i wklej w „Klucz dostępu”. Aplikacja połączy się sama i pobierze modele.
4. Skasuj tego maila i ten plik. Klucz jest jak hasło: nikomu go nie przesyłaj.

Klucz:

$klucz
KONIEC
echo "Gotowe: $dir/malarnia-klucz.md (klucz ma ${#klucz} znaków)"
