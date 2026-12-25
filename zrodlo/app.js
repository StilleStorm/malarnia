"use strict";
const $ = s => document.querySelector(s);
const MINY = ["neutralna", "zadowolona", "śmiech", "mówi", "zamknięte oczy", "skupiona", "znudzona", "zmęczona", "stres",
  "zdziwiona", "zła", "wściekła", "panika", "płacz", "chytry uśmieszek", "chora", "zakochana", "smutna"];
// postać składa się z trzech stałych części; każdy inny folder w modele/ to kategoria przedmiotów
const TYPY = {
  glowa: { w: 96, h: 32, nazwa: "głowa", zakladka: "Głowy", folder: "glowy" },
  wlosy: { w: 96, h: 48, nazwa: "włosy", zakladka: "Fryzury", folder: "fryzury" },
  cialo: { w: 96, h: 48, nazwa: "ciało", zakladka: "Ciała", folder: "ciala" }, // tułów, niżej pasek mankietów i pasek rękawów
};
const ELEMENTY = Object.keys(TYPY);
const NAZWA_KATEGORII = /^[\p{Ll}0-9_-]{1,40}$/u;
const postac = typ => ELEMENTY.includes(typ);
const wlasneSkorki = typ => typ !== "glowa" && typ !== "cialo"; // skórki osobno dla każdego modelu
function kategoria(typ) {
  return TYPY[typ] ||= { nazwa: typ, zakladka: typ[0].toUpperCase() + typ.slice(1).replace(/[_-]/g, " "), folder: typ };
}
const wym = dok => ({ w: dok.w || TYPY[dok.typ].w, h: dok.h || TYPY[dok.typ].h });
const PUSTY_KOLOR = 13; // len i biel: tak wygląda niepomalowany model
const BEZ_CIENIA = 512;
// Światło jak przy wypieku sprite'ów w grze (słońce -48°, -55°; kamera 50°), w układzie kamery.
const SWIATLO = [-0.548, 0.184, 0.816];
const REPO = "StilleStorm/bau-tekstury";
// skórki głów i ciał pasują na wszystkie kształty; fryzura ma skórki osobno dla każdego modelu
const rodzina = dok => wlasneSkorki(dok.typ) ? dok.model || "bob" : "kulka";

/* ---------- dokumenty ---------- */
const stan = {
  el: "glowa", mina: 0, narzedzie: "olowek", kolor: 8 * 6 + 5, rozmiar: 1, bezCienia: false, lustro: false, siatka: true,
  swiatlo: true, kat50: false, dodatek: true, cialo: false, obracaj: false,
  ksztalt: { glowa: "okragla", wlosy: "bob", cialo: "zwykla" }, yaw: 0.35, pitch: 0.25, zoom: 1,
};
const otwarte = {}; // el -> dokument
let cofnij = [], ponow = [];

const kluczWarstwy = () => stan.el === "glowa" && stan.mina > 0 ? "mina" + stan.mina : "skora";
function warstwa(dok, klucz) {
  const t = wym(dok);
  return dok.warstwy[klucz] ||= new Uint16Array(t.w * t.h);
}
const nowyDok = (typ, nazwa) => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), typ, nazwa, warstwy: {}, zmiana: Date.now(), status: "robocza" });

let baza;
const prosba = r => new Promise((ok, zle) => { r.onsuccess = () => ok(r.result); r.onerror = () => zle(r.error); });
async function otworzBaze() {
  try {
    const r = indexedDB.open("malarnia", 2);
    r.onupgradeneeded = () => {
      for (const n of ["dok", "modele"]) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: "id" });
    };
    baza = await prosba(r);
  } catch (e) { komunikat("Ten telefon nie pozwala zapisywać: używaj „Zapisz plik” w menu.", 8000); }
}
const katalog = () => { try { return JSON.parse(localStorage.getItem("malarnia-katalog")) || { modele: {}, tekstury: {} }; } catch (e) { return { modele: {}, tekstury: {} }; } };
const magazyn = tryb => baza.transaction("dok", tryb).objectStore("dok");
const pamiec = new Map(); // gdy telefon nie daje bazy, dokumenty żyją tylko do zamknięcia
const wszystkie = async () => (baza ? await prosba(magazyn("readonly").getAll()) : [...pamiec.values()]).sort((a, b) => b.zmiana - a.zmiana);
async function utrwal(dok) { // zapis bez oznaczania jako zmienione
  try { if (baza) await prosba(magazyn("readwrite").put(dok)); else pamiec.set(dok.id, dok); }
  catch (e) { komunikat("Nie udało się zapisać!"); }
}
async function skasuj(id) {
  pamiec.delete(id);
  if (baza) await prosba(magazyn("readwrite").delete(id));
}
function zapisz(dok) { // zmiana zrobiona tutaj: do wysłania
  dok.zmiana = Date.now();
  dok.brudny = true;
  zaplanujSync();
  return utrwal(dok);
}
function zapamietaj(dok) {
  try { localStorage.setItem("malarnia-" + dok.typ, dok.id); } catch (e) { /* bez pamięci wyboru */ }
}

/* ---------- warstwy ---------- */
// wartość: 0 = przezroczyste, inaczej kolor + 1, ewentualnie | BEZ_CIENIA
function zlozenie(typ, mina) {
  const dok = otwarte[typ], t = wym(dok), w = warstwa(dok, "skora").slice();
  if (typ === "glowa" && mina > 0) {
    const m = warstwa(dok, "mina" + mina);
    for (let i = 0; i < t.w * t.h; i++) if (m[i]) w[i] = m[i];
  }
  return w;
}

function postaw(x, y, wartosc) {
  const t = wym(otwarte[stan.el]), w = warstwa(otwarte[stan.el], kluczWarstwy()), n = stan.rozmiar, pol = (n - 1) >> 1;
  for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) {
    const py = y - pol + dy;
    if (py < 0 || py >= t.h) continue;
    const px = ((x - pol + dx) % t.w + t.w) % t.w;
    w[py * t.w + px] = wartosc;
    if (stan.lustro) w[py * t.w + (t.w - 1 - px)] = wartosc;
  }
}

function wypelnij(x, y, wartosc) {
  const t = wym(otwarte[stan.el]), w = warstwa(otwarte[stan.el], kluczWarstwy()), cel = w[y * t.w + x];
  if (cel === wartosc) return;
  const stos = [[x, y]];
  while (stos.length) {
    const [a, b] = stos.pop(), i = b * t.w + a;
    if (b < 0 || b >= t.h || w[i] !== cel) continue;
    w[i] = wartosc;
    stos.push([(a + 1) % t.w, b], [(a + t.w - 1) % t.w, b], [a, b + 1], [a, b - 1]);
  }
}

const pedzel = () => stan.narzedzie === "gumka" ? 0 : (stan.kolor + 1) | (stan.bezCienia ? BEZ_CIENIA : 0);

function zacznijZmiane(klucze = [kluczWarstwy()]) {
  const dok = otwarte[stan.el];
  cofnij.push({ el: stan.el, id: dok.id, warstwy: klucze.map(k => [k, warstwa(dok, k).slice()]) });
  if (cofnij.length > 100) cofnij.shift();
  ponow = [];
}
function przywroc(z, na) {
  const wpis = z.pop();
  if (!wpis || otwarte[wpis.el].id !== wpis.id) return;
  const dok = otwarte[wpis.el];
  na.push({ el: wpis.el, id: wpis.id, warstwy: wpis.warstwy.map(([k]) => [k, warstwa(dok, k).slice()]) });
  for (const [k, w] of wpis.warstwy) dok.warstwy[k] = w.slice();
  zapisz(dok);
  odswiez();
}

function dotknij(x, y) {
  if (stan.narzedzie === "pipeta") {
    const v = zlozenie(stan.el, stan.mina)[y * wym(otwarte[stan.el]).w + x];
    if (v) { stan.kolor = (v & 511) - 1; stan.bezCienia = !!(v & BEZ_CIENIA); stan.narzedzie = "olowek"; kontrolki(); }
  } else if (stan.narzedzie === "wiadro") {
    wypelnij(x, y, pedzel());
    if (stan.lustro) wypelnij(wym(otwarte[stan.el]).w - 1 - x, y, pedzel());
  } else postaw(x, y, pedzel());
}

