'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const CACHE = 'tr-modelos-1', FILES = self.FILES, TOTAL = FILES.reduce((a, f) => a + f.size, 0), MB = n => Math.round(n / 1e6);
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const store = { get: k => { try { return localStorage.getItem('tr-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('tr-' + k, v); } catch {} } };
let worker, state = 'idle', lock = null, turns = [], book, phrases = [];

/* ---------- Instalar y descargar ---------- */
const only = id => { $('#setup').hidden = !id; for (const s of ['s-install', 's-get', 's-prog', 's-done']) $('#' + s).hidden = s !== id; if (id) requestAnimationFrame(hero); };
const fail = t => { $('#s-err').hidden = !t; $('#s-err').textContent = t || ''; };
const url = p => new URL(p, location.href).href;
async function missing() {
  const c = await caches.open(CACHE), out = [];
  for (const f of FILES) for (const p of f.parts) if (!await c.match(url(p.path))) out.push(p);
  return out;
}
async function wake() { try { lock = await navigator.wakeLock.request('screen'); } catch {} }
const CHECKS = [['mic', 'Micrófono'], ['down', 'Idiomas guardados en el iPhone'], ['app', 'Abre sin internet'], ['load', 'Traductor en marcha'], ['test', 'Prueba real en los dos idiomas'], ['voice', 'Voces en español y en ruso']];
let bad = 0, prep = false;
function drawChecks() { $('#checks').innerHTML = CHECKS.map(([k, t]) => `<li id="c-${k}"><i><svg><use href="#i-ok"/></svg></i><span>${t}<small></small></span></li>`).join(''); }
function mark(k, cls, sub = '') { const e = $('#c-' + k); if (!e) return; e.className = cls; e.querySelector('small').textContent = sub; if (cls === 'bad') bad++; }
const sub = t => $('#p-sub').textContent = t;
async function fetchAll() {
  const c = await caches.open(CACHE), left = await missing();
  let got = TOTAL - left.reduce((a, p) => a + p.size, 0);
  const show = () => { $('#p-bar').value = got / TOTAL; mark('down', 'now', `${MB(got)} de ${MB(TOTAL)} MB`); };
  if (!left.length) return; show();
  const one = async p => {
    for (let t = 0; ; t++) {
      let n = 0;
      try {
        const r = await fetch(url(p.path), { cache: 'no-store' }); if (!r.ok) throw Error('HTTP ' + r.status);
        const rd = r.body.getReader(), bits = [];
        for (;;) { const { done, value } = await rd.read(); if (done) break; bits.push(value); n += value.length; got += value.length; show(); }
        if (n !== p.size) throw Error('incompleto');
        await c.put(url(p.path), new Response(new Blob(bits), { headers: { 'Content-Type': 'application/octet-stream' } }));
        return;
      } catch (e) { got -= n; show(); if (t >= 3 || (e && e.name === 'QuotaExceededError')) throw e; await new Promise(r => setTimeout(r, 1500 * (t + 1))); }
    }
  };
  await Promise.all([0, 1, 2].map(async () => { while (left.length) await one(left.shift()); }));
}
async function shellSaved() {
  if (!('serviceWorker' in navigator)) return false;
  for (let i = 0; i < 40; i++) {
    for (const k of await caches.keys()) if (k.startsWith('tr-app-') && await (await caches.open(k)).match(url('worker.js')) && await (await caches.open(k)).match(url('./'))) { const r = await navigator.serviceWorker.getRegistration(); if (r && r.active) return true; }
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}
let onReady, onTest;
async function engine() {
  if (worker) return;
  store.set('loading', '1'); await new Promise(r => setTimeout(r, 120));
  book = await (await fetch('book.json')).json(); for (const [, l] of phrases) book.push(...l);
  await new Promise((ok, no) => {
    onReady = { ok, no };
    worker = new Worker('worker.js'); worker.onmessage = e => on(e.data); worker.onerror = e => no(Error(e.message || 'error del navegador'));
    worker.postMessage({ type: 'load', files: FILES, book });
  });
  store.set('loading', '0'); worker.postMessage({ type: 'pause', ms: +$('#o-pause').value });
}
const clip = async f => { const b = await (await fetch(f)).arrayBuffer(), i = new Int16Array(b.slice(44, b.byteLength - b.byteLength % 2)); return Float32Array.from(i, v => v / 32768); };
// Un solo botón: guarda todo, lo arranca, lo prueba y dice si está listo.
async function prepare() {
  fail(); bad = 0; prep = true; drawChecks(); only('s-prog'); $('#p-bar').hidden = false; $('#p-bar').value = 0; sub('Deja la pantalla encendida.'); wake(); unlock(); $('#p-sub').classList.remove('yes');
  try { await navigator.storage.persist(); } catch {}
  let step = 'mic';
  try {
    mark('mic', 'now', 'Acepta el permiso si te lo pide');
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); mark('mic', 'ok'); } catch { mark('mic', 'bad', 'Sin permiso: Ajustes, Apps, Safari, Micrófono'); }
    step = 'down'; mark('down', 'now'); await fetchAll(); mark('down', 'ok'); $('#p-bar').value = 1;
    step = 'app'; mark('app', 'now'); if (await shellSaved()) mark('app', 'ok'); else mark('app', 'bad', 'No se ha guardado. Cierra y abre con wifi');
    step = 'load'; mark('load', 'now', 'Tarda unos segundos'); $('#p-bar').value = 0; await engine(); mark('load', 'ok');
    step = 'test'; mark('test', 'now'); const [e, r] = await Promise.all([clip('test-es.wav'), clip('test-ru.wav')]);
    const t = await new Promise((ok, no) => { onTest = { ok, no }; worker.postMessage({ type: 'test', es: e, ru: r }); });
    if (t.ok) mark('test', 'ok'); else mark('test', 'bad', 'La traducción de prueba no ha salido bien');
    step = 'voice'; for (let i = 0; i < 10 && !(voice('es') && voice('ru')); i++) { loadVoices(); await new Promise(r => setTimeout(r, 200)); }
    if (voice('es') && voice('ru')) mark('voice', 'ok'); else mark('voice', 'bad', $('#voices').textContent);
  } catch (e) {
    prep = false; if (step !== 'down') { worker && worker.terminate(); worker = null; }
    mark(step, 'bad', step === 'down' ? (e.name === 'QuotaExceededError' ? 'No queda espacio. Libera 1 GB' : 'Se ha cortado. Comprueba el wifi') : 'Cierra otras apps e inténtalo otra vez (' + e.message + ')');
    $('#get-text').textContent = 'Toca otra vez: sigue por donde iba.'; $('#b-get').textContent = 'Seguir preparando'; $('#s-get').hidden = false; $('#p-bar').hidden = true; sub(''); return;
  }
  prep = false; $('#p-bar').hidden = true; $('#s-done').hidden = false;
  store.set('ready', bad ? '' : new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }));
  sub(bad ? 'Casi está: revisa lo marcado en rojo.' : 'Listo para el avión (versión 5). Ya funciona sin internet.'); $('#p-sub').classList.toggle('yes', !bad);
}
async function open() {
  const crashed = store.get('loading') === '1';
  drawChecks(); only('s-prog'); $('#checks').innerHTML = ''; $('#p-bar').value = 0;
  sub(crashed ? 'La vez anterior no terminó. Si se vuelve a cerrar, cierra las demás apps del iPhone.' : 'Abriendo el traductor');
  try { await engine(); enter(); } catch (e) { fail('No se ha podido abrir (' + e.message + '). Cierra otras apps y vuelve a abrirlo.'); }
}
function enter() { $('#setup').hidden = true; $('#talk').hidden = false; set('idle'); fitAll(); }
async function boot() {
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !prep && state === 'idle' && !turns.length) location.reload(); });
  }
  if (!('caches' in self) || !self.WebAssembly) { $('#setup').hidden = false; return fail('Este navegador no puede guardar los idiomas. Abre el enlace en Safari.'); }
  try { phrases = await (await fetch('phrases.json')).json(); } catch {}
  const left = await missing(), mb = MB(left.reduce((a, p) => a + p.size, 0));
  if (!left.length && store.get('ready')) return open();
  $('#get-text').innerHTML = left.length ? `Un toque y queda todo guardado y comprobado. Baja <b>${mb} MB</b> una sola vez, así que hazlo con wifi.` : 'Los idiomas ya están en tu iPhone. Un toque y se comprueba que todo funciona sin internet.';
  only(ios && !standalone && left.length ? 's-install' : 's-get');
}
$('#b-here').onclick = () => only('s-get');
$('#b-get').onclick = prepare;
$('#b-start').onclick = enter;
$('#b-hear').onclick = () => { session('playback'); speak('ru', 'Здравствуйте! Переводчик готов.'); };

