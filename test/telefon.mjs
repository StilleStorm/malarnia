// Test na symulowanym telefonie (Chrome w tle) z udawanym GitHubem. Użycie: node test/telefon.mjs KATALOG_NA_ZRZUTY
import { spawn } from "node:child_process";
import { writeFileSync, readFileSync, readdirSync, rmSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const S = process.argv[2] ?? "/tmp/malarnia-test", strona = new URL("../malarnia.html", import.meta.url).href;
mkdirSync(S, { recursive: true });
rmSync(S + "/profil", { recursive: true, force: true });
const chrome = spawn("google-chrome", ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--remote-debugging-port=9333",
  "--user-data-dir=" + S + "/profil", "--no-first-run", "about:blank"], { stdio: "ignore" });
const czekaj = ms => new Promise(r => setTimeout(r, ms));
let lista;
for (let i = 0; i < 50 && !lista?.length; i++) { await czekaj(200); try { lista = (await (await fetch("http://127.0.0.1:9333/json")).json()).filter(t => t.type === "page"); } catch {} }
const ws = new WebSocket(lista[0].webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let nr = 0; const czeka = new Map(), bledy = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) czeka.get(m.id)(m); else if (m.method === "Runtime.exceptionThrown") bledy.push(m.params.exceptionDetails.exception?.description); };
const cdp = (method, params = {}) => new Promise(r => { czeka.set(++nr, r); ws.send(JSON.stringify({ id: nr, method, params })); });
const js = async w => { const r = await cdp("Runtime.evaluate", { expression: w, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description); return r.result.result.value; };
const zrzut = async n => { await czekaj(400); writeFileSync(`${S}/${n}.png`, Buffer.from((await cdp("Page.captureScreenshot")).result.data, "base64")); };

// udawane repo żyje w localStorage, więc przetrwa przeładowanie strony
const ATRAPA = `(() => {
  const czytaj = () => JSON.parse(localStorage.getItem("atrapa") || '{"n":0,"bloby":{},"drzewa":{"t0":{}},"commity":{"c0":{"tree":"t0"}},"ref":"c0"}');
  const zapisz = r => localStorage.setItem("atrapa", JSON.stringify(r));
  const odp = (d, s = 200) => ({ ok: s < 300, status: s, json: async () => d });
  window.fetch = async (url, o = {}) => {
    const r = czytaj(), s = url.split("/repos/StilleStorm/bau-tekstury/")[1], m = o.method || "GET", c = o.body && JSON.parse(o.body);
    if (s.startsWith("commits?")) { const p = decodeURIComponent(s.match(/path=([^&]+)/)[1]), l = [];
      for (let c = r.ref; r.commity[c].rodzic; c = r.commity[c].rodzic) if (r.drzewa[r.commity[c].tree][p] !== r.drzewa[r.commity[r.commity[c].rodzic].tree][p] && r.drzewa[r.commity[c].tree][p]) l.push({ sha: c, commit: { author: { name: r.commity[c].autor || "studio", date: "2026-12-25T01:00:00Z" } } });
      return odp(l); }
    if (s.startsWith("contents/")) { const [p, c] = s.slice(9).split("?ref="), b = r.drzewa[r.commity[c].tree][p]; return odp({ content: window.duze?.[b] ?? r.bloby[b] }); }
    if (s === "git/ref/heads/main") return odp({ object: { sha: r.ref } });
    if (s.startsWith("git/commits/")) return odp({ tree: { sha: r.commity[s.slice(12)].tree } });
    if (s === "git/blobs") { const sha = "b" + ++r.n; r.bloby[sha] = c.content; zapisz(r); return odp({ sha }, 201); }
    if (s.startsWith("git/blobs/")) return odp({ content: window.duze?.[s.slice(10)] ?? r.bloby[s.slice(10)] });
    if (s === "git/trees") { const d = { ...r.drzewa[c.base_tree] }; for (const w of c.tree) { if (w.sha === null) { if (!d[w.path]) return odp({}, 422); delete d[w.path]; } else d[w.path] = w.sha; } const sha = "t" + ++r.n; r.drzewa[sha] = d; zapisz(r); return odp({ sha }, 201); }
    if (s.startsWith("git/trees/")) return odp({ tree: Object.entries(r.drzewa[s.slice(10).split("?")[0]]).map(([path, sha]) => ({ path, sha, type: "blob" })) });
    if (s === "git/commits") { const sha = "c" + ++r.n; r.commity[sha] = { tree: c.tree, rodzic: c.parents[0], autor: c.author.name }; zapisz(r); return odp({ sha }, 201); }
    if (s === "git/refs/heads/main" && m === "PATCH") { if (r.commity[c.sha].rodzic !== r.ref) return odp({}, 422); r.ref = c.sha; zapisz(r); return odp({}); }
    return odp({}, 404);
  };
  window.dodajDoRepo = (sciezka, tekst) => { const r = czytaj(), d = { ...r.drzewa[r.commity[r.ref].tree] };
    const b = "b" + ++r.n, t = "t" + ++r.n, c = "c" + ++r.n; (window.duze ||= {})[b] = naB64(new TextEncoder().encode(tekst)); // za duże na localStorage
    d[sciezka] = b; r.drzewa[t] = d; r.commity[c] = { tree: t, rodzic: r.ref }; r.ref = c; zapisz(r); };
  window.repo = () => { const r = czytaj(); return r.drzewa[r.commity[r.ref].tree]; };
  window.ileCommitow = () => { const r = czytaj(); let n = 0; for (let c = r.ref; r.commity[c].rodzic; c = r.commity[c].rodzic) if (r.commity[c].autor) n++; return n; };
  window.usunZRepo = sciezka => { const r = czytaj(), d = { ...r.drzewa[r.commity[r.ref].tree] }, t = "t" + ++r.n, c = "c" + ++r.n;
    delete d[sciezka]; r.drzewa[t] = d; r.commity[c] = { tree: t, rodzic: r.ref }; r.ref = c; zapisz(r); };
  window.dodajPlik = (sciezka, b64) => { const r = czytaj(), d = { ...r.drzewa[r.commity[r.ref].tree] };
    const b = "b" + ++r.n, t = "t" + ++r.n, c = "c" + ++r.n; (window.duze ||= {})[b] = b64; d[sciezka] = b; r.drzewa[t] = d; r.commity[c] = { tree: t, rodzic: r.ref }; r.ref = c; zapisz(r); };
  window.zmienZdalnie = (sciezka, f) => { const r = czytaj(), d = { ...r.drzewa[r.commity[r.ref].tree] };
    const tresc = JSON.parse(new TextDecoder().decode(zB64(r.bloby[d[sciezka]]))); f(tresc);
    const b = "b" + ++r.n, t = "t" + ++r.n, c = "c" + ++r.n; r.bloby[b] = naB64(new TextEncoder().encode(JSON.stringify(tresc)));
    d[sciezka] = b; r.drzewa[t] = d; r.commity[c] = { tree: t, rodzic: r.ref }; r.ref = c; zapisz(r); };
})()`;
const przeladuj = async () => {
  const duze = await js("window.duze || {}"); // atrapa trzyma duże pliki w pamięci strony
  await cdp("Page.reload"); await czekaj(2000); await js(ATRAPA); await js(`window.duze = ${JSON.stringify(duze)}; 0`);
};
const sync = () => js("synchronizuj()");
const pliki = () => js("Object.keys(repo()).filter(p => !p.startsWith('modele/')).sort()");
const KATALOG = new URL("../dane/modele/", import.meta.url);
const plikModelu = n => readFileSync(new URL(n, KATALOG), "utf8");
const wszystkieModele = readdirSync(KATALOG, { recursive: true }).filter(n => n.endsWith(".json"));
const obrazki = readdirSync(KATALOG, { recursive: true }).filter(n => n.endsWith(".png"));
const doRepo = (n, tresc) => js(`dodajDoRepo(${JSON.stringify("modele/" + n)}, ${JSON.stringify(tresc)})`);
const teksty = () => js("wszystkie().then(l => l.filter(d => d.typ === 'glowa' && !d.usuniety && niepusta(d)).map(d => d.nazwa).sort())");
const maluj = i => js(`(async () => { warstwa(otwarte.glowa, "skora")[${i}] = 6*8+5+1; await zapisz(otwarte.glowa); })()`);
const start = async () => { await cdp("Page.navigate", { url: strona }); await czekaj(1500); await js(ATRAPA); };
try {
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 412, height: 870, deviceScaleFactor: 2, mobile: true });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  await start();
  await js(`localStorage.setItem("malarnia-wysylka", JSON.stringify({ imie: "nick", email: "a@example.com", klucz: "atrapa" }))`);

  assert.equal(await js("uruchomiona"), false);
  await zrzut("start");
  for (const n of wszystkieModele) await doRepo(n, plikModelu(n));
  for (const n of obrazki) await js(`(() => { dodajPlik(${JSON.stringify("modele/" + n)}, ${JSON.stringify(readFileSync(new URL(n, KATALOG)).toString("base64"))}); })()`);
  await js(`(() => { localStorage.removeItem("malarnia-wysylka"); pokazStart(); const p = [...document.querySelectorAll('#menu input')].filter(i => !i.placeholder.startsWith("Wklej"));
    p[0].value = "nick"; p[0].dispatchEvent(new Event("input")); p[1].value = "a@example.com"; p[1].dispatchEvent(new Event("input"));
    p[2].value = " 'atrapa' "; p[2].dispatchEvent(new Event("input")); })()`);
  await czekaj(3500);
  assert.equal(await js("ustawienia().klucz"), "atrapa");
  assert.equal(await js("uruchomiona"), true, "po wklejeniu klucza łączy się samo");
  const pobrane = () => js("['glowa', 'wlosy', 'cialo'].map(t => modeleTypu(t).length)");
  const wSpisie = () => js("['glowa', 'wlosy', 'cialo'].map(t => Object.values(katalog().modele).filter(m => m.typ === t).length)");
  assert.deepEqual(await pobrane(), [1, 1, 1]);
  assert.deepEqual(await wSpisie(), [3, 12, 5]);
  console.log("✓ pierwsze uruchomienie: spis całości, pobrany po jednym modelu");

  await maluj(100); await sync();
  assert.deepEqual(await pliki(), ["glowy/kulka/glowa-1/podglad.png", "glowy/kulka/glowa-1/tekstura.json"]);
  assert.equal(await js("ileCommitow()"), 1);
  await sync(); assert.equal(await js("ileCommitow()"), 1, "bez zmian nie ma commita");
  console.log("✓ pierwsza synchronizacja: jeden commit, dwa pliki");

  await js(`zmienZdalnie("glowy/kulka/glowa-1/tekstura.json", t => t.status = "gotowa")`);
  await sync();
  assert.equal(await js("otwarte.glowa.status"), "gotowa");
  console.log("✓ zmiana z innego urządzenia przychodzi do otwartej tekstury");

  await js(`zmienZdalnie("glowy/kulka/glowa-1/tekstura.json", t => t.status = "robocza")`);
  await maluj(200); await sync();
  assert.deepEqual(await teksty(), ["glowa 1", "glowa 1 (z tego urządzenia)".replace("glowa", "głowa")].map(n => n.replace("glowa", "głowa")).sort());
  assert.equal((await pliki()).filter(p => p.endsWith("tekstura.json")).length, 2);
  console.log("✓ konflikt: zostają obie wersje, w telefonie i w repo");

  const dawna = await js("otwarte.glowa.sciezka");
  await js(`(async () => { otwarte.glowa.nazwa = "Blondynka Łucja"; await zapisz(otwarte.glowa); })()`); await sync();
  assert.ok((await pliki()).includes("glowy/kulka/blondynka-lucja/tekstura.json"));
  assert.ok(!(await pliki()).includes(dawna));
  console.log("✓ zmiana nazwy przenosi folder");

  await js(`(async () => { otwarte.glowa.usuniety = true; await zapisz(otwarte.glowa); })()`); await sync();
  const po = await pliki();
  assert.equal(po.filter(p => p.startsWith("archiwum/")).length, 2);
  assert.ok(!po.includes("glowy/kulka/blondynka-lucja/tekstura.json"));
  assert.equal((await teksty()).length, 1);
  console.log("✓ usunięta trafia do archiwum/");

  // drugie urządzenie: pusta baza, to samo repo
  await js(`(async () => { for (const d of await wszystkie()) await skasuj(d.id); })()`);
  await przeladuj(); await sync();
  assert.equal((await teksty()).length, 0);
  const wRepo = await js("Object.keys(katalog().tekstury)");
  assert.equal(wRepo.length, 1);
  await js(`pobierzTeksture(${JSON.stringify(wRepo[0])}).then(otworz)`);
  assert.equal((await teksty()).length, 1);
  console.log("✓ świeże urządzenie widzi teksturę w spisie i pobiera ją po dotknięciu");

  await js(`(async () => { window.prawdziwy = window.fetch; window.fetch = () => Promise.reject(new TypeError("offline")); })()`);
  await maluj(300); await sync();
  assert.match(await js(`document.querySelector("#komunikat").textContent`), /brak internetu/);
  await js("window.fetch = window.prawdziwy"); await sync();
  assert.equal(await js("wszystkie().then(l => l.filter(d => d.brudny && niepusta(d)).length)"), 0);
  console.log("✓ bez internetu praca czeka i wysyła się później");

  const przed = await js("ileCommitow()");
  await js("poZmianie = 800"); await maluj(400); await czekaj(2500);
  assert.equal(await js("ileCommitow()"), przed + 1);
  console.log("✓ po chwili bez zmian wysyła się samo");

  await js(`(() => { dotknieta = 1; warstwa(otwarte.glowa, "skora")[500] = 6; })()`); // kreska w toku, jeszcze niezapisana
  await js(`zmienZdalnie(otwarte.glowa.sciezka, t => t.status = "gotowa")`);
  await js("synchronizuj(true); 0"); await czekaj(800);
  assert.equal(await js(`otwarte.glowa.warstwy.skora[500]`), 6, "nie podmienia w trakcie malowania");
  await js(`(async () => { dotknieta = 0; await zapisz(otwarte.glowa); })()`); await czekaj(2500);
  assert.equal(await js(`otwarte.glowa.warstwy.skora[500]`), 6, "otwarta zostaje moja wersja");
  assert.match(await js("otwarte.glowa.nazwa"), /z tego urządzenia/);
  console.log("✓ synchronizacja czeka, aż skończy się kreska, i nic nie ginie");
  const nowa = { ...JSON.parse(plikModelu("fryzury/bob.json")), id: "irokez", nazwa: "irokez", kolejnosc: 99 };
  await doRepo("fryzury/irokez.json", JSON.stringify(nowa));
  await sync();
  assert.deepEqual(await wSpisie(), [3, 13, 5]);
  assert.equal((await pobrane())[1], 1, "nowy model tylko w spisie");
  assert.match(await js(`document.querySelector("#komunikat").textContent`), /Nowe modele: 1\./);
  console.log("✓ nowe modele pojawiają się w spisie, bez nowej wersji aplikacji");

  const puste = await js("wszystkie().then(l => l.filter(d => d.typ === 'wlosy').length)");
  await js(`(async () => { przelacz("wlosy"); await doTekstury("wlosy", "afro"); await doTekstury("wlosy", "loki"); })()`);
  assert.equal(await js("wszystkie().then(l => l.filter(d => d.typ === 'wlosy').length)"), puste, "puste po przeglądaniu nie zostają");
  await js(`(async () => { warstwa(otwarte.wlosy, "skora").fill(3*8+4+1); await zapisz(otwarte.wlosy); kontrolki(); odswiez(); })()`); await sync();
  assert.ok((await pliki()).includes("fryzury/loki/loki-1/tekstura.json"));
  await czekaj(500); await zrzut("loki");
  await js(`(async () => { przelacz("cialo"); warstwa(otwarte.cialo, "skora").fill(20*8+5+1, 0, 96*32); warstwa(otwarte.cialo, "skora").fill(2*8+6+1, 96*32); await zapisz(otwarte.cialo);
    warstwa(otwarte.glowa, "skora").fill(6*8+6+1); await zapisz(otwarte.glowa); stan.cialo = true; stan.yaw = 0.4; stan.kat50 = true; kontrolki(); odswiez(); })()`); await sync();
  assert.ok((await pliki()).includes("ciala/kulka/cialo-1/tekstura.json"));
  await czekaj(500); await zrzut("cialo");
  await js("pokazModele()"); await zrzut("modele");

  await przeladuj();
  assert.deepEqual(await js("[modeleTypu('wlosy').length, rodzina(otwarte.wlosy)]"), [3, "loki"]);
  console.log("✓ fryzury mają osobne skórki, ciała działają, modele zostają po restarcie");
  await js(`(async () => { przelacz("wlosy"); await doTekstury("wlosy", "irokez"); })()`);
  await js(`usunZRepo("modele/fryzury/irokez.json")`); await sync();
  assert.deepEqual(await js("[Object.values(katalog().modele).filter(m => m.typ === 'wlosy').length, !!MODELE['wlosy-irokez'], !!MODELE['wlosy-' + rodzina(otwarte.wlosy)]]"), [12, false, true]);
  console.log("✓ model usunięty z repo znika z aplikacji");
  await js(`(async () => { await doTekstury("wlosy", "bob"); await zwolnijModel("wlosy", "loki"); })()`);
  assert.deepEqual(await js("[!!MODELE['wlosy-loki'], 1, !!katalog().modele['wlosy-loki']]"), [false, 1, true]);
  assert.equal(await js("wszystkie().then(l => l.filter(d => d.model === 'loki').length)"), 0);
  assert.ok((await pliki()).includes("fryzury/loki/loki-1/tekstura.json"), "w repo zostaje");
  await js(`(async () => { await doTekstury("wlosy", "loki"); })()`);
  await js(`pobierzTeksture("fryzury/loki/loki-1/tekstura.json").then(otworz)`);
  assert.deepEqual(await js("[!!MODELE['wlosy-loki'], niepusta(otwarte.wlosy)]"), [true, true]);
  assert.equal(await js("wszystkie().then(l => l.filter(d => d.model === 'loki').length)"), 1, "bez pustych duplikatów");
  console.log("✓ usunięte z urządzenia da się pobrać ponownie, w repo nic nie ginie");
  await js(`przelacz("wlosy"); pokazModele()`); await js(`document.querySelector("#komunikat").style.display = "none"`); await zrzut("modele");
  await js(`pokazMenu()`); await zrzut("biblioteka2");
  await js(`(async () => { stan.el = "wlosy"; const d = otwarte.wlosy; d.noweUwagi = [{ id: "u1", kto: "studio", kiedy: "25.12", tekst: "popraw grzywkę" }]; await utrwal(d); })()`);
  await sync();
  const obok = await js("otwarte.wlosy.sciezka.replace('tekstura.json', 'uwagi.json')");
  assert.ok((await pliki()).includes(obok));
  await js(`zmienZdalnie(${JSON.stringify(obok)}, l => l.push({ id: "u2", kto: "tata", kiedy: "25.12", tekst: "jaśniej" }))`);
  await maluj(0); await js(`(async () => { warstwa(otwarte.wlosy, "skora")[5] = 9; await zapisz(otwarte.wlosy); })()`); await sync();
  assert.deepEqual(await js("listaUwag(otwarte.wlosy).map(u => u.id)"), ["u1", "u2"]);
  assert.equal(await js("wszystkie().then(l => l.filter(d => /z tego urządzenia/.test(d.nazwa) && d.typ === 'wlosy').length)"), 0, "uwaga i malowanie się nie kłócą");
  await js(`(async () => { otwarte.wlosy.zalatwione = ["u1"]; await utrwal(otwarte.wlosy); })()`); await sync();
  assert.deepEqual(await js("listaUwag(otwarte.wlosy).map(u => u.id)"), ["u2"]);
  await js("pokazUwagi(otwarte.wlosy)"); await js(`document.querySelector("#komunikat").style.display = "none"`); await zrzut("uwagi");
  console.log("✓ uwagi: dopisywanie, odbieranie i załatwianie");

  await js(`(async () => { warstwa(otwarte.wlosy, "skora")[7] = 11; await zapisz(otwarte.wlosy); })()`); await sync();
  await js("pokazWersje(otwarte.wlosy)");
  await js(`(() => { const b = document.querySelectorAll("#menu .wiersz button")[1]; b.click(); b.click(); })()`); await czekaj(800);
  assert.equal(await js(`otwarte.wlosy.warstwy.skora[7] !== 11 && otwarte.wlosy.brudny`), true);
  await js(`przywroc(cofnij, ponow)`);
  assert.equal(await js(`otwarte.wlosy.warstwy.skora[7]`), 11);
  console.log("✓ starsza wersja wraca i da się to cofnąć");

  const kodu = await js("jakoKod(ustawienia())");
  await js(`(() => { localStorage.removeItem("malarnia-wysylka"); pokazUstawienia(); const i = document.querySelector('#menu input[placeholder^="Wklej"]'); i.value = ${JSON.stringify(kodu)}; i.dispatchEvent(new Event("input")); })()`);
  assert.deepEqual(await js("ustawienia()"), { imie: "nick", email: "a@example.com", klucz: "atrapa" });
  assert.equal(await js(`zKodu("MAL1.bzdura")`), null);
  console.log("✓ ustawienia przenoszą się jednym kodem");

  await js(`(async () => { document.querySelector("#menu").style.display = "none"; przelacz("glowa"); stan.dodatek = true; kontrolki(); await zwolnijModel("wlosy", "kok"); })()`);
  await js(`document.querySelector("#bFryzura").click()`);
  await czekaj(1200);
  assert.ok(await js(`document.querySelectorAll('#menu img[src^="data:image/png"]').length >= 4`), "obrazki widocznych modeli");
  await js(`document.querySelector("#komunikat").style.display = "none"`); await zrzut("fryzury-podglad");
  await js(`[...document.querySelectorAll("#menu .kafel button")].find(b => b.textContent.startsWith("kok")).click()`); await czekaj(1000);
  assert.deepEqual(await js("[stan.el, stan.ksztalt.wlosy, !!MODELE['wlosy-kok']]"), ["glowa", "kok", true]);
  console.log("✓ fryzurę do podglądu wybiera się z widoku głowy; obrazki przy modelach");
  await maluj(5); await sync();
  await js(`(async () => { const d = nowyDok("wlosy", "niewysłana"); Object.assign(d, { model: "kok", w: 96, h: 48 }); warstwa(d, "skora")[1] = 3; await zapisz(d); clearTimeout(zegarSync); przelacz("glowa"); await doTekstury("wlosy", "bob"); await zwolnijMiejsce(); })()`);
  assert.equal(await js("wszystkie().then(l => l.filter(d => d.sciezka && !Object.values(otwarte).some(o => o.id === d.id)).length)"), 0);
  assert.deepEqual(await js("[!!MODELE['wlosy-kok'], !!MODELE['wlosy-bob'], !!MODELE['wlosy-afro'], wszystkie !== 0]"), [true, true, false, true]);
  assert.equal(await js("wszystkie().then(l => l.some(d => d.nazwa === 'niewysłana'))"), true);
  console.log("✓ zwolnienie miejsca usuwa tylko to, co jest w repo");
  await sync();
  assert.deepEqual(await js("inneKategorie()"), ["biurka"]);
  await js(`(async () => { document.querySelector("#menu").style.display = "none"; await doTekstury("biurka", "testowe"); stan.el = "biurka"; stan.kat50 = true; stan.yaw = 0.5;
    warstwa(otwarte.biurka, "skora").fill(5*8+4+1, 0, 96*43); warstwa(otwarte.biurka, "skora").fill(0*8+2+1, 96*43); await zapisz(otwarte.biurka); kontrolki(); odswiez(); })()`);
  await czekaj(600); await zrzut("biurko"); await sync();
  assert.ok((await pliki()).includes("biurka/testowe/biurko-tymczasowe-1/tekstura.json"));
  assert.equal(await js("otwarte.biurka.warstwy.skora.length"), 96 * 64);
  const srodek = await js(`(() => { const c = podPalcem(plotno.width / 2, plotno.height / 2); return c && c.el; })()`);
  assert.equal(srodek, "biurka", "po przedmiocie da się malować na modelu");
  const sciana = { ...JSON.parse(plikModelu("biurka/testowe.json")), typ: "ściany", id: "gladka", nazwa: "gładka", w: 64, h: 64 };
  await doRepo("ściany/gladka.json", JSON.stringify(sciana)); await sync();
  assert.deepEqual(await js("inneKategorie()"), ["biurka", "ściany"]);
  await js(`(async () => { await doTekstury("ściany", "gladka"); stan.el = "ściany"; warstwa(otwarte["ściany"], "skora")[3] = 7; await zapisz(otwarte["ściany"]); kontrolki(); odswiez(); })()`); await sync();
  assert.ok((await pliki()).includes("ściany/gladka/gladka-1/tekstura.json"));
  await js("pokazMenu()"); await js(`document.querySelector("#komunikat").style.display = "none"`); await zrzut("kategorie");
  await przeladuj();
  assert.deepEqual(await js("inneKategorie()"), ["biurka", "ściany"]);
  await js(`usunZRepo("modele/ściany/gladka.json")`); await sync();
  assert.deepEqual(await js("[inneKategorie(), stan.el]"), [["biurka"], "glowa"]);
  console.log("✓ nowy folder w repo to nowa kategoria, z własnym rozmiarem faktury");

  await js(`dodajDoRepo("wersja.json", '{"wersja": 99}')`); await sync();
  assert.match(await js(`document.querySelector("#komunikat").textContent`), /nowa wersja/);
  console.log("✓ aplikacja mówi o nowej wersji");
  await js(`document.querySelector("#komunikat").style.display = "none"; document.querySelector("#bMenu").click()`); await czekaj(300); await zrzut("biblioteka");
} finally {
  console.log("błędy:", bledy.length ? bledy : "brak");
  chrome.kill();
}
