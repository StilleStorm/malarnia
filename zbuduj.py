#!/usr/bin/env python3
"""Składa narzędzie w jeden plik narzedzie/malarnia.html (działa bez internetu)."""
import json
import re
from pathlib import Path

TU = Path(__file__).resolve().parent
paleta = []
for linia in (TU / "dane/bau256.gpl").read_text().splitlines():
    m = re.match(r"\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?) \d$", linia)
    if m:
        paleta.append([int(m[1]), int(m[2]), int(m[3]), m[4]])
assert len(paleta) == 256, len(paleta)
dane = {"paleta": paleta, "wersja": int((TU / "wersja.txt").read_text())}  # modeli nie ma w aplikacji: pobiera je z repo tekstur (modele/)
html = (TU / "zrodlo/index.html").read_text()
html = html.replace("/*DANE*/", "const DANE=" + json.dumps(dane, ensure_ascii=False, separators=(",", ":")) + ";")
html = html.replace("/*SYNC*/", (TU / "zrodlo/sync.js").read_text())
html = html.replace("/*APP*/", (TU / "zrodlo/app.js").read_text())
(TU / "malarnia.html").write_text(html)
print("malarnia.html", len(html) // 1024, "KB")