/* ---------- Voz del iPhone ---------- */
const VOZ = { es: 'es-ES', ru: 'ru-RU' };
const synth = self.speechSynthesis; let voices = [];
const loadVoices = () => { voices = synth ? synth.getVoices() : []; note(); };
function voice(l) {
  const v = voices.filter(x => x.lang.replace('_', '-').toLowerCase().startsWith(l));
  const pts = x => (/premium|enhanced|mejorad|улучш/i.test(x.name + x.voiceURI) ? 8 : 0) + (/milena|m[oó]nica|marisol|jorge|yuri|katya|google/i.test(x.name) ? 4 : 0) + (x.lang.replace('_', '-') === VOZ[l] ? 2 : 0) + (x.localService ? 1 : 0) - (/eloquence|eddy|flo\b|grand|reed|rocko|sandy|shelley/i.test(x.name + x.voiceURI) ? 9 : 0);
  return v.sort((a, b) => pts(b) - pts(a))[0];
}
function note() {
  const m = ['es', 'ru'].filter(l => !voice(l));
  $('#voices').textContent = !voices.length ? 'Todavía no hay voces cargadas.' : m.length ? `Falta la voz en ${m.map(x => x === 'ru' ? 'ruso' : 'español').join(' y ')}: Ajustes del iPhone, Accesibilidad, Contenido leído, Voces.` : `Voces: ${voice('es').name} y ${voice('ru').name}.`;
}
if (synth) { loadVoices(); synth.addEventListener?.('voiceschanged', loadVoices); }
function speak(l, text) {
  return new Promise(res => {
    if (!synth || !text) return res(false);
    if (!voices.length) loadVoices();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = VOZ[l]; const v = voice(l); if (v) u.voice = v; u.rate = +$('#o-rate').value;
    let done = false; const end = ok => { if (!done) { done = true; clearTimeout(t); res(ok); } };
    // Safari a veces no avisa de que ha acabado de hablar: se da por terminado pasado un tiempo razonable.
    const t = setTimeout(() => end(false), 3500 + text.length * 130);
    u.onend = () => end(true); u.onerror = () => end(false); speak.u = u; synth.speak(u);
  });
}
// Lee frase a frase y marca en pantalla la que está sonando.
const parts = t => t.split(/(?<=[.?!…])\s+/).filter(Boolean);
async function read(l, text) {
  const id = read.id = (read.id || 0) + 1, P = parts(text), box = () => [$('#t-' + l), $('#d-big').open && $('#big-t').lang === l ? $('#big-t') : null].filter(e => e && e.textContent.replace(/\s/g, '') === text.replace(/\s/g, ''));
  for (let k = 0; k < P.length && id === read.id; k++) {
    if (P.length > 1) for (const e of box()) { e.classList.add('say'); e.querySelectorAll('i').forEach((x, n) => x.classList.toggle('cur', n === k)); const c = e.querySelector('.cur'), s = e.id === 'big-t' ? $('#big-x') : e; if (c) { const a = c.getBoundingClientRect(), b = s.getBoundingClientRect(), up = l === 'ru' && s === e && document.body.classList.contains('flip') ? -1 : 1; s.scrollBy({ top: up * (a.top + a.height / 2 - b.top - b.height / 2), behavior: calm ? 'auto' : 'smooth' }); } }
    await speak(l, P[k]);
  }
  if (id === read.id) $$('.say').forEach(e => e.classList.remove('say'));
}
const hush = () => { read.id = (read.id || 0) + 1; if (synth) synth.cancel(); $$('.say').forEach(e => e.classList.remove('say')); };
const unlock = () => { if (synth) { synth.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } }; // Safari solo deja hablar después de un toque
const session = t => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch {} };