/* ---------- 3D ---------- */
const plotno = $("#scena");
const gl = plotno.getContext("webgl", { antialias: false, preserveDrawingBuffer: true });
const SHADER_W = `
attribute vec3 p, n; attribute vec2 uv;
uniform mat3 obrot; uniform vec2 skala; uniform vec3 rozciagnij, przesun;
varying vec3 vn; varying vec2 vuv;
void main() { vec3 q = obrot * (p * rozciagnij + przesun); vn = obrot * (n / rozciagnij); vuv = uv; gl_Position = vec4(q.xy * skala, -q.z * 0.4, 1.0); }`;
const SHADER_F = `
precision mediump float;
uniform sampler2D tex, paleta; uniform vec3 swiatlo; uniform float cienie, wybor, numer; uniform vec2 wymiar;
varying vec3 vn; varying vec2 vuv;
void main() {
  vec2 uv = vec2(fract(vuv.x), clamp(vuv.y, 0.0, 0.9999));
  vec2 piksel = floor(uv * wymiar);
  if (wybor > 0.5) { gl_FragColor = vec4(piksel / 255.0, numer / 255.0, 1.0); return; }
  vec4 t = texture2D(tex, (piksel + 0.5) / wymiar);
  float kolor = floor(t.r * 255.0 + 0.5);
  if (t.g < 0.25) kolor = ${PUSTY_KOLOR}.0;
  vec3 norm = normalize(gl_FrontFacing ? vn : -vn);
  float d = dot(norm, swiatlo);
  if (cienie > 0.5 && t.g < 0.75) {
    float odcien = mod(kolor, 8.0);
    float nizej = d > 0.55 ? 0.0 : (d > 0.2 ? 1.0 : 2.0);
    kolor -= min(nizej, odcien);
  }
  gl_FragColor = texture2D(paleta, vec2((kolor + 0.5) / 256.0, 0.5));
}`;

function program() {
  const p = gl.createProgram();
  for (const [typ, kod] of [[gl.VERTEX_SHADER, SHADER_W], [gl.FRAGMENT_SHADER, SHADER_F]]) {
    const s = gl.createShader(typ);
    gl.shaderSource(s, kod);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const prog = program();
gl.useProgram(prog);
const U = Object.fromEntries(["obrot", "skala", "rozciagnij", "przesun", "tex", "paleta", "swiatlo", "cienie", "wybor", "numer", "wymiar"].map(n => [n, gl.getUniformLocation(prog, n)]));
const A = ["p", "n", "uv"].map(n => gl.getAttribLocation(prog, n));
A.forEach(a => gl.enableVertexAttribArray(a));

function tekstura(jednostka, w, h, dane) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + jednostka);
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, dane);
  return t;
}
tekstura(1, 256, 1, new Uint8Array(DANE.paleta.flatMap(c => [c[0], c[1], c[2], 255])));
const TEKSTURY = {};
const teksturaDla = el => TEKSTURY[el] ||= tekstura(0, 1, 1, null);
TEKSTURY.dlonie = tekstura(0, 1, 1, new Uint8Array([PUSTY_KOLOR, 128, 0, 255]));
const MODELE = {}; // "typ-id" -> model pobrany z repo

function siatka(b64) {
  const liczby = new Int16Array(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer);
  const dane = Float32Array.from(liczby, v => v / 10000), bufor = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bufor);
  gl.bufferData(gl.ARRAY_BUFFER, dane, gl.STATIC_DRAW);
  return { dane, bufor, ile: dane.length / 8 };
}
function usunModel(klucz) {
  for (const s of [MODELE[klucz]?.siatka, MODELE[klucz]?.dlonie]) if (s) gl.deleteBuffer(s.bufor);
  delete MODELE[klucz];
}
function dodajModel(m) {
  if (!NAZWA_KATEGORII.test(m.typ) || !/^[a-z0-9-]+$/.test(m.id)) return;
  if (!postac(m.typ) && ![m.w, m.h].every(v => Number.isInteger(v) && v > 0 && v <= 256)) return; // przedmiot podaje rozmiar faktury
  kategoria(m.typ);
  usunModel(`${m.typ}-${m.id}`);
  MODELE[`${m.typ}-${m.id}`] = { typ: m.typ, id: m.id, nazwa: String(m.nazwa), kolejnosc: +m.kolejnosc || 0, skala: m.skala || [1, 1, 1],
    wysokosc: +m.wysokosc || 0, w: m.w, h: m.h, siatka: siatka(m.siatka), dlonie: m.dlonie && siatka(m.dlonie) };
  Object.assign(MODELE[`${m.typ}-${m.id}`], bryla(MODELE[`${m.typ}-${m.id}`].siatka.dane));
}
function bryla(d) { // środek i promień, żeby przedmiot dowolnej wielkości mieścił się w widoku
  const od = [Infinity, Infinity, Infinity], do_ = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < d.length; i += 8) for (let k = 0; k < 3; k++) { od[k] = Math.min(od[k], d[i + k]); do_[k] = Math.max(do_[k], d[i + k]); }
  return { srodek: od.map((v, k) => (v + do_[k]) / 2), promien: Math.hypot(...od.map((v, k) => do_[k] - v)) / 2 || 0.1 };
}
const modeleTypu = typ => Object.values(MODELE).filter(m => m.typ === typ).sort((a, b) => a.kolejnosc - b.kolejnosc);
const model = typ => MODELE[`${typ}-${stan.ksztalt[typ]}`] || modeleTypu(typ)[0];

function wgrajDlonie() { // dłonie w kolorze cery: najczęstszy kolor skóry głowy
  const ile = new Map();
  for (const v of warstwa(otwarte.glowa, "skora")) if (v) ile.set(v & 511, (ile.get(v & 511) || 0) + 1);
  const kolor = [...ile].sort((a, b) => b[1] - a[1])[0]?.[0] - 1;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, TEKSTURY.dlonie);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([kolor >= 0 ? kolor : PUSTY_KOLOR, 128, 0, 255]));
}
function wgrajTeksture(el) {
  const t = wym(otwarte[el]), w = zlozenie(el, el === stan.el ? stan.mina : 0), b = new Uint8Array(t.w * t.h * 4);
  for (let i = 0; i < w.length; i++) if (w[i]) { b[i * 4] = (w[i] & 511) - 1; b[i * 4 + 1] = w[i] & BEZ_CIENIA ? 255 : 128; b[i * 4 + 3] = 255; }
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, teksturaDla(el));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
}

const Rx = a => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Ry = a => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const razy = (a, b) => a.map(w => [0, 1, 2].map(k => w[0] * b[0][k] + w[1] * b[1][k] + w[2] * b[2][k]));
function macierz(jakWGrze) {
  // w grze kamera patrzy pod 50°, a głowa jest odchylona o 0,3 rad, żeby było widać twarz
  const m = jakWGrze ? razy(razy(Rx(50 * Math.PI / 180), Ry(stan.yaw)), Rx(postac(stan.el) ? -0.3 : 0)) : razy(Rx(stan.pitch), Ry(stan.yaw));
  return [0, 1, 2].flatMap(k => m.map(w => w[k])); // kolumnami
}

const widoczne = () => !postac(stan.el) ? [stan.el] : ELEMENTY.filter(el => el === stan.el || el === "glowa" && stan.el !== "cialo" ||
  (el === "cialo" ? stan.cialo : stan.cialo || el === "glowa" && stan.el === "cialo") || el === "wlosy" && stan.dodatek && (stan.el === "glowa" || stan.cialo));
const zCialem = () => widoczne().includes("cialo");

// gdzie stoi każda część: środek widoku na głowie, a gdy widać ciało, w połowie postaci
function ustawienie() {
  if (!postac(stan.el)) { const [x, y, z] = model(stan.el).srodek; return { [stan.el]: [[1, 1, 1], -y, -x, -z] }; }
  const glowa = model("glowa"), cialo = model("cialo");
  const nad = cialo.wysokosc + 0.29 * glowa.skala[1]; // środek głowy nad stopami
  const srodek = !zCialem() ? nad : !widoczne().includes("glowa") ? (cialo.wysokosc + 0.1) / 2 : (nad + 0.4) / 2;
  return { glowa: [glowa.skala, nad - srodek], wlosy: [glowa.skala, nad - srodek], cialo: [[1, 1, 1], -srodek] };
}

function rysujSiatke(s, numer, el, skala, y, x = 0, z = 0) {
  const t = el === "dlonie" ? { w: 1, h: 1 } : wym(otwarte[el]);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, teksturaDla(el));
  gl.bindBuffer(gl.ARRAY_BUFFER, s.bufor);
  gl.vertexAttribPointer(A[0], 3, gl.FLOAT, false, 32, 0);
  gl.vertexAttribPointer(A[1], 3, gl.FLOAT, false, 32, 12);
  gl.vertexAttribPointer(A[2], 2, gl.FLOAT, false, 32, 24);
  gl.uniform3fv(U.rozciagnij, skala);
  gl.uniform3f(U.przesun, x, y, z);
  gl.uniform1f(U.numer, numer);
  gl.uniform2f(U.wymiar, t.w, t.h);
  gl.drawArrays(gl.TRIANGLES, 0, s.ile);
}

