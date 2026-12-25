"use strict";
/* Synchronizacja z repo tekstur. Układ: glowy/<model>/<nazwa>/tekstura.json + podglad.png, usunięte w archiwum/.
   Jedna synchronizacja = jeden commit. Zmiana w obu miejscach zostawia obie wersje. */
const MODEL_RE = /^modele\/([\p{Ll}0-9_-]{1,40})\/([a-z0-9-]+)\.json$/u; // modele/<kategoria>/<id>.json
const PLIK_RE = /^(?!modele\/|archiwum\/)[^/]+\/[^/]+\/[^/]+\/tekstura\.json$/;
const typFolderu = f => ELEMENTY.find(t => TYPY[t].folder === f) || f;

async function github(sciezka, metoda = "GET", tresc) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/${sciezka}`, {
    method: metoda, cache: "no-store", body: tresc && JSON.stringify(tresc),
    headers: { Authorization: "Bearer " + ustawienia().klucz, Accept: "application/vnd.github+json" },
  });
  if (r.ok) return r.json();
  const e = new Error(r.status === 401 ? "zły albo wygasły klucz" : r.status === 403 || r.status === 404 ? "klucz nie ma dostępu do repo" : "błąd " + r.status);
  e.kod = r.status;
  throw e;
}
const tekstZB64 = b => new TextDecoder().decode(zB64(b.replace(/\s/g, "")));

const niepusta = d => Object.values(d.warstwy).some(w => w.some(v => v));

async function zRepo(sciezka, sha) {
  const zdalny = zPliku(tekstZB64((await github("git/blobs/" + sha)).content));
  return Object.assign(zdalny, { sciezka, sha, brudny: false });
}
async function pobierzTeksture(sciezka) { // na żądanie, z listy
  const zdalny = await zRepo(sciezka, katalog().tekstury[sciezka]);
  if ((await wszystkie()).some(d => d.id === zdalny.id && d.brudny)) zdalny.id = nowyDok(zdalny.typ, "").id; // nie nadpisuje niewysłanej pracy
  await utrwal(zdalny);
  return zdalny;
}

async function pobierz(pliki) { // nowsze wersje tekstur, które są już na urządzeniu; reszta czeka w spisie
  const wynik = { pobrane: 0, konflikty: 0 };
  const lokalne = await wszystkie();
  for (const [sciezka, sha] of pliki) {
    const u = lokalne.find(d => d.sciezka === sciezka);
    if (!u || u.sha === sha) continue;
    const zdalny = await zRepo(sciezka, sha);
    await bezDotyku();
    const stary = (await wszystkie()).find(d => d.id === zdalny.id || d.sciezka === sciezka);
    if (stary) {
      zdalny.id = stary.id;
      for (const p of POLA_UWAG) zdalny[p] = stary[p];
      if (stary.brudny && niepusta(stary)) { // zmieniona tu i tam: moja wersja zostaje jako osobna tekstura
        const moja = { ...stary, ...nowyDok(stary.typ, stary.nazwa + " (z tego urządzenia)"), warstwy: stary.warstwy, usuniety: false, sciezka: null, sha: null, brudny: true };
        for (const p of POLA_UWAG) delete moja[p];
        await utrwal(moja);
        if (otwarte[stary.typ]?.id === stary.id) { otwarte[stary.typ] = moja; zapamietaj(moja); } // malujesz dalej na swojej
        wynik.konflikty++;
      }
    }
    await utrwal(zdalny);
    wynik.pobrane++;
  }
  // usunięte albo przeniesione gdzie indziej: czyste kopie znikają, zmienione wracają jako nowe
  for (const d of await wszystkie()) {
    if (!d.sciezka || pliki.has(d.sciezka)) continue;
    if (d.brudny && !d.usuniety) await utrwal({ ...d, sciezka: null, sha: null });
    else await skasuj(d.id);
  }
  return wynik;
}

const POLA_UWAG = ["uwagi", "uwagiSha", "noweUwagi", "zalatwione"];
const maUwagi = d => !!(d.noweUwagi?.length || d.zalatwione?.length);
const obokTekstury = (sciezka, plik) => sciezka.replace(/tekstura\.json$/, plik);
const zPamieci = async id => Object.values(otwarte).find(d => d.id === id) || (await wszystkie()).find(d => d.id === id);
async function pobierzUwagi(bloby) {
  let nowe = 0;
  for (const d of await wszystkie()) {
    if (!d.sciezka) continue;
    const sha = bloby.get(obokTekstury(d.sciezka, "uwagi.json")) || null;
    if (sha === (d.uwagiSha || null)) continue;
    const uwagi = sha ? JSON.parse(tekstZB64((await github("git/blobs/" + sha)).content)) : [];
    nowe += uwagi.filter(u => !d.uwagi?.some(s => s.id === u.id)).length;
    await utrwal(Object.assign(await zPamieci(d.id), { uwagi, uwagiSha: sha }));
  }
  return nowe;
}

async function wyslijZmiany(pliki, commit) { // telefon -> repo, jednym commitem
  const u = ustawienia();
  const doWyslania = (await wszystkie()).filter(d => d.brudny && (d.usuniety ? d.sciezka : niepusta(d)) || maUwagi(d) && d.sciezka && !d.usuniety);
  if (!doWyslania.length) return 0;
  const drzewo = [], po = [];
  const zajete = new Set([...pliki.keys()]);
  const wpis = (path, sha) => drzewo.push({ path, mode: "100644", type: "blob", sha });
  for (const d of doWyslania) {
    const stary = d.sciezka?.replace(/\/tekstura\.json$/, "");
    if (d.usuniety) {
      for (const f of ["tekstura.json", "podglad.png", "uwagi.json"]) {
        const sha = commit.pliki.get(`${stary}/${f}`);
        if (sha) { wpis(`${stary}/${f}`, null); wpis(`archiwum/${stary}-${d.id}/${f}`, sha); }
      }
      po.push({ d, usun: true });
      continue;
    }
    const blobUwag = async katalog => { // dopisane i załatwione uwagi
      const lista = [...d.uwagi || [], ...d.noweUwagi || []].filter(u => !d.zalatwione?.includes(u.id));
      const b = await github("git/blobs", "POST", { content: naB64(new TextEncoder().encode(JSON.stringify(lista, null, 1))), encoding: "base64" });
      wpis(`${katalog}/uwagi.json`, b.sha);
      return { uwagi: lista, uwagiSha: b.sha, wyslaneUwagi: [...d.noweUwagi || []].map(u => u.id), wyslaneZalatwione: [...d.zalatwione || []] };
    };
    if (!d.brudny) { po.push({ d, ...await blobUwag(stary) }); continue; }
    if (d.sciezka) zajete.delete(d.sciezka);
    const podstawa = `${kategoria(d.typ).folder}/${rodzina(d)}/${slug(d.nazwa)}`;
    let katalog = podstawa;
    for (let i = 2; zajete.has(`${katalog}/tekstura.json`); i++) katalog = `${podstawa}-${i}`;
    zajete.add(`${katalog}/tekstura.json`);
    if (stary && stary !== katalog) for (const f of ["tekstura.json", "podglad.png"]) if (commit.pliki.has(`${stary}/${f}`)) wpis(`${stary}/${f}`, null);
    const zmiana = d.zmiana;
    const json = await github("git/blobs", "POST", { content: naB64(new TextEncoder().encode(jakoPlik(d))), encoding: "base64" });
    const png = await github("git/blobs", "POST", { content: podglad(d), encoding: "base64" });
    wpis(`${katalog}/tekstura.json`, json.sha);
    wpis(`${katalog}/podglad.png`, png.sha);
    let uwagi = {};
    if (maUwagi(d)) uwagi = await blobUwag(katalog);
    else if (stary && stary !== katalog && commit.pliki.has(`${stary}/uwagi.json`)) wpis(`${katalog}/uwagi.json`, commit.pliki.get(`${stary}/uwagi.json`));
    if (stary && stary !== katalog && commit.pliki.has(`${stary}/uwagi.json`)) wpis(`${stary}/uwagi.json`, null);
    po.push({ d, zmiana, sciezka: `${katalog}/tekstura.json`, sha: json.sha, ...uwagi });
  }
  const nowe = await github("git/trees", "POST", { base_tree: commit.drzewo, tree: drzewo });
  const nazwy = po.map(p => p.d.nazwa).join(", ");
  const c = await github("git/commits", "POST", { message: `Malarnia: ${nazwy}`.slice(0, 200), tree: nowe.sha, parents: [commit.sha], author: { name: u.imie, email: u.email } });
  await github("git/refs/heads/main", "PATCH", { sha: c.sha }); // bez wymuszania: odmowa, gdy ktoś był szybszy
  for (const p of po) {
    if (p.usun) { await skasuj(p.d.id); continue; }
    const teraz = await zPamieci(p.d.id);
    if (!teraz) continue;
    if (p.sciezka) Object.assign(teraz, { sciezka: p.sciezka, sha: p.sha, brudny: teraz.zmiana !== p.zmiana }); // zmieniona w trakcie: wyśle się następnym razem
    if (p.uwagi) Object.assign(teraz, { uwagi: p.uwagi, uwagiSha: p.uwagiSha,
      noweUwagi: (teraz.noweUwagi || []).filter(u => !p.wyslaneUwagi.includes(u.id)), zalatwione: (teraz.zalatwione || []).filter(i => !p.wyslaneZalatwione.includes(i)) });
    await utrwal(teraz);
  }
  return po.length;
}

const magazynModeli = tryb => baza.transaction("modele", tryb).objectStore("modele");
async function pobierzModel(sciezka, sha) {
  const dane = JSON.parse(tekstZB64((await github("git/blobs/" + sha)).content));
  dodajModel(dane);
  if (baza) await prosba(magazynModeli("readwrite").put({ id: sciezka, sha, dane }));
}
async function zapewnijModel(typ, id) { // pobiera dopiero wtedy, gdy ktoś chce na nim malować
  if (MODELE[`${typ}-${id}`]) return;
  const m = katalog().modele[`${typ}-${id}`];
  if (!m) throw new Error("tego modelu nie ma w repo");
  await pobierzModel(m.sciezka, m.sha);
}

// spis tego, co leży w repo; zostaje w urządzeniu, żeby dało się przeglądać bez internetu
async function odswiezKatalog(bloby) {
  const stary = katalog(), nowy = { modele: {}, tekstury: {}, nazwySha: bloby.get("modele/katalog.json") || "", nazwy: stary.nazwy || {} };
  if (nowy.nazwySha && nowy.nazwySha !== stary.nazwySha) {
    const spis = JSON.parse(tekstZB64((await github("git/blobs/" + nowy.nazwySha)).content));
    nowy.nazwy = Object.fromEntries(spis.map(m => [`${m.typ}-${m.id}`, [String(m.nazwa), +m.kolejnosc || 0]]));
  }
  for (const [sciezka, sha] of bloby) {
    const m = sciezka.match(MODEL_RE);
    if (m) {
      const [, folder, id] = m, typ = typFolderu(folder), klucz = `${typ}-${id}`, [nazwa, kolejnosc] = nowy.nazwy[klucz] || [id, 999];
      nowy.modele[klucz] = { typ, id, nazwa, kolejnosc, sciezka, sha };
    } else if (PLIK_RE.test(sciezka)) nowy.tekstury[sciezka] = sha;
  }
  nowy.wersjaSha = bloby.get("wersja.json") || "";
  nowy.wersja = nowy.wersjaSha === stary.wersjaSha ? stary.wersja : nowy.wersjaSha ? +JSON.parse(tekstZB64((await github("git/blobs/" + nowy.wersjaSha)).content)).wersja : 0;
  for (const m of Object.values(nowy.modele)) m.obraz = bloby.get(m.sciezka.replace(/json$/, "png"));
  localStorage.setItem("malarnia-katalog", JSON.stringify(nowy));
  return Object.keys(stary.modele || {}).length ? Object.keys(nowy.modele).filter(k => !stary.modele[k]).length : 0;
}

async function pobierzModele() { // repo rządzi: pobrane modele się aktualizują, usunięte znikają
  const spis = Object.values(katalog().modele);
  if (!spis.length) return; // pusty folder to raczej pomyłka niż polecenie skasowania wszystkiego
  const mam = baza ? await prosba(magazynModeli("readonly").getAll()) : [];
  for (const m of mam) {
    const wRepo = spis.find(x => x.sciezka === m.id);
    if (wRepo) { if (wRepo.sha !== m.sha) await pobierzModel(wRepo.sciezka, wRepo.sha); }
    else if (!postac(m.dane.typ) || spis.some(x => x.typ === m.dane.typ)) { usunModel(`${m.dane.typ}-${m.dane.id}`); await prosba(magazynModeli("readwrite").delete(m.id)); }
  }
  for (const typ of ELEMENTY) { // na start po jednym z każdego rodzaju
    if (modeleTypu(typ).length) continue;
    const m = spis.filter(x => x.typ === typ).sort((a, b) => a.kolejnosc - b.kolejnosc)[0];
    if (m) { komunikat("Pobieram modele…", 20000); await pobierzModel(m.sciezka, m.sha); }
  }
}

async function przebieg() {
  const ref = await github("git/ref/heads/main");
  const c = await github("git/commits/" + ref.object.sha);
  const t = await github(`git/trees/${c.tree.sha}?recursive=1`);
  if (t.truncated) throw new Error("repo jest za duże");
  const wszystkieBloby = new Map(t.tree.filter(w => w.type === "blob").map(w => [w.path, w.sha]));
  const pliki = new Map([...wszystkieBloby].filter(([p]) => PLIK_RE.test(p)));
  const modele = await odswiezKatalog(wszystkieBloby);
  await pobierzModele();
  const w = await pobierz(pliki);
  w.modele = modele;
  w.uwagi = await pobierzUwagi(wszystkieBloby);
  w.wyslane = await wyslijZmiany(pliki, { sha: ref.object.sha, drzewo: c.tree.sha, pliki: wszystkieBloby });
  return w;
}