/* ---------- Micrófono ---------- */
let ctx, stream, src, node;
async function micOn() {
  session('play-and-record');
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  if (!ctx || ctx.state === 'closed') { ctx = new (self.AudioContext || self.webkitAudioContext)(); await ctx.audioWorklet.addModule('mic.js'); }
  if (ctx.state !== 'running') await ctx.resume();
  src = ctx.createMediaStreamSource(stream); node = new AudioWorkletNode(ctx, 'mic', { numberOfInputs: 1, numberOfOutputs: 1 });
  node.port.onmessage = e => { if (performance.now() > deaf && (state === 'listen' || state === 'hear')) feed(ctx.sampleRate, e.data); };
  src.connect(node); node.connect(ctx.destination);
  stream.getAudioTracks()[0].onended = () => { if (state === 'listen' || state === 'hear') stop('El micrófono se ha cortado. Toca para seguir.'); };
}
// Pitido de «ya puedes hablar». Mientras suena no se escucha, para que no se cuele en la traducción.
let deaf = 0;
function pip() {
  if (!$('#o-pip').checked || !ctx) return;
  deaf = performance.now() + 330;
  [[784, 0], [1175, .1]].forEach(([f, at]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + .02 + at; o.frequency.value = f; o.type = 'triangle';
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .13);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .14);
  });
}
function micOff() {
  // En iPhone, con el micrófono abierto la voz suena muy baja: se cierra mientras habla.
  if (node) { node.port.onmessage = null; node.disconnect(); node = null; }
  if (src) { src.disconnect(); src = null; }
  if (stream) { stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; }
  level(0);
}
function feed(rate, data) {
  let s = 0; for (const v of data) s += v * v;
  level(Math.min(1, Math.sqrt(s / data.length) * 9));
  worker.postMessage({ type: 'audio', rate, data }, [data.buffer]);
}
// Ondas: siguen tu voz al escuchar y se mueven solas al traducir y al hablar.
const bars = new Float32Array(48), calm = matchMedia('(prefers-reduced-motion:reduce)').matches; let lv = 0, raf = 0, lang = 'es';
const level = v => { lv = v; if (!raf) raf = requestAnimationFrame(draw); };
function paint(c, color) {
  const d = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (!w) return;
  if (c.width !== w * d || c.height !== h * d) { c.width = w * d; c.height = h * d; }
  const x = c.getContext('2d'), n = Math.floor(w / 8), m = (n - 1) / 2; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const k = Math.min(47, Math.round(Math.abs(i - m))), a = Math.max(3, bars[k] * h * .95 * (1 - .55 * Math.abs(i - m) / m)); x.fillStyle = typeof color === 'string' ? color : color(i / (n - 1)); x.beginPath(); x.roundRect ? x.roundRect(i * 8 + 2, (h - a) / 2, 4, a, 2) : x.rect(i * 8 + 2, (h - a) / 2, 4, a); x.fill(); }
}
function draw(t) {
  raf = 0; const dark = matchMedia('(prefers-color-scheme:dark)').matches;
  let v = lv; if (state === 'think') v = .22 + .12 * Math.sin(t / 130); if (state === 'speak') v = calm ? .4 : .3 + .3 * Math.abs(Math.sin(t / 90) * Math.sin(t / 233));
  if (!draw.t || t - draw.t > 33) { bars.copyWithin(1, 0); bars[0] += (Math.min(1, v) - bars[0]) * .6; draw.t = t; }
  const blue = dark ? '#7ea6ff' : '#0b3a9e', gold = dark ? '#ffd95a' : '#f0b400';
  paint($('#wave'), state === 'speak' ? (lang === 'es' ? blue : gold) : state === 'idle' ? (dark ? '#3a3e46' : '#cfd3d9') : '#d52b1e');
  if (state !== 'idle' || bars.some(b => b > .02)) raf = requestAnimationFrame(draw);
}
function hero() { for (let i = 0; i < 48; i++) bars[i] = .25 + .6 * Math.abs(Math.sin(i * 1.3) * Math.cos(i * .37)); paint($('#hero-wave'), p => p < .5 ? '#e8ab00' : '#2a5fd0'); bars.fill(0); }