function narysujModele(szer, wys, skala, wybor, jakWGrze = stan.kat50) {
  gl.viewport(0, 0, szer, wys);
  gl.enable(gl.DEPTH_TEST);
  gl.frontFace(gl.CW);
  gl.clearColor(...(wybor ? [0, 0, 0, 0] : [0.18, 0.173, 0.25, 1]));
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix3fv(U.obrot, false, macierz(jakWGrze));
  gl.uniform2f(U.skala, skala * 2 / szer, skala * 2 / wys);
  gl.uniform3fv(U.swiatlo, SWIATLO);
  gl.uniform1f(U.cienie, stan.swiatlo ? 1 : 0);
  gl.uniform1f(U.wybor, wybor ? 1 : 0);
  gl.uniform1i(U.tex, 0);
  gl.uniform1i(U.paleta, 1);
  const gdzie = ustawienie();
  for (const [i, el] of widoczne().entries()) {
    const m = model(el), [s, y, x, z] = gdzie[el];
    rysujSiatke(m.siatka, i + 1, el, s, y, x, z);
    if (m.dlonie) rysujSiatke(m.dlonie, 9, "dlonie", s, y);
  }
}

let wyborPikseli = null; // co leży pod każdym punktem widoku; liczone po zmianie widoku
const pikseleNaJednostke = () => Math.min(plotno.width, plotno.height) * (!postac(stan.el) ? 0.45 / model(stan.el).promien : zCialem() ? 0.6 : 1.05) * stan.zoom;

function narysuj3d() {
  const r = plotno.getBoundingClientRect();
  if (!r.width) return;
  const w = Math.round(r.width), h = Math.round(r.height);
  if (plotno.width !== w || plotno.height !== h) { plotno.width = w; plotno.height = h; }
  // podgląd jak w grze: zawsze kąt 50°, 48 px na metr, z konturem; cała postać potrzebuje większego okienka
  const gra = $("#gra"), N = !postac(stan.el) ? Math.max(48, Math.min(128, Math.ceil(model(stan.el).promien * 96) + 4)) : zCialem() ? 72 : 48;
  if (gra.width !== N) gra.width = gra.height = N;
  const g = gra.getContext("2d");
  narysujModele(N, N, 48, false, true);
  const px = new Uint8Array(N * N * 4), maska = new Uint8Array(N * N * 4);
  gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
  narysujModele(N, N, 48, true, true);
  gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, maska);
  const obraz = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = ((N - 1 - y) * N + x) * 4, o = (y * N + x) * 4;
    const brzeg = maska[i + 3] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !maska[((N - 1 - y - dy) * N + x + dx) * 4 + 3]);
    for (let k = 0; k < 3; k++) obraz.data[o + k] = brzeg ? px[i + k] * [0.22, 0.15, 0.23][k] : px[i + k];
    obraz.data[o + 3] = 255;
  }
  g.putImageData(obraz, 0, 0);
  narysujModele(w, h, pikseleNaJednostke(), true);
  wyborPikseli = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, wyborPikseli);
  narysujModele(w, h, pikseleNaJednostke(), false);
}

function podPalcem(x, y) {
  const w = plotno.width, h = plotno.height, ix = Math.round(x), iy = h - 1 - Math.round(y);
  if (!wyborPikseli || ix < 0 || iy < 0 || ix >= w || iy >= h) return null;
  const i = (iy * w + ix) * 4;
  if (!wyborPikseli[i + 3]) return null;
  return { x: wyborPikseli[i], y: wyborPikseli[i + 1], el: widoczne()[wyborPikseli[i + 2] - 1] };
}

/* ---------- szablon płaski ---------- */
const karta = $("#szablon"), k2 = karta.getContext("2d");
const kamera = {}; // el -> {s, x, y}
const widziane = new WeakMap();
function uzyte(el) { // które piksele faktury w ogóle widać na modelu
  const s = model(el).siatka;
  if (widziane.has(s)) return widziane.get(s);
  const t = wym(otwarte[el]), c = document.createElement("canvas"), d = s.dane;
  c.width = t.w; c.height = t.h;
  const x = c.getContext("2d");
  x.fillStyle = x.strokeStyle = "#000";
  for (let i = 0; i < d.length; i += 24) for (const przes of [-t.w, 0, t.w]) {
    x.beginPath();
    for (let v = 0; v < 3; v++) x[v ? "lineTo" : "moveTo"](d[i + v * 8 + 6] * t.w + przes, d[i + v * 8 + 7] * t.h);
    x.closePath(); x.fill(); x.stroke();
  }
  const a = x.getImageData(0, 0, t.w, t.h).data;
  widziane.set(s, Uint8Array.from({ length: t.w * t.h }, (_, i) => a[i * 4 + 3] > 40 ? 1 : 0));
  return widziane.get(s);
}

function narysujSzablon() {
  const r = karta.getBoundingClientRect();
  if (!r.width) return;
  const g = devicePixelRatio || 1;
  karta.width = r.width * g; karta.height = r.height * g;
  const t = wym(otwarte[stan.el]);
  if (!kamera[stan.el]) {
    // na start: przód postaci na środku, pełna wysokość szablonu
    const s = Math.min(r.height / t.h, r.width / t.w * 2);
    kamera[stan.el] = { s, x: r.width / 2 - t.w / 2 * s, y: (r.height - t.h * s) / 2 };
  }
  const { s, x, y } = kamera[stan.el], w = zlozenie(stan.el, stan.mina), widac = uzyte(stan.el);
  k2.setTransform(g, 0, 0, g, 0, 0);
  k2.clearRect(0, 0, r.width, r.height);
  for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) {
    const v = w[j * t.w + i];
    const c = v ? DANE.paleta[(v & 511) - 1] : (i + j) % 2 ? [74, 72, 92] : [64, 62, 80];
    k2.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    k2.fillRect(x + i * s, y + j * s, s + 0.5, s + 0.5);
    if (!widac[j * t.w + i]) { k2.fillStyle = "#000a"; k2.fillRect(x + i * s, y + j * s, s + 0.5, s + 0.5); }
  }
  if (!stan.siatka) return;
  k2.lineWidth = 1;
  if (s >= 7) {
    k2.strokeStyle = "#ffffff14";
    for (let i = 0; i <= t.w; i++) { k2.beginPath(); k2.moveTo(x + i * s, y); k2.lineTo(x + i * s, y + t.h * s); k2.stroke(); }
    for (let j = 0; j <= t.h; j++) { k2.beginPath(); k2.moveTo(x, y + j * s); k2.lineTo(x + t.w * s, y + j * s); k2.stroke(); }
  }
  k2.strokeStyle = "#ffd25e88"; k2.setLineDash([4, 4]);
  k2.beginPath(); k2.moveTo(x + t.w / 2 * s, y); k2.lineTo(x + t.w / 2 * s, y + t.h * s); k2.stroke(); // środek twarzy
  if (stan.el === "glowa") { // gdzie zwykle wypadają oczy i usta
    k2.strokeStyle = "#6f9cffaa";
    for (const [a, b, sz] of [[40, 12, 4], [52, 12, 4], [44, 20, 8]]) k2.strokeRect(x + a * s, y + b * s, sz * s, 4 * s);
  }
  k2.setLineDash([]);
  if (stan.el !== "cialo") return;
  k2.fillStyle = "#6f9cff"; k2.font = "12px sans-serif";
  for (const [j, opis] of [[32, "mankiety"], [40, "rękawy"]]) { k2.fillRect(x, y + j * s - 1, t.w * s, 2); k2.fillText(opis, x + 4, y + j * s + 13); }
}

/* ---------- odświeżanie ---------- */
let zaplanowane = false;
function odswiez() {
  if (zaplanowane || [...ELEMENTY, stan.el].some(el => !otwarte[el])) return; // przed wczytaniem nie ma czego rysować
  zaplanowane = true;
  requestAnimationFrame(() => {
    zaplanowane = false;
    widoczne().forEach(wgrajTeksture);
    wgrajDlonie();
    narysuj3d();
    narysujSzablon();
  });
}

