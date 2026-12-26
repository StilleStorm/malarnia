# Malarnia

Narzędzie Stille Storm Studio do malowania tekstur na modelach 3D (gra Business As Usual). Repo jest publiczne; licencji jeszcze nie wybraliśmy.

- `malarnia.html`: cała aplikacja w jednym pliku (telefon i przeglądarka na komputerze). Składa ją `python3 zbuduj.py` ze `zrodlo/`.
- Android: `android/zbuduj.sh` → `android/wynik/malarnia.apk` (podpis kluczem deweloperskim tego komputera).
- Nowa wersja dla użytkowników: `./wydaj.sh` (aplikacje same o niej powiedzą; APK trzeba im przesłać).
- Plik z instrukcją i kluczem dla nowej osoby: `./wyslij-klucz.sh` (poza repo, w `~/malarnia-wysylka/`).
- Nowe modele: eksport w repo gry, potem `./wyslij-modele.sh` (robi obrazki i wysyła do repo tekstur).
- Test: `node test/telefon.mjs /tmp/malarnia-test` (Chrome w tle, udawany GitHub).
- `dane/`: paleta BAU 256 i modele z gry (`dane/modele/`). Odświeża je w repo gry (leżącym obok):
  `godot --headless --path . -s res://prototypy/czesci/eksport_siatek.gd`. Nowy albo zmieniony model trafia do aplikacji
  po wrzuceniu pliku do `modele/` w repo tekstur, bez nowego APK. W samej aplikacji modeli nie ma: repo jest jedynym
  źródłem (usunięty tam plik znika też z aplikacji), a pobrane zostają na urządzeniu do pracy bez internetu.

Urządzenie zna spis całego repo, a pobiera na żądanie: na start po jednym modelu każdego rodzaju, resztę po dotknięciu
na liście, tekstury tak samo. Model albo zsynchronizowaną teksturę można usunąć z urządzenia i pobrać ponownie.
Nazwy modeli przed pobraniem daje `modele/katalog.json`.

## Tekstury: repo `StilleStorm/bau-tekstury`

```
glowy/<model>/<nazwa>/tekstura.json, podglad.png
fryzury/<model>/<nazwa>/...
ciala/<model>/<nazwa>/...
modele/<kategoria>/<id>.json  modele pobierane przez aplikację
modele/katalog.json        nazwy i kolejność modeli
wersja.json                numer najnowszej wersji aplikacji
archiwum/...                usunięte, do odzyskania
```

**Nowa kategoria = nowy folder** w `modele/` (małe litery, np. `biurka`, `ściany`); pojawia się sama, bez nowego APK.
`glowy`, `fryzury` i `ciala` to części postaci; każdy inny folder to przedmioty: model podaje rozmiar faktury `w`, `h`
(do 256) i ma własne skórki w `<kategoria>/<id>/`.

Synchronizacja: przy starcie, minutę po ostatniej zmianie, przy wyjściu z aplikacji i po powrocie internetu. Jedna to jeden
commit. Gdy ta sama tekstura zmieni się w dwóch miejscach, zostają obie wersje. Puste tekstury nie są wysyłane.

Uwagi do tekstury leżą obok niej w `uwagi.json` (lista `{id, kto, kiedy, tekst}`), więc nie kłócą się z malowaniem.
Starsze wersje to historia pliku w repo (od ostatniej zmiany nazwy). Ustawienia przenosi się kodem `MAL1.…`, który zawiera
klucz: traktować jak hasło.

Format `tekstura.json` (`malarnia-1`): warstwy jako base64 z `Uint16` na piksel: 0 puste, inaczej indeks palety + 1,
bit 512 = bez cienia. Światło i kąt jak przy wypieku sprite'ów w grze (50°, głowa odchylona o 0,3 rad).