/* ---------- Conversación ---------- */
const T = { idle: 'Toca y empieza a hablar', listen: 'Ya podéis hablar, español o ruso', hear: 'Escuchando. Toca al acabar', think: 'Traduciendo', speak: 'Hablando. Toca para responder ya' };
let forced = null, gen = 0;
function set(s, t) {
  state = s; document.body.classList.toggle('run', s !== 'idle'); if (!raf) raf = requestAnimationFrame(draw); $('#state').textContent = t || (s === 'listen' && forced ? (forced === 'es' ? 'Escuchando español' : 'Escuchando ruso') : T[s]);
  const run = s !== 'idle'; $('#go-ico').setAttribute('href', s === 'hear' ? '#i-ok' : s === 'think' || s === 'listen' ? '#i-stop' : '#i-mic'); $('#b-go').setAttribute('aria-label', s === 'hear' ? 'He acabado, traducir' : s === 'speak' ? 'Responder ya' : run ? 'Parar' : 'Empezar a traducir');
  for (const l of ['es', 'ru']) $('#side-' + l).classList.toggle('on', (s === 'listen' || s === 'hear') && forced === l);
}
async function go() {
  const g = ++gen; unlock();
  if (!lock || lock.released) wake();
  await listen(g);
}
async function listen(g) {
  if (g !== gen) return;
  try {
    worker.postMessage({ type: 'reset', force: forced });
    set('listen', 'Abriendo el micrófono'); await micOn();
    if (g !== gen) return micOff();
    set('listen'); pip(); turn();
  } catch (e) {
    if (g !== gen) return;
    stop(e.name === 'NotAllowedError' ? 'Sin permiso de micrófono. Toca el botón y acepta.' : 'No se ha podido abrir el micrófono. Toca para reintentar.');
  }
}
// Avisa en pantalla a quien le toca: después de hablar uno, se invita al otro en su idioma.
function turn() {
  const l = forced || (turns.length ? (turns.at(-1).lang === 'es' ? 'ru' : 'es') : null);
  $('#tag-es').textContent = l === 'es' ? 'Ya puedes hablar' : ''; $('#tag-ru').textContent = l === 'ru' ? 'Говорите' : '';
  for (const x of ['es', 'ru']) $('#tag-' + x).classList.toggle('yes', l === x);
}
function stop(t) { gen++; micOff(); hush(); forced = null; set('idle', t); }
function fit(e, max, min) { let s = max; e.style.fontSize = s + 'px'; while (s > min && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) e.style.fontSize = (s -= 2) + 'px'; }
const fitAll = () => { for (const l of ['es', 'ru']) { const e = $('#t-' + l); fit(e, e.classList.contains('hint') ? 21 : 46, low(e)); } if (!raf) raf = requestAnimationFrame(draw); };
const LONG = 95, low = e => e.classList.contains('hint') ? 17 : e.classList.contains('long') ? +$('#o-size').value : 24;
const lines = (e, text) => e.replaceChildren(...parts(text).flatMap((p, k) => { const i = document.createElement('i'); i.textContent = p; return k ? [' ', i] : [i]; }));
function put(l, text, cls = 'new') {
  const e = $('#t-' + l), s = document.createElement('span'); lines(s, text); e.replaceChildren(s); e.className = 'txt ' + cls + (text.length > LONG && cls !== 'hint' ? ' long' : '');
  fit(e, cls === 'hint' ? 21 : 46, low(e)); e.scrollTop = cls === 'live' ? e.scrollHeight : 0; // mientras se habla se ve siempre lo último
}
// En lo largo, el lado que hay que leer ocupa más pantalla.
const focus = (l, n) => { $('#talk').dataset.focus = n > LONG ? l : ''; };
addEventListener('resize', fitAll); document.fonts?.ready.then(() => { fitAll(); if (!$('#setup').hidden) hero(); });
function show(t) {
  const o = t.lang === 'es' ? 'ru' : 'es'; document.body.classList.remove('empty'); focus(o, t.out.length); put(t.lang, t.src); put(o, t.out);
  $('#tag-es').textContent = t.lang === 'es' ? 'Has dicho' : 'Te dicen'; $('#tag-ru').textContent = t.lang === 'ru' ? 'Вы сказали' : 'Вам говорят';
  for (const x of ['es', 'ru']) $('#tag-' + x).classList.remove('yes');
  $$('[data-redo]').forEach(b => b.hidden = t.typed || b.dataset.redo === t.lang);
}
function log() {
  $('#log').replaceChildren(...(turns.length ? turns.map(t => {
    const li = document.createElement('li'), w = document.createElement('button'), b = document.createElement('b'), s = document.createElement('span');
    w.onclick = () => big(t.lang === 'es' ? 'ru' : 'es', t.out); w.innerHTML = `<svg><use href="#f-${t.lang}"/></svg>`; b.textContent = t.src; s.textContent = t.out; w.append(b, s); li.append(w); return li;
  }) : [Object.assign(document.createElement('p'), { className: 'mut', textContent: 'Aquí sale lo que vais diciendo, hasta que cierres la app.' })]));
}
async function on(m) {
  if (m.type === 'step') { $('#p-bar').value = m.k / m.n; return; }
  if (m.type === 'tested') { onTest.ok(m); return; }
  if (m.type === 'ready') { onReady.ok(); return; }
  if (m.type === 'error') {
    console.error(m.during, m.message);
    if (m.during === 'load') { onReady.no(Error(m.message)); return; }
    if (m.during === 'test') { onTest.no(Error(m.message)); return; }
    if (state !== 'idle') stop('Algo ha fallado. Toca para seguir.'); return;
  }
  if (state === 'idle' && !on.typing) return;
  if (m.type === 'speech') { set('hear'); on.fresh = true; return; }
  if (m.type === 'live') { if (state === 'hear' || state === 'think') put(m.lang === 'es' ? 'ru' : 'es', m.out, 'live'); return; }
  if (m.type === 'start') { on.out = []; focus(m.lang === 'es' ? 'ru' : 'es', m.src.length); put(m.lang, m.src); put(m.lang === 'es' ? 'ru' : 'es', ''); on.to = m.lang === 'es' ? 'ru' : 'es'; return; }
  if (m.type === 'part') { on.out.push(m.out); put(on.to, on.out.join(' '), 'live'); return; }
  if (m.type === 'partial') {
    // Mientras alguien habla: a un lado lo que dice y al otro la traducción, que va llegando.
    if (on.fresh || on.from !== m.lang) { focus('', 0); put(m.lang === 'es' ? 'ru' : 'es', ''); on.fresh = false; on.from = m.lang; }
    put(m.lang, m.text, 'live'); return;
  }
  if (m.type === 'thinking') { micOff(); set('think'); return; }
  if (m.type === 'nothing') { if (state !== 'idle') { if (stream) set('listen'); else listen(gen); } return; }
  if (m.type === 'done') {
    const t = { lang: m.lang, src: m.src, out: m.out, typed: on.typing }, g = gen; on.typing = false; forced = null;
    if (m.id != null) turns[m.id] = t; else turns.push(t);
    lang = m.lang; show(t); set('speak'); micOff(); session('playback'); await read(m.lang === 'es' ? 'ru' : 'es', t.out);
    if (g !== gen) return;
    { await new Promise(r => setTimeout(r, 60)); listen(g); }
  }
}
$('#b-go').onclick = () => {
  if (state === 'idle') go();
  else if (state === 'hear') { worker.postMessage({ type: 'end' }); }
  else if (state === 'speak') { hush(); micOff(); go(); } // cortar la voz y contestar
  else stop();
};
$$('[data-force]').forEach(b => b.onclick = () => {
  if (state === 'think' || !worker) return;
  forced = forced === b.dataset.force ? null : b.dataset.force;
  if (state === 'listen' || state === 'hear') { worker.postMessage({ type: 'force', lang: forced }); if (state === 'listen') set('listen'); }
  else { hush(); go(); }
});
$$('[data-say]').forEach(b => b.onclick = async () => {
  hush(); const l = b.dataset.say, t = turns.at(-1); if (!t || state === 'think') return;
  const was = state !== 'idle', g = ++gen; micOff(); lang = l === 'ru' ? 'es' : 'ru'; set('speak'); session('playback');
  await read(l, t.lang === l ? t.src : t.out); if (g !== gen) return; if (was) listen(g); else set('idle');
});
$$('[data-redo]').forEach(b => b.onclick = () => {
  if (!turns.length || state === 'think') return;
  gen++; micOff(); hush(); set('think'); worker.postMessage({ type: 'redo', lang: b.dataset.redo, id: turns.length - 1 });
});
$$('[data-test]').forEach(b => b.onclick = () => { session('playback'); loadVoices(); speak(b.dataset.test, b.dataset.test === 'es' ? 'Hola, así sueno en español.' : 'Здравствуйте, так я говорю по-русски.'); });
const flip = f => { document.body.classList.toggle('flip', f); $('#b-rot').setAttribute('aria-pressed', f); store.set('flip', f ? 1 : 0); };
$('#b-rot').onclick = () => flip(!document.body.classList.contains('flip'));
const sheet = (id, f) => () => { if (state !== 'idle') stop(); f(); $(id).showModal(); };
$('#b-more').onclick = sheet('#sheet', () => { loadVoices(); $('#fly').textContent = store.get('ready') ? 'Listo sin internet, comprobado el ' + store.get('ready') : 'Sin comprobar todavía'; });
$('#b-log').onclick = sheet('#d-log', log);
let cat = 0;
function drawPhr() {
  $('#cats').replaceChildren(...phrases.map(([n], i) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === cat); b.onclick = () => { cat = i; drawPhr(); }; return b; }));
  $('#phr').replaceChildren(...(phrases[cat] || [0, []])[1].map(([e, r]) => {
    const li = document.createElement('li'), b = document.createElement('button'), x = document.createElement('b'), y = document.createElement('span'); x.textContent = e; y.textContent = r; y.lang = 'ru'; b.append(x, y); li.append(b);
    b.onclick = async () => { $('#d-phr').close(); const t = { lang: 'es', src: e, out: r, typed: true }, g = ++gen; turns.push(t); lang = 'es'; show(t); set('speak'); session('playback'); await read('ru', r); worker.postMessage({ type: 'prev', lang: 'es' }); if (g === gen) listen(g); };
    return li;
  }));
}
$('#b-phr').onclick = sheet('#d-phr', drawPhr);
$('#b-again').onclick = () => { $('#sheet').close(); $('#talk').hidden = true; prepare(); };
// Tocar el texto lo pone a pantalla completa, para enseñárselo a alguien en un sitio con ruido.
$$('[data-big]').forEach(b => b.onclick = () => { const l = b.dataset.big, t = turns.at(-1); if (!t || $('#t-' + l).classList.contains('live')) return; big(l, t.lang === l ? t.src : t.out); });
function big(l, text) {
  const d = $('#d-big'); d.className = l; lines($('#big-t'), text); $('#big-t').lang = l; $('#big-x').className = text.length > LONG ? 'long' : '';
  $('#big-say span').textContent = l === 'ru' ? 'Повторить' : 'Repetir'; $('#big-close').textContent = l === 'ru' ? 'Закрыть' : 'Cerrar';
  if (!d.open) d.showModal(); fit($('#big-x'), 92, Math.max(32, +$('#o-size').value)); $('#big-x').scrollTop = 0;
}
$('#big-close').onclick = () => $('#d-big').close();
$('#big-say').onclick = async () => {
  if (state === 'think') return;
  const was = state !== 'idle', g = ++gen, l = $('#big-t').lang; hush(); micOff(); lang = l === 'ru' ? 'es' : 'ru'; set('speak'); session('playback');
  await read(l, $('#big-t').textContent); if (g !== gen) return; if (was) listen(g); else set('idle');
};
$('#write').onsubmit = e => {
  e.preventDefault(); const t = $('#w-in').value.trim(); if (!t || !worker) return;
  $('#w-in').value = ''; $('#sheet').close(); on.typing = true; unlock();
  set('think'); worker.postMessage({ type: 'text', lang: /[а-яё]/i.test(t) ? 'ru' : 'es', text: t });
};
$('#o-pip').checked = store.get('pip') !== '0'; $('#o-pip').onchange = e => store.set('pip', e.target.checked ? 1 : 0);
for (const k of ['pause', 'rate', 'size']) { const e = $('#o-' + k), v = store.get(k); if (v && [...e.options].some(o => o.value === v)) e.value = v; e.onchange = () => { store.set(k, e.value); if (k === 'pause' && worker) worker.postMessage({ type: 'pause', ms: +e.value }); if (k === 'size') fitAll(); }; }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state !== 'idle') stop('En pausa. Toca para seguir.'); } else if (prep) wake(); });
document.body.classList.add('empty');
put('es', 'Toca el botón rojo y habla. Cuando te calles, se oirá en ruso. Después le toca a la otra persona.', 'hint');
put('ru', 'Говорите по-русски. Когда вы замолчите, перевод прозвучит по-испански.', 'hint');
flip(store.get('flip') === '1'); log(); boot();