/* ---------- dotyk ---------- */
let byloPioro = false, dotknieta = 0; // ile płócien ma teraz palec
const bezDotyku = async () => { while (dotknieta) await new Promise(r => setTimeout(r, 200)); };
function gesty(cel, obsluga) {
  const palce = new Map();
  let tryb = null, ostatni = null, zmienia = false; // czy to dotknięcie coś maluje i trafiło do historii
  const gdzie = e => { const r = cel.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const para = () => {
    const [a, b] = [...palce.values()];
    return { sx: (a[0] + b[0]) / 2, sy: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
  };
  cel.addEventListener("pointerdown", e => {
    e.preventDefault();
    try { cel.setPointerCapture(e.pointerId); } catch (err) { /* zdarzenie bez aktywnego wskaźnika */ }
    if (e.pointerType === "pen") byloPioro = true;
    if (!palce.size) dotknieta++;
    palce.set(e.pointerId, gdzie(e));
    if (palce.size === 2) {
      if (zmienia) { przywroc(cofnij, ponow); ponow.pop(); zmienia = false; } // drugi palec: to gest, nie malowanie
      tryb = "dwa"; ostatni = para();
    } else if (palce.size === 1) {
      const p = gdzie(e), maluje = !(byloPioro && e.pointerType === "touch") && obsluga.czyMaluje(p);
      tryb = maluje ? "maluj" : "przesun";
      ostatni = p;
      zmienia = maluje && stan.narzedzie !== "pipeta";
      if (maluje) { if (zmienia) zacznijZmiane(); obsluga.maluj(p, p); }
    }
  });
  cel.addEventListener("pointermove", e => {
    if (!palce.has(e.pointerId)) return;
    palce.set(e.pointerId, gdzie(e));
    if (tryb === "dwa" && palce.size === 2) {
      const n = para();
      obsluga.dwa(ostatni, n);
      ostatni = n;
    } else if (palce.size === 1 && tryb && tryb !== "dwa") {
      const p = gdzie(e);
      if (tryb === "maluj") { if (stan.narzedzie === "olowek" || stan.narzedzie === "gumka") obsluga.maluj(ostatni, p); }
      else obsluga.przesun(p[0] - ostatni[0], p[1] - ostatni[1]);
      ostatni = p;
    }
  });
  const koniec = e => {
    if (!palce.delete(e.pointerId)) return;
    if (!palce.size) {
      if (zmienia) zapisz(otwarte[stan.el]);
      tryb = null; zmienia = false; dotknieta--;
    }
  };
  cel.addEventListener("pointerup", koniec);
  cel.addEventListener("pointercancel", koniec);
  cel.addEventListener("wheel", e => { e.preventDefault(); const [x, y] = gdzie(e), d = e.deltaY < 0 ? 1.15 : 1 / 1.15; obsluga.dwa({ sx: x, sy: y, d: 1 }, { sx: x, sy: y, d }); }, { passive: false });
}

function kroki(a, b, krok, f) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / krok));
  for (let i = 0; i <= n; i++) f(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n);
}

gesty(plotno, {
  czyMaluje: p => !stan.obracaj && podPalcem(...p)?.el === stan.el,
  maluj: (a, b) => {
    kroki(a, b, 2, (x, y) => { const c = podPalcem(x, y); if (c && c.el === stan.el) dotknij(c.x, c.y); });
    odswiez();
  },
  przesun: (dx, dy) => {
    stan.yaw += dx * 0.012;
    if (!stan.kat50) stan.pitch = Math.max(-1.5, Math.min(1.5, stan.pitch + dy * 0.012));
    odswiez();
  },
  dwa: (s, n) => {
    stan.zoom = Math.max(0.5, Math.min(3, stan.zoom * n.d / s.d));
    stan.yaw += (n.sx - s.sx) * 0.012;
    if (!stan.kat50) stan.pitch = Math.max(-1.5, Math.min(1.5, stan.pitch + (n.sy - s.sy) * 0.012));
    odswiez();
  },
});

const naPiksel = p => { const k = kamera[stan.el]; return [(p[0] - k.x) / k.s, (p[1] - k.y) / k.s]; };
gesty(karta, {
  czyMaluje: p => { const [x, y] = naPiksel(p), t = wym(otwarte[stan.el]); return x >= 0 && y >= 0 && x < t.w && y < t.h; },
  maluj: (a, b) => {
    const t = wym(otwarte[stan.el]);
    kroki(naPiksel(a), naPiksel(b), 0.4, (x, y) => { if (x >= 0 && y >= 0 && x < t.w && y < t.h) dotknij(x | 0, y | 0); });
    odswiez();
  },
  przesun: (dx, dy) => { kamera[stan.el].x += dx; kamera[stan.el].y += dy; odswiez(); },
  dwa: (s, n) => {
    const k = kamera[stan.el], z = Math.max(2, Math.min(48, k.s * n.d / s.d)), r = z / k.s;
    k.x = n.sx - (s.sx - k.x) * r; k.y = n.sy - (s.sy - k.y) * r; k.s = z;
    odswiez();
  },
});

/* ---------- przyciski ---------- */
const rgb = i => `rgb(${DANE.paleta[i].slice(0, 3).join(",")})`;
let zegar;
function komunikat(tekst, ms = 3500) {
  const k = $("#komunikat");
  k.textContent = tekst; k.style.display = "block";
  clearTimeout(zegar);
  zegar = setTimeout(() => k.style.display = "none", ms);
}
function el(tag, wlasciwosci = {}, ...dzieci) {
  const e = Object.assign(document.createElement(tag), wlasciwosci);
  e.append(...dzieci);
  return e;
}

function kontrolki() {
  const ile = listaUwag(otwarte[stan.el]).length;
  $("#nazwa").textContent = otwarte[stan.el].nazwa + (ile ? ` 💬${ile}` : "");
  for (const b of document.querySelectorAll("[data-n]")) b.classList.toggle("on", b.dataset.n === stan.narzedzie);
  for (const [id, on] of [["#bBezCienia", stan.bezCienia], ["#bLustro", stan.lustro], ["#bSiatka", stan.siatka], ["#bSwiatlo", stan.swiatlo],
    ["#b50", stan.kat50], ["#bDodatek", stan.dodatek], ["#bCialo", stan.cialo], ["#bObrot", stan.obracaj], ["#eGlowa", stan.el === "glowa"], ["#eWlosy", stan.el === "wlosy"], ["#eCialo", stan.el === "cialo"], ["#eInne", !postac(stan.el)]])
    $(id).classList.toggle("on", on);
  $("#bDodatek").style.display = stan.el === "glowa" || stan.el === "cialo" && stan.cialo ? "" : "none";
  $("#bCialo").style.display = stan.el === "cialo" || !postac(stan.el) ? "none" : "";
  $("#eInne").style.display = inneKategorie().length ? "" : "none";
  $("#eInne").textContent = postac(stan.el) ? "Przedmioty ▾" : TYPY[stan.el].zakladka + " ▾";
  $("#bModel").textContent = model(stan.el).nazwa;
  for (const [id, typ, opis] of [["#bFryzura", "wlosy", "fryzura"], ["#bSylwetka", "cialo", "ciało"]]) {
    const widac = postac(stan.el) && stan.el !== typ && widoczne().includes(typ);
    $(id).style.display = widac ? "" : "none";
    if (widac) $(id).textContent = `${opis}: ${model(typ).nazwa} ▾`;
  }
  $("#bRozmiar").textContent = stan.rozmiar + " px";
  const miny = $("#miny");
  miny.style.visibility = stan.el === "glowa" ? "visible" : "hidden";
  [...miny.children].forEach((b, i) => {
    b.classList.toggle("on", i === stan.mina);
    const w = otwarte.glowa.warstwy["mina" + i];
    b.textContent = i === 0 ? "skóra" : (w && w.some(v => v) ? "• " : "") + MINY[i - 1];
  });
  const rzad = stan.kolor >> 3;
  $("#odcienie").replaceChildren(...Array.from({ length: 8 }, (_, i) => {
    const b = el("button", { className: rzad * 8 + i === stan.kolor ? "on" : "", title: DANE.paleta[rzad * 8][3] });
    b.style.background = rgb(rzad * 8 + i);
    b.onclick = () => { stan.kolor = rzad * 8 + i; if (stan.narzedzie === "gumka") stan.narzedzie = "olowek"; kontrolki(); };
    return b;
  }));
  [...$("#rzedy").children].forEach((b, i) => b.classList.toggle("on", i === rzad));
}

