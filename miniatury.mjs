// Obrazki modeli do przeglądania w aplikacji: dane/modele/<kategoria>/<id>.png. Użycie: node miniatury.mjs
import { spawn } from "node:child_process";
import { writeFileSync, readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
const KATALOG = new URL("dane/modele/", import.meta.url), profil = mkdtempSync(tmpdir() + "/miniatury-");
const chrome = spawn("google-chrome", ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--remote-debugging-port=9334",
  "--user-data-dir=" + profil, "--no-first-run", new URL("malarnia.html", import.meta.url).href], { stdio: "ignore" });
const czekaj = ms => new Promise(r => setTimeout(r, ms));
let karta;
for (let i = 0; i < 50 && !karta; i++) { await czekaj(200); try { karta = (await (await fetch("http://127.0.0.1:9334/json")).json()).find(t => t.type === "page"); } catch {} }
const ws = new WebSocket(karta.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let nr = 0; const czeka = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); czeka.get(m.id)?.(m); };
const js = w => new Promise((ok, zle) => { czeka.set(++nr, m => m.result.exceptionDetails ? zle(new Error(m.result.exceptionDetails.exception.description)) : ok(m.result.result.value));
  ws.send(JSON.stringify({ id: nr, method: "Runtime.evaluate", params: { expression: w, returnByValue: true, awaitPromise: true } })); });
try {
  await czekaj(1500);
  const pliki = readdirSync(KATALOG, { recursive: true }).filter(n => n.endsWith(".json") && n !== "katalog.json");
  const modele = pliki.map(n => [n, JSON.parse(readFileSync(new URL(n, KATALOG), "utf8"))]);
  for (const [, m] of modele) await js(`dodajModel(${JSON.stringify(m)})`);
  for (const [n, m] of modele) {
    const png = await js(`(() => { const typ = ${JSON.stringify(m.typ)};
      for (const t of new Set([...ELEMENTY, typ])) { otwarte[t] = nowyDok(t, "x"); Object.assign(otwarte[t], wym(postac(t) ? otwarte[t] : { typ: t, ...model(t) })); }
      Object.assign(stan, { el: typ, dodatek: false, cialo: false, yaw: 0.5, zoom: 1 });
      stan.ksztalt[typ] = ${JSON.stringify(m.id)};
      widoczne().forEach(wgrajTeksture); wgrajDlonie();
      plotno.width = plotno.height = 96;
      narysujModele(96, 96, pikseleNaJednostke(), false, true);
      return plotno.toDataURL().split(",")[1]; })()`);
    writeFileSync(new URL(n.replace(/json$/, "png"), KATALOG), Buffer.from(png, "base64"));
  }
  console.log("miniatury:", modele.length);
} finally {
  chrome.kill();
  await czekaj(500);
  rmSync(profil, { recursive: true, force: true });
}
