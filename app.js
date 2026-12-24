// Timer bez zapisywania: wklejasz listę z Notion, jedziesz, zamykasz. Nic nie zostaje.
let items = [];        // [{name, seconds}]
let idx = -1, left = 0, timer = null, running = false, prep = false;
const $ = id => document.getElementById(id);
const fmt = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

// --- parser: przyjmuje to, co wychodzi z kopiowania z Notion ---
function parseDuration(text) {
  if (!text) return null;
  text = text.trim().toLowerCase();
  let m = text.match(/^(\d+):(\d{1,2})$/);                 // 1:30
  if (m) return +m[1] * 60 + +m[2];
  m = text.match(/^(\d+(?:[.,]\d+)?)\s*(min|m)\b/);       // 1 min, 1,5 min
  if (m) return Math.round(parseFloat(m[1].replace(",", ".")) * 60);
  m = text.match(/^(\d+)\s*(sek|s)\b/);                    // 45 sek
  if (m) return +m[1];
  m = text.match(/^(\d+)$/);                               // sama liczba = sekundy
  if (m) return +m[1];
  return null;
}

function parseLine(line) {
  line = line.replace(/^[-*•]\s*/, "").replace(/^\d+[.)]\s*/, "").trim();
  if (!line || /^-+$/.test(line)) return null;
  // tabela z Notion kopiuje się jako kolumny oddzielone tabami
  const cells = line.split("\t").map(c => c.trim()).filter(Boolean);
  if (cells.length >= 2) {
    // "1 | 10 swings" (kolumna Minuta) albo "Balasana | 1 min"
    const d0 = parseDuration(cells[0]), d1 = parseDuration(cells[cells.length - 1]);
    if (d1 !== null && cells.length > 1 && isNaN(+cells[0])) return { name: cells.slice(0, -1).join(" "), seconds: d1 };
    if (d0 !== null && d0 <= 10) return { name: cells.slice(1).join(" "), seconds: 60 }; // minuta EMOM
    if (d1 !== null) return { name: cells.slice(0, -1).join(" "), seconds: d1 };
  }
  // "Balasana | 60", "Balasana — 1 min", "Balasana 1:30", "Balasana 60"
  const m = line.match(/^(.*?)[\s|—–-]+(\d+:\d{1,2}|\d+(?:[.,]\d+)?\s*(?:min|sek|s|m)?)$/i);
  if (m) {
    const d = parseDuration(m[2]);
    if (d !== null && m[1].trim()) return { name: m[1].trim(), seconds: d };
  }
  return { name: line, seconds: 60 }; // sama nazwa = minuta
}

function parseList(text, repeats) {
  const base = text.split("\n").map(parseLine).filter(Boolean)
    .filter(it => !/^(minuta|zadanie|pozycja|czas|nazwa)$/i.test(it.name));
  const out = [];
  for (let r = 0; r < Math.max(1, repeats); r++) out.push(...base.map(it => ({ ...it })));
  return out;
}

// --- dźwięk: misa tybetańska ---
let actx = null;
function bowl(vol = 0.5) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    const t = actx.currentTime;
    [[196, .9], [294, .45], [392, .3], [587, .15]].forEach(([f, a]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * a, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 4.6);
    });
  } catch (e) {}
  if (navigator.vibrate) navigator.vibrate(60);
}
function speak(text) {
  if (!$("speak").checked) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "pl-PL"; u.rate = 0.95;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) {}
}

// --- przebieg ---
function show() {
  $("now").textContent = prep ? "Przygotuj się"
    : idx < 0 ? (items.length ? "Gotowy" : "Wklej listę poniżej")
    : idx >= items.length ? "Koniec 🙏" : items[idx].name;
  $("clock").textContent = fmt(Math.max(left, 0));
  $("next").textContent = (!prep && idx >= 0 && idx + 1 < items.length) ? "Następna: " + items[idx + 1].name : "";
  $("list").innerHTML = items.map((it, i) =>
    `<li class="${i === idx ? "active" : i < idx ? "done" : ""}"><span>${it.name}</span><span>${fmt(it.seconds)}</span></li>`).join("");
}
function step() {
  if (prep) { prep = false; idx = 0; left = items[0].seconds; bowl(0.35); speak(items[0].name); show(); return; }
  idx++;
  if (idx >= items.length) { stop(); bowl(0.6); left = 0; show(); return; }
  left = items[idx].seconds; bowl(0.5); speak(items[idx].name); show();
}
function tick() { left--; if (left <= 0) step(); else show(); }
function start() {
  if (running || !items.length) return;
  bowl(0.001); // odblokuj audio na iOS
  if (idx < 0 || idx >= items.length) { prep = true; idx = -1; left = 5; }
  running = true; timer = setInterval(tick, 1000); show();
  if ("wakeLock" in navigator) navigator.wakeLock.request("screen").catch(() => {});
}
function stop() { running = false; clearInterval(timer); }

$("load").onclick = () => {
  items = parseList($("paste").value, +$("repeats").value || 1);
  stop(); idx = -1; left = 0; prep = false; show();
};
$("clear").onclick = () => { items = []; $("paste").value = ""; stop(); idx = -1; left = 0; prep = false; show(); };
$("start").onclick = start;
$("pause").onclick = stop;
$("skip").onclick = () => { if (!items.length) return; if (idx < 0) { start(); return; } left = 0; step(); };
$("reset").onclick = () => { stop(); idx = -1; left = 0; prep = false; show(); };
$("testSound").onclick = () => bowl(0.5);
show();