function przelacz(el2) { stan.el = el2; kontrolki(); odswiez(); }
const spisKategorii = () => [...new Set([...Object.values(katalog().modele), ...Object.values(MODELE)].map(m => m.typ))].filter(t => NAZWA_KATEGORII.test(t));
const inneKategorie = () => spisKategorii().filter(t => !postac(t)).sort().map(t => (kategoria(t), t));
function pokazKategorie() {
  ekran("Przedmioty", el("div", { className: "siatka" }, ...inneKategorie().map(t =>
    el("button", { textContent: TYPY[t].zakladka, className: t === stan.el ? "on" : "", onclick: () => pokazModele("", t) }))));
}
async function przejdz(typ) { // zakładka w menu: przedmiot otwiera się po wybraniu modelu
  if (postac(typ) || otwarte[typ]) { przelacz(typ); pokazMenu(); } else pokazModele("", typ);
}

async function doTekstury(typ, id) { // otwarta tekstura musi pasować do wybranego modelu
  await zapewnijModel(typ, id);
  stan.ksztalt[typ] = id;
  const stara = otwarte[typ];
  if (!wlasneSkorki(typ) || stara && rodzina(stara) === id) return;
  const pusta = stara && !stara.sciezka && !niepusta(stara) && !maUwagi(stara);
  const lista = (await wszystkie()).filter(d => d.typ === typ && !d.usuniety && rodzina(d) === id);
  otwarte[typ] = lista[0] || await nowyZapisany(typ);
  if (pusta) await skasuj(stara.id);
  zapamietaj(otwarte[typ]);
  delete kamera[typ];
  cofnij = []; ponow = [];
}
async function zSieci(f) { // pobieranie na żądanie może się nie udać: mówimy dlaczego
  komunikat("Pobieram…", 20000);
  try { await f(); $("#komunikat").style.display = "none"; return true; }
  catch (e) { komunikat("Nie pobrano: " + (e instanceof TypeError ? "brak internetu" : e.message), 6000); return false; }
}
async function zwolnijModel(typ, id) { // tylko z urządzenia; skórki, które są w repo, też się zwalniają
  if (postac(typ) && modeleTypu(typ).length < 2) return komunikat("To ostatni pobrany model tego rodzaju, zostaje.");
  usunModel(`${typ}-${id}`);
  if (baza) await prosba(magazynModeli("readwrite").delete(`modele/${TYPY[typ].folder}/${id}.json`));
  if (modeleTypu(typ).length) { if (stan.ksztalt[typ] === id) await doTekstury(typ, modeleTypu(typ)[0].id); }
  else { delete otwarte[typ]; if (stan.el === typ) stan.el = "glowa"; }
  if (wlasneSkorki(typ)) for (const d of await wszystkie()) if (d.typ === typ && rodzina(d) === id && d.sciezka && !d.brudny && !maUwagi(d) && d.id !== otwarte[typ]?.id) await skasuj(d.id);
}
// obrazek modelu pobiera się dopiero, gdy jego kafel jest na ekranie, i zostaje w urządzeniu (kilka KB)
function obrazek(sha) {
  const img = el("img", { alt: "" }), klucz = "malarnia-mini-" + sha;
  if (!sha) return "";
  const mam = localStorage.getItem(klucz);
  if (mam) { img.src = mam; return img; }
  new IntersectionObserver(async (wpisy, o) => {
    if (!wpisy[0].isIntersecting) return;
    o.disconnect();
    try {
      img.src = "data:image/png;base64," + (await github("git/blobs/" + sha)).content.replace(/\s/g, "");
      localStorage.setItem(klucz, img.src);
    } catch (e) { /* bez internetu albo pełna pamięć: zostaje sama nazwa */ }
  }).observe(img);
  return img;
}
// podglad: wybór części tylko do oglądania, malujesz dalej to samo
function pokazModele(szukaj = "", typ = stan.el, podglad = false) {
  kategoria(typ);
  const spis = katalog().modele;
  const lista = Object.values({ ...Object.fromEntries(modeleTypu(typ).map(m => [`${typ}-${m.id}`, m])), ...spis })
    .filter(m => m.typ === typ).sort((a, b) => a.kolejnosc - b.kolejnosc);
  const kafle = el("div", { className: "siatka" });
  const wypelnij = () => kafle.replaceChildren(...lista.filter(m => m.nazwa.toLowerCase().includes(szukaj.toLowerCase())).map(m => {
    const mam = !!MODELE[`${typ}-${m.id}`];
    const wybierz = el("button", { className: m.id === model(typ)?.id ? "on" : "", onclick: async () => {
      if (!await zSieci(() => doTekstury(typ, m.id))) return;
      if (!podglad) stan.el = typ;
      $("#menu").style.display = "none"; kontrolki(); odswiez();
    } }, obrazek(spis[`${typ}-${m.id}`]?.obraz), el("b", { textContent: m.nazwa }), el("small", { textContent: mam ? "✓ w telefonie" : "⬇ do pobrania" }));
    const zwolnij = mam && (!postac(typ) || modeleTypu(typ).length > 1) ? dwaRazy(el("button", { className: "maly", textContent: "Usuń z telefonu" }), async () => {
      await zwolnijModel(typ, m.id); kontrolki(); odswiez(); pokazModele(szukaj, typ, podglad);
    }) : "";
    return el("div", { className: "kafel" }, wybierz, zwolnij);
  }));
  const pole = el("input", { type: "search", placeholder: "Szukaj modelu", value: szukaj, oninput: () => { szukaj = pole.value; wypelnij(); } });
  wypelnij();
  ekran(`Model: ${TYPY[typ].zakladka.toLowerCase()}`,
    el("p", { textContent: wlasneSkorki(typ) ? "Każdy model ma własne skórki." : "Skórka pasuje na wszystkie te kształty: tu wybierasz, na którym ją oglądasz." }),
    pole, kafle);
}
$("#miny").append(...Array.from({ length: MINY.length + 1 }, (_, i) => el("button", { onclick: () => { stan.mina = i; kontrolki(); odswiez(); } })));
$("#rzedy").append(...Array.from({ length: 32 }, (_, i) => {
  const b = el("button", { title: DANE.paleta[i * 8][3] });
  b.style.background = `linear-gradient(135deg, ${rgb(i * 8 + 6)} 33%, ${rgb(i * 8 + 4)} 33% 66%, ${rgb(i * 8 + 2)} 66%)`;
  b.onclick = () => { stan.kolor = i * 8 + (stan.kolor & 7); if (stan.narzedzie === "gumka") stan.narzedzie = "olowek"; komunikat(DANE.paleta[i * 8][3], 900); kontrolki(); };
  return b;
}));
for (const b of document.querySelectorAll("[data-n]")) b.onclick = () => { stan.narzedzie = b.dataset.n; kontrolki(); };
const przelaczniki = { bBezCienia: "bezCienia", bLustro: "lustro", bSiatka: "siatka", bSwiatlo: "swiatlo", b50: "kat50", bDodatek: "dodatek", bCialo: "cialo", bObrot: "obracaj" };
for (const [id, pole] of Object.entries(przelaczniki)) $("#" + id).onclick = () => { stan[pole] = !stan[pole]; kontrolki(); odswiez(); };
$("#bRozmiar").onclick = () => { stan.rozmiar = stan.rozmiar % 3 + 1; kontrolki(); };
$("#bPrzod").onclick = () => { stan.yaw = 0; stan.pitch = 0; stan.zoom = 1; odswiez(); };
$("#eGlowa").onclick = () => przelacz("glowa");
$("#eWlosy").onclick = () => przelacz("wlosy");
$("#eCialo").onclick = () => przelacz("cialo");
$("#bModel").onclick = () => pokazModele();
$("#bFryzura").onclick = () => pokazModele("", "wlosy", true);
$("#bSylwetka").onclick = () => pokazModele("", "cialo", true);
$("#eInne").onclick = pokazKategorie;
$("#bCofnij").onclick = () => { przywroc(cofnij, ponow); kontrolki(); };
$("#bPonow").onclick = () => { przywroc(ponow, cofnij); kontrolki(); };
$("#bUklad").onclick = () => {
  const b = document.body.classList;
  if (b.contains("tylko-model")) b.replace("tylko-model", "tylko-szablon");
  else if (b.contains("tylko-szablon")) b.remove("tylko-szablon");
  else b.add("tylko-model");
  for (const e of Object.keys(kamera)) delete kamera[e];
  odswiez();
};

/* ---------- pliki i wysyłanie ---------- */
const naB64 = bajty => { let s = ""; for (let i = 0; i < bajty.length; i += 0x8000) s += String.fromCharCode(...bajty.subarray(i, i + 0x8000)); return btoa(s); };
const zB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const slug = s => s.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "bez-nazwy";

function jakoPlik(dok) {
  const t = wym(dok), warstwy = {};
  for (const [k, w] of Object.entries(dok.warstwy)) {
    if (!w.some(v => v)) continue;
    const nazwa = k === "skora" ? "skora" : MINY[+k.slice(4) - 1];
    warstwy[nazwa] = naB64(new Uint8Array(w.buffer));
  }
  return JSON.stringify({ format: "malarnia-1", paleta: "bau256", id: dok.id, typ: dok.typ, model: rodzina(dok), nazwa: dok.nazwa, status: dok.status, w: t.w, h: t.h, warstwy }, null, 1);
}
function zPliku(tekst) {
  const d = JSON.parse(tekst);
  if (d.format !== "malarnia-1" || !NAZWA_KATEGORII.test(d.typ) || ![d.w, d.h].every(v => Number.isInteger(v) && v > 0 && v <= 256)) throw new Error("to nie jest plik Malarni");
  const t = postac(d.typ) ? kategoria(d.typ) : d;
  kategoria(d.typ);
  const dok = nowyDok(d.typ, String(d.nazwa));
  Object.assign(dok, { w: t.w, h: t.h });
  if (typeof d.id === "string") dok.id = d.id;
  if (d.status === "gotowa") dok.status = "gotowa";
  if (wlasneSkorki(d.typ) && /^[a-z0-9-]+$/.test(d.model)) dok.model = d.model;
  for (const [nazwa, b64] of Object.entries(d.warstwy)) {
    const k = nazwa === "skora" ? "skora" : "mina" + (MINY.indexOf(nazwa) + 1);
    const w = new Uint16Array(zB64(b64).buffer);
    if (k !== "mina0" && w.length === t.w * t.h && w.every(v => (v & 511) <= 256)) dok.warstwy[k] = w;
  }
  return dok;
}

const ustawienia = () => { try { return JSON.parse(localStorage.getItem("malarnia-wysylka")) || {}; } catch (e) { return {}; } };

let trwa = false, zegarSync;
let poZmianie = 60000; // tyle spokoju po ostatniej zmianie, zanim wyśle się sama
function zaplanujSync(po = poZmianie) {
  clearTimeout(zegarSync);
  zegarSync = setTimeout(() => synchronizuj(true), po);
}
addEventListener("online", () => synchronizuj(true));
document.addEventListener("visibilitychange", () => synchronizuj(true)); // wyjście z aplikacji i powrót
async function synchronizuj(cicho = false) {
  const u = ustawienia();
  if (!u.klucz || !u.imie || !u.email) {
    if (!cicho) { komunikat("Najpierw uzupełnij ustawienia."); pokazUstawienia(); }
    return;
  }
  if (trwa) { if (cicho) zaplanujSync(); return; }
  trwa = true;
  const b = $("#bSync");
  b.disabled = true; b.textContent = "⟳ …";
  try {
    let w;
    try { w = await przebieg(); }
    catch (e) { if (e.kod !== 422) throw e; w = await przebieg(); } // ktoś wysłał w tym samym czasie: jeszcze raz
    if (uruchomiona) await dopilnujOtwartych(); else if (saModele()) await uruchom();
    else if (!cicho) komunikat("W repo nie ma jeszcze kompletu modeli.", 7000);
    if (uruchomiona && (!cicho || w.uwagi || jestNowsza() || w.modele || w.pobrane || w.konflikty || w.wyslane))
      komunikat(jestNowsza() ? "Jest nowa wersja Malarni. Poproś o nią w studiu." : w.uwagi ? `Nowe uwagi: ${w.uwagi}. Zobacz w menu.` : w.modele ? `Nowe modele: ${w.modele}. Zobacz przycisk z nazwą modelu.` : w.konflikty ? `Zmienione w dwóch miejscach: ${w.konflikty}. Zostały obie wersje.` : `Zsynchronizowane. Pobrane: ${w.pobrane}, wysłane: ${w.wyslane}.`, w.konflikty ? 8000 : 3500);
  } catch (e) {
    if (e instanceof TypeError) zaplanujSync(); // brak internetu: spróbuje znowu
    if (!cicho) komunikat("Nie zsynchronizowano: " + (e instanceof TypeError ? "brak internetu" : e.message) + ". Praca jest zapisana w telefonie.", 7000);
  } finally { trwa = false; b.disabled = false; b.textContent = "⟳ Sync"; if (uruchomiona) { kontrolki(); odswiez(); } }
}
$("#bSync").onclick = () => synchronizuj();

async function dopilnujOtwartych() { // po synchronizacji otwarta tekstura albo jej model mogły się zmienić lub zniknąć
  for (const typ of Object.keys(otwarte)) {
    if (!wlasneSkorki(typ) || MODELE[`${typ}-${rodzina(otwarte[typ])}`]) continue;
    if (modeleTypu(typ).length) await doTekstury(typ, modeleTypu(typ)[0].id);
    else { delete otwarte[typ]; if (stan.el === typ) stan.el = "glowa"; }
  }
  const lista = await wszystkie();
  for (const typ of Object.keys(otwarte)) {
    const d = lista.find(x => x.id === otwarte[typ].id && !x.usuniety);
    if (d === undefined) otwarte[typ] = lista.find(x => x.typ === typ && !x.usuniety && (!wlasneSkorki(typ) || rodzina(x) === stan.ksztalt[typ])) || await nowyZapisany(typ);
    else if (d.sha !== otwarte[typ].sha && !d.brudny) { // przyszła inna treść
      Object.assign(otwarte[typ], d);
      cofnij = cofnij.filter(w => w.el !== typ); ponow = ponow.filter(w => w.el !== typ);
    }
  }
}
async function nowyZapisany(typ, nazwa) {
  const d = nowyDok(typ, nazwa || (wlasneSkorki(typ) ? model(typ).nazwa : TYPY[typ].nazwa) + " 1");
  if (wlasneSkorki(typ)) d.model = model(typ).id;
  Object.assign(d, wym(postac(typ) ? d : { typ, ...model(typ) }));
  await utrwal(d);
  return d;
}

/* ---------- uwagi i starsze wersje ---------- */
const jestNowsza = () => katalog().wersja > DANE.wersja;
const listaUwag = d => [...d.uwagi || [], ...d.noweUwagi || []].filter(u => !d.zalatwione?.includes(u.id));
async function zapiszUwagi(dok) {
  await utrwal(dok);
  zaplanujSync(3000);
  kontrolki();
  pokazUwagi(dok);
}
function pokazUwagi(dok) {
  const pole = el("textarea", { placeholder: "Co poprawić?", rows: 3 });
  ekran(`Uwagi: ${dok.nazwa}`,
    ...listaUwag(dok).map(u => el("div", { className: "uwaga" }, el("small", { textContent: `${u.kto} · ${u.kiedy}` }), el("p", { textContent: u.tekst }),
      dwaRazy(el("button", { textContent: "✓ Załatwione" }), () => { dok.zalatwione = [...dok.zalatwione || [], u.id]; zapiszUwagi(dok); }))),
    pole,
    el("div", { className: "wiersz" }, el("button", { textContent: "➕ Dodaj uwagę", onclick: () => {
      if (!pole.value.trim()) return;
      dok.noweUwagi = [...dok.noweUwagi || [], { id: nowyDok(dok.typ, "").id, kto: ustawienia().imie || "?", kiedy: new Date().toLocaleDateString("pl"), tekst: pole.value.trim() }];
      zapiszUwagi(dok);
    } })));
}
async function pokazWersje(dok) {
  let commity;
  if (!await zSieci(async () => { commity = await github(`commits?path=${encodeURIComponent(dok.sciezka)}&per_page=30`); })) return;
  ekran(`Starsze wersje: ${dok.nazwa}`,
    el("p", { textContent: "Wybrana wersja zastąpi obecny obrazek. Można cofnąć strzałką ↶." }),
    ...commity.map(c => el("div", { className: "wiersz" }, dwaRazy(el("button", { textContent: `${new Date(c.commit.author.date).toLocaleString("pl")} · ${c.commit.author.name}` }), async () => {
      let stara;
      if (!await zSieci(async () => { stara = zPliku(tekstZB64((await github(`contents/${dok.sciezka}?ref=${c.sha}`)).content)); })) return;
      const klucze = [...new Set([...Object.keys(dok.warstwy), ...Object.keys(stara.warstwy)])];
      zacznijZmiane(klucze);
      for (const k of klucze) dok.warstwy[k] = stara.warstwy[k]?.slice() || warstwa(dok, k).fill(0);
      await zapisz(dok);
      $("#menu").style.display = "none"; kontrolki(); odswiez(); komunikat("Przywrócona.");
    }))));
}

/* ---------- menu ---------- */
function zapiszPlik(dok) {
  const nazwa = `${dok.typ}-${slug(dok.nazwa)}.json`;
  if (window.Aplikacja) return window.Aplikacja.zapisz(nazwa, jakoPlik(dok)); // w aplikacji na Androida
  el("a", { href: URL.createObjectURL(new Blob([jakoPlik(dok)], { type: "application/json" })), download: nazwa }).click();
}
async function otworz(dok) {
  if (wlasneSkorki(dok.typ) && !MODELE[`${dok.typ}-${rodzina(dok)}`] && !await zSieci(() => zapewnijModel(dok.typ, rodzina(dok)))) return;
  const stara = otwarte[dok.typ];
  if (stara && stara.id !== dok.id && !stara.sciezka && !niepusta(stara) && !maUwagi(stara)) await skasuj(stara.id); // puste nie zostają na liście
  otwarte[dok.typ] = dok;
  if (wlasneSkorki(dok.typ)) { stan.ksztalt[dok.typ] = rodzina(dok); delete kamera[dok.typ]; }
  cofnij = []; ponow = [];
  zapamietaj(dok);
  stan.el = dok.typ;
  $("#menu").style.display = "none";
  kontrolki(); odswiez();
}
function dwaRazy(przycisk, f) { // działania, które coś kasują, wymagają drugiego dotknięcia
  let gotowy = false;
  przycisk.onclick = () => {
    if (gotowy) return f();
    gotowy = true; przycisk.textContent = "Na pewno?";
  };
  return przycisk;
}
function ekran(tytul, ...tresc) { // pełny ekran menu: nagłówek z powrotem i treść
  const m = $("#menu"), glowny = tytul === null;
  m.replaceChildren(el("div", { className: "naglowek" },
    el("button", { textContent: glowny ? "✕ Zamknij" : "← Wstecz", onclick: () => glowny ? m.style.display = "none" : pokazMenu() }),
    el("b", { textContent: tytul ?? "Menu" })), ...tresc);
  m.style.display = "block";
  m.scrollTop = 0;
}
const pozycja = (ikona, nazwa, opis, onclick) => el("button", { className: "pozycja", onclick },
  el("span", { textContent: ikona }), el("span", {}, el("b", { textContent: nazwa }), el("small", { textContent: opis })));

const podglad = dok => { // obrazek do przeglądania w repo, 4x większy
  const m = miniatura(dok), c = el("canvas", { width: m.width * 4, height: m.height * 4 }), x = c.getContext("2d");
  x.imageSmoothingEnabled = false;
  x.drawImage(m, 0, 0, c.width, c.height);
  return c.toDataURL("image/png").split(",")[1];
};

function miniatura(dok) { // głowa: przód twarzy; reszta: cała faktura
  const t = wym(dok), c = el("canvas", { width: dok.typ === "glowa" ? 32 : t.w, height: t.h }), x = c.getContext("2d");
  const lewo = dok.typ === "glowa" ? 32 : 0, mina = dok.warstwy.mina1;
  for (let j = 0; j < t.h; j++) for (let i = 0; i < c.width; i++) {
    const k = j * t.w + i + lewo, v = mina?.[k] || dok.warstwy.skora?.[k];
    x.fillStyle = v ? rgb((v & 511) - 1) : "#4a485c";
    x.fillRect(i, j, 1, 1);
  }
  return c;
}

// kasuje z urządzenia wszystko, co da się pobrać ponownie; otwarte i niewysłane zostaje
async function zwolnijMiejsce() {
  let skorki = 0, modele = 0;
  const otwarta = d => Object.values(otwarte).some(o => o.id === d.id);
  for (const d of await wszystkie()) if (d.sciezka && !d.brudny && !maUwagi(d) && !otwarta(d)) { await skasuj(d.id); skorki++; }
  const zostaja = await wszystkie();
  for (const m of Object.values(MODELE)) {
    const uzywany = postac(m.typ) ? model(m.typ) === m : stan.el === m.typ && model(m.typ) === m;
    if (uzywany || zostaja.some(d => d.typ === m.typ && d.brudny && niepusta(d) && rodzina(d) === m.id)) continue;
    usunModel(`${m.typ}-${m.id}`);
    if (baza) await prosba(magazynModeli("readwrite").delete(`modele/${TYPY[m.typ].folder}/${m.id}.json`));
    modele++;
  }
  for (const typ of Object.keys(otwarte)) if (!postac(typ) && !MODELE[`${typ}-${rodzina(otwarte[typ])}`]) delete otwarte[typ];
  for (const k of Object.keys(localStorage)) if (k.startsWith("malarnia-mini-")) localStorage.removeItem(k);
  pokazMenu();
  komunikat(`Usunięte z urządzenia: skórki ${skorki}, modele ${modele}. W repo wszystko zostaje.`, 6000);
}

function pokazMiny(dok, inne) {
  ekran("Weź miny z innej skórki",
    el("p", { textContent: `Zastąpią wszystkie miny w „${dok.nazwa}”. Można cofnąć strzałką ↶.` }),
    ...inne.map(d => el("div", { className: "wiersz" }, dwaRazy(el("button", { textContent: d.nazwa }), () => {
      const klucze = MINY.map((_, i) => "mina" + (i + 1));
      zacznijZmiane(klucze);
      for (const k of klucze) dok.warstwy[k] = warstwa(d, k).slice();
      zapisz(dok); $("#menu").style.display = "none"; kontrolki(); odswiez(); komunikat("Miny skopiowane.");
    }))));
}

let zegarPol;
function polaUstawien() { // wpisywane raz; zapis przy każdej zmianie, zostaje w telefonie
  const u = ustawienia(), stanZapisu = el("p");
  const opisz = () => stanZapisu.textContent = u.imie && u.email && u.klucz ? "✓ Komplet zapisany. Nie trzeba wpisywać ponownie." : "Do synchronizacji potrzebne są wszystkie trzy pola.";
  const pole = (klucz, opis, typ = "text") => {
    const i = el("input", { type: typ, placeholder: opis, value: u[klucz] || "", autocomplete: "off", autocapitalize: "off", spellcheck: false });
    const zapiszPole = () => {
      u[klucz] = klucz === "klucz" ? i.value.replace(/[^A-Za-z0-9_]/g, "") : i.value.trim(); // kopiowanie z pliku bywa ze śmieciami
      localStorage.setItem("malarnia-wysylka", JSON.stringify(u)); opisz();
    };
    // komplet danych = łączy się samo; klucz zaraz po wklejeniu, nick i e-mail po wyjściu z pola
    const polacz = () => { if (u.imie && u.email && u.klucz) synchronizuj(); };
    i.oninput = () => { zapiszPole(); if (klucz === "klucz") { clearTimeout(zegarPol); zegarPol = setTimeout(polacz, 1000); } };
    i.onchange = () => { zapiszPole(); clearTimeout(zegarPol); polacz(); };
    return el("div", {}, el("h3", { textContent: opis }), i);
  };
  opisz();
  const kod = el("textarea", { rows: 3, readOnly: true, hidden: true });
  const wklej = el("input", { placeholder: "Wklej tu kod z innego urządzenia", autocomplete: "off", autocapitalize: "off", spellcheck: false });
  wklej.oninput = () => {
    const d = zKodu(wklej.value);
    if (!d) return;
    localStorage.setItem("malarnia-wysylka", JSON.stringify(d));
    pokazUstawienia(); komunikat("Ustawienia wczytane.");
  };
  const przenies = [el("h3", { textContent: "Przenoszenie na inne urządzenie" }),
    el("div", { className: "wiersz" }, el("button", { textContent: "Kopiuj ustawienia", onclick: () => {
      if (!(u.imie && u.email && u.klucz)) return komunikat("Najpierw uzupełnij wszystkie trzy pola.");
      kod.value = jakoKod(u); kod.hidden = false; kod.select();
      komunikat(document.execCommand("copy") ? "Skopiowane. To jest jak hasło: nie wysyłaj nikomu." : "Zaznacz kod i skopiuj.", 6000);
    } })), kod, wklej];
  return [pole("imie", "Nick autorki"), pole("email", "E-mail autorki", "email"), pole("klucz", "Klucz dostępu", "password"), el("h3"), stanZapisu, ...przenies];
}
const jakoKod = u => "MAL1." + naB64(new TextEncoder().encode(JSON.stringify([u.imie, u.email, u.klucz])));
function zKodu(tekst) {
  try {
    const [, b64] = tekst.trim().match(/^MAL1\.([A-Za-z0-9+/=]+)$/), [imie, email, klucz] = JSON.parse(new TextDecoder().decode(zB64(b64)));
    return [imie, email, klucz].every(x => typeof x === "string" && x) ? { imie, email, klucz } : null;
  } catch (e) { return null; }
}
const pokazUstawienia = () => uruchomiona ? ekran("Ustawienia synchronizacji", ...polaUstawien()) : pokazStart();
function pokazStart() { // bez modeli nie ma na czym malować
  const m = $("#menu");
  m.replaceChildren(el("div", { className: "naglowek" }, el("b", { textContent: "Pierwsze uruchomienie" })),
    el("p", { textContent: "Modele przychodzą z repo. Uzupełnij raz ustawienia i pobierz je; potem działają też bez internetu." }),
    ...polaUstawien(), el("div", { className: "wiersz" }, el("button", { textContent: "⟳ Połącz i pobierz modele", onclick: () => synchronizuj() })));
  m.style.display = "block";
}
let filtr = "wszystkie";
const znaczek = d => d.sciezka && !d.brudny ? "✓ w repo" : niepusta(d) ? "↑ czeka na synchronizację" : "pusta";

async function pokazMenu() {
  const t = TYPY[stan.el], dok = otwarte[stan.el], caly = (await wszystkie()).filter(d => !d.usuniety);
  const lista = caly.filter(d => d.typ === stan.el && (!wlasneSkorki(stan.el) || rodzina(d) === model(stan.el).id));
  const nazwa = el("input", { value: dok.nazwa });
  nazwa.onchange = async () => { dok.nazwa = nazwa.value.trim() || dok.nazwa; await zapisz(dok); kontrolki(); pokazMenu(); };
  const plik = el("input", { type: "file", accept: ".json,application/json", hidden: true });
  plik.onchange = async () => {
    try {
      const d = zPliku(await plik.files[0].text());
      d.id = nowyDok(d.typ, "").id; // wczytany plik to zawsze osobna tekstura
      await zapisz(d); otworz(d);
    } catch (e) { komunikat("Nie wczytano: " + e.message); }
  };
  const u = ustawienia(), inne = lista.filter(d => d.id !== dok.id);
  const folder = `${t.folder}/${wlasneSkorki(stan.el) ? model(stan.el).id : "kulka"}/`;
  const sciagniete = new Set((await wszystkie()).map(d => d.sciezka));
  const wRepo = filtr === "wszystkie" ? Object.keys(katalog().tekstury).filter(p => p.startsWith(folder) && !sciagniete.has(p)).sort() : [];
  const zwolnij = d => d.sciezka && !d.brudny && !maUwagi(d) ? dwaRazy(el("button", { className: "maly", textContent: "Z telefonu" }), async () => { await skasuj(d.id); pokazMenu(); }) : "";
  const zakladka = (tekst, on, f) => el("button", { textContent: tekst, className: on ? "on" : "", onclick: f });
  const usun = d => dwaRazy(el("button", { textContent: "Usuń" }), async () => {
    if (d.sciezka) await zapisz(Object.assign(d, { usuniety: true })); else await skasuj(d.id);
    pokazMenu();
  });
  ekran(null,
    jestNowsza() ? el("p", { className: "uwaga", textContent: "Jest nowa wersja Malarni. Poproś o nią w studiu." }) : "",
    el("div", { className: "wiersz zakladki" }, ...[...ELEMENTY, ...inneKategorie()].map(typ => zakladka(TYPY[typ].zakladka, stan.el === typ, () => przejdz(typ)))),
    el("div", { className: "wiersz zakladki" }, ...["wszystkie", "robocza", "gotowa"].map(f => zakladka({ wszystkie: "Wszystkie", robocza: "Robocze", gotowa: "Gotowe" }[f], filtr === f, () => { filtr = f; pokazMenu(); }))),
    el("div", { className: "wiersz" }, el("button", { textContent: `Model: ${model(stan.el).nazwa} ▾`, onclick: () => pokazModele() })),
    ...lista.filter(d => filtr === "wszystkie" || d.status === filtr).map(d => el("div", { className: "wiersz" },
      el("button", { className: "tekstura" + (d.id === dok.id ? " on" : ""), onclick: () => otworz(d) }, miniatura(d),
        el("span", {}, el("b", { textContent: d.nazwa }), el("small", { textContent: (d.status === "gotowa" ? "gotowa · " : "robocza · ") + znaczek(d) + (listaUwag(d).length ? ` · 💬 ${listaUwag(d).length}` : "") }))),
      d.id === dok.id ? "" : zwolnij(d), d.id === dok.id ? "" : usun(d))),
    ...wRepo.map(p => el("div", { className: "wiersz" }, el("button", { className: "tekstura", onclick: async () => {
      let d;
      if (await zSieci(async () => { d = await pobierzTeksture(p); })) await otworz(d);
    } }, el("span", {}, el("b", { textContent: p.split("/")[2] }), el("small", { textContent: "⬇ w repo, dotknij, żeby pobrać" }))))),
    inne.some(d => d.sciezka && !d.brudny) ? el("p", { textContent: "„Z telefonu” zwalnia miejsce, w repo zostaje. „Usuń” przenosi do archiwum w repo." }) : "",
    el("div", { className: "wiersz" },
      el("button", { textContent: "➕ Nowa pusta", onclick: async () => otworz(await nowyZapisany(stan.el, `${wlasneSkorki(stan.el) ? model(stan.el).nazwa : t.nazwa} ${lista.length + 1}`)) }),
      el("button", { textContent: "⧉ Kopia obecnej", onclick: async () => { const k = nowyDok(stan.el, dok.nazwa + " kopia"); Object.assign(k, { model: dok.model, ...wym(dok) }); for (const [n, w] of Object.entries(dok.warstwy)) k.warstwy[n] = w.slice(); await zapisz(k); otworz(k); } })),
    el("h3", { textContent: "Obecna tekstura" }), nazwa,
    el("div", { className: "wiersz zakladki" }, ...["robocza", "gotowa"].map(s => zakladka(s === "robocza" ? "Robocza" : "✓ Gotowa", dok.status === s,
      async () => { dok.status = s; await zapisz(dok); pokazMenu(); }))),
    el("h3", { textContent: "Więcej" }),
    pozycja("💬", `Uwagi (${listaUwag(dok).length})`, listaUwag(dok).at(-1)?.tekst || "Dopisz, co poprawić", () => pokazUwagi(dok)),
    dok.sciezka ? pozycja("🕘", "Starsze wersje", "Wróć do wcześniejszego zapisu", () => pokazWersje(dok)) : "",
    stan.el === "glowa" && inne.length ? pozycja("⇄", "Weź miny z innej skórki", "Żeby nie rysować ich od nowa", () => pokazMiny(dok, inne)) : "",
    pozycja("🧹", "Zwolnij miejsce", "Usuwa z telefonu to, co już jest w repo", zwolnijMiejsce),
    pozycja("💾", "Zapisz kopię do pliku", "Dokumenty/MalarniaBAU", () => zapiszPlik(dok)),
    pozycja("📂", "Otwórz z pliku", "Wcześniej zapisana kopia", () => plik.click()), plik,
    pozycja("⚙", "Ustawienia synchronizacji", u.imie && u.email && u.klucz ? "✓ Gotowe: " + u.imie : "Nick, e-mail i klucz: wpisujesz raz", pokazUstawienia),
  );
}
$("#bMenu").onclick = $("#nazwa").onclick = pokazMenu;

addEventListener("resize", () => { for (const e of Object.keys(kamera)) delete kamera[e]; odswiez(); });
let uruchomiona = false;
const saModele = () => ELEMENTY.every(typ => modeleTypu(typ).length);
async function uruchom() { // gdy są już modele
  const zapisane = (await wszystkie()).filter(d => !d.usuniety);
  for (const typ of ELEMENTY) {
    let id = null;
    try { id = localStorage.getItem("malarnia-" + typ); } catch (e) { /* nic */ }
    const pasuje = d => d.typ === typ && (typ !== "wlosy" || MODELE["wlosy-" + rodzina(d)]);
    otwarte[typ] = zapisane.find(d => d.id === id && pasuje(d)) || zapisane.find(pasuje) || await nowyZapisany(typ);
  }
  stan.ksztalt.wlosy = rodzina(otwarte.wlosy);
  uruchomiona = true;
  $("#menu").style.display = "none";
  kontrolki();
  odswiez();
}
(async () => {
  await otworzBaze();
  if (baza) (await prosba(baza.transaction("modele").objectStore("modele").getAll())).forEach(m => dodajModel(m.dane));
  if (saModele()) await uruchom(); else pokazStart();
  navigator.storage?.persist?.();
  synchronizuj(true); // po cichu; bez internetu albo klucza nic się nie dzieje
})();
