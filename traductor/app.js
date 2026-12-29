'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const CACHE = 'tr-modelos-1', FILES = self.FILES, TOTAL = FILES.reduce((a, f) => a + f.size, 0), MB = n => Math.round(n / 1e6);
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const store = { get: k => { try { return localStorage.getItem('tr-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('tr-' + k, v); } catch {} } };
let worker, state = 'idle', lock = null, turns = [], book;

/* ---------- Instalar y descargar ---------- */
const only = id => { $('#setup').hidden = !id; for (const s of ['s-install', 's-get', 's-prog']) $('#' + s).hidden = s !== id; };
const fail = t => { $('#s-err').hidden = !t; $('#s-err').textContent = t || ''; };
const url = p => new URL(p, location.href).href;
async function missing() {
  const c = await caches.open(CACHE), out = [];
  for (const f of FILES) for (const p of f.parts) if (!await c.match(url(p.path))) out.push(p);
  return out;
}
async function wake() { try { lock = await navigator.wakeLock.request('screen'); } catch {} }
async function download() {
  fail(); only('s-prog'); wake();
  try { await navigator.storage.persist(); } catch {}
  const c = await caches.open(CACHE), left = await missing();
  let got = TOTAL - left.reduce((a, p) => a + p.size, 0);
  const show = () => { $('#p-bar').value = got / TOTAL; $('#p-text').textContent = 'Descargando idiomas'; $('#p-sub').textContent = `${MB(got)} de ${MB(TOTAL)} MB. Si se corta, sigue por donde iba.`; };
  show();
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
  try { await Promise.all([0, 1, 2].map(async () => { while (left.length) await one(left.shift()); })); start(); }
  catch (e) {
    $('#size').textContent = `${MB(TOTAL - got)} MB`; only('s-get');
    fail(e.name === 'QuotaExceededError' ? 'No queda espacio en el iPhone. Libera 1 GB y vuelve a intentarlo.' : 'Se ha cortado la descarga. Comprueba el wifi y toca otra vez: sigue por donde iba.');
  }
}
async function start() {
  const crashed = store.get('loading') === '1';
  only('s-prog'); $('#p-bar').value = 0; $('#p-text').textContent = 'Preparando los idiomas';
  $('#p-sub').textContent = crashed ? 'La vez anterior no terminó. Si se vuelve a cerrar, cierra las demás apps del iPhone y ábrelo de nuevo.' : 'Tarda unos segundos cada vez que lo abres.';
  store.set('loading', '1');
  await new Promise(r => setTimeout(r, 150));
  book = await (await fetch('book.json')).json();
  worker = new Worker('worker.js'); worker.onmessage = e => on(e.data);
  worker.onerror = e => { fail('No ha arrancado: ' + (e.message || 'error del navegador')); };
  worker.postMessage({ type: 'load', files: FILES, book });
}
async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!('caches' in self) || !self.WebAssembly) { $('#setup').hidden = false; return fail('Este navegador no puede guardar los idiomas. Abre el enlace en Safari.'); }
  const left = await missing();
  if (!left.length) return start();
  $('#size').textContent = MB(left.reduce((a, p) => a + p.size, 0)) + ' MB';
  only(ios && !standalone ? 's-install' : 's-get');
}
$('#b-here').onclick = () => only('s-get');
$('#b-get').onclick = download;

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
const session = t => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch {} };

/* ---------- Micrófono ---------- */
let ctx, stream, src, node;
async function micOn() {
  session('play-and-record');
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  if (!ctx || ctx.state === 'closed') { ctx = new (self.AudioContext || self.webkitAudioContext)(); await ctx.audioWorklet.addModule('mic.js'); }
  if (ctx.state !== 'running') await ctx.resume();
  src = ctx.createMediaStreamSource(stream); node = new AudioWorkletNode(ctx, 'mic', { numberOfInputs: 1, numberOfOutputs: 1 });
  node.port.onmessage = e => { if (state === 'listen' || state === 'hear') feed(ctx.sampleRate, e.data); };
  src.connect(node); node.connect(ctx.destination);
  stream.getAudioTracks()[0].onended = () => { if (state === 'listen' || state === 'hear') stop('El micrófono se ha cortado. Toca para seguir.'); };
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
const level = v => $('#b-go').style.setProperty('--lv', v.toFixed(2));

/* ---------- Conversación ---------- */
const T = { idle: 'Toca y empieza a hablar', listen: 'Escuchando, habla en español o en ruso', hear: 'Escuchando', think: 'Traduciendo', speak: 'Hablando' };
let forced = null, gen = 0;
function set(s, t) {
  state = s; $('#state').textContent = t || (s === 'listen' && forced ? (forced === 'es' ? 'Escuchando español' : 'Escuchando ruso') : T[s]);
  const run = s !== 'idle'; $('#go-ico').setAttribute('href', run ? '#i-stop' : '#i-mic'); $('#b-go').setAttribute('aria-label', run ? 'Parar' : 'Empezar a traducir');
  for (const l of ['es', 'ru']) $('#side-' + l).classList.toggle('on', s === 'listen' && forced === l);
}
async function go() {
  const g = ++gen; if (synth) { synth.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } // desbloquea la voz con este toque
  if (!lock || lock.released) wake();
  await listen(g);
}
async function listen(g) {
  if (g !== gen) return;
  try {
    worker.postMessage({ type: 'reset', force: forced });
    set('listen', 'Abriendo el micrófono'); await micOn();
    if (g !== gen) return micOff();
    set('listen');
  } catch (e) {
    if (g !== gen) return;
    stop(e.name === 'NotAllowedError' ? 'Sin permiso de micrófono. Toca el botón y acepta.' : 'No se ha podido abrir el micrófono. Toca para reintentar.');
  }
}
function stop(t) { gen++; micOff(); if (synth) synth.cancel(); forced = null; set('idle', t); }
function put(l, text, cls = '') { const e = $('#t-' + l); e.textContent = text; e.className = 'txt ' + cls + (text.length > 90 ? ' small' : ''); e.scrollTop = 0; }
function show(t) {
  const o = t.lang === 'es' ? 'ru' : 'es'; put(t.lang, t.src); put(o, t.out);
  $('#tag-es').textContent = t.lang === 'es' ? 'Has dicho' : 'Te dicen'; $('#tag-ru').textContent = t.lang === 'ru' ? 'Вы сказали' : 'Вам говорят';
  $$('[data-redo]').forEach(b => b.hidden = t.typed || b.dataset.redo === t.lang);
}
function log() {
  $('#log').replaceChildren(...(turns.length ? turns.map(t => {
    const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span');
    li.innerHTML = `<svg><use href="#f-${t.lang}"/></svg>`; b.textContent = t.src; s.textContent = t.out; li.append(b, s); return li;
  }) : [Object.assign(document.createElement('p'), { className: 'mut', textContent: 'Aquí se guarda lo que vais diciendo hasta que cierres la app.' })]));
}
async function on(m) {
  if (m.type === 'step') { $('#p-bar').value = m.k / m.n; return; }
  if (m.type === 'ready') { store.set('loading', '0'); $('#setup').hidden = true; $('#talk').hidden = false; worker.postMessage({ type: 'pause', ms: +$('#o-pause').value }); set('idle'); return; }
  if (m.type === 'error') {
    console.error(m.during, m.message);
    if (m.during === 'load') { fail('No se han podido preparar los idiomas (' + m.message + '). Cierra otras apps y vuelve a abrirlo.'); return; }
    if (state !== 'idle') stop('Algo ha fallado. Toca para seguir.'); return;
  }
  if (state === 'idle' && !on.typing) return;
  if (m.type === 'speech') { set('hear'); return; }
  if (m.type === 'partial') { put(m.lang, m.text, 'live'); put(m.lang === 'es' ? 'ru' : 'es', ''); return; }
  if (m.type === 'thinking') { micOff(); set('think'); return; }
  if (m.type === 'nothing') { if (state !== 'idle') { if (stream) set('listen'); else listen(gen); } return; }
  if (m.type === 'done') {
    const t = { lang: m.lang, src: m.src, out: m.out, typed: on.typing }, only1 = on.typing, g = gen; on.typing = false; forced = null;
    if (m.id != null) turns[m.id] = t; else turns.push(t);
    show(t); set('speak'); micOff(); session('playback'); await speak(m.lang === 'es' ? 'ru' : 'es', t.out);
    if (g !== gen) return;
    if (only1) set('idle'); else { await new Promise(r => setTimeout(r, 150)); listen(g); }
  }
}
$('#b-go').onclick = () => {
  if (state === 'idle') go();
  else if (state === 'hear') { worker.postMessage({ type: 'end' }); }
  else stop();
};
$$('[data-force]').forEach(b => b.onclick = () => {
  if (state === 'think' || !worker) return;
  forced = forced === b.dataset.force ? null : b.dataset.force;
  if (state === 'listen' || state === 'hear') { worker.postMessage({ type: 'force', lang: forced }); if (state === 'listen') set('listen'); }
  else { if (synth) synth.cancel(); go(); }
});
$$('[data-say]').forEach(b => b.onclick = async () => {
  const l = b.dataset.say, t = turns.at(-1); if (!t || state === 'think') return;
  const was = state !== 'idle', g = ++gen; micOff(); set('speak'); session('playback');
  await speak(l, t.lang === l ? t.src : t.out); if (g !== gen) return; if (was) listen(g); else set('idle');
});
$$('[data-redo]').forEach(b => b.onclick = () => {
  if (!turns.length || state === 'think') return;
  gen++; micOff(); if (synth) synth.cancel(); set('think'); worker.postMessage({ type: 'redo', lang: b.dataset.redo, id: turns.length - 1 });
});
$$('[data-test]').forEach(b => b.onclick = () => { session('playback'); loadVoices(); speak(b.dataset.test, b.dataset.test === 'es' ? 'Hola, así sueno en español.' : 'Здравствуйте, так я говорю по-русски.'); });
const flip = f => { document.body.classList.toggle('flip', f); $('#b-rot').setAttribute('aria-pressed', f); store.set('flip', f ? 1 : 0); };
$('#b-rot').onclick = () => flip(!document.body.classList.contains('flip'));
$('#b-more').onclick = () => { if (state !== 'idle') stop(); loadVoices(); log(); $('#sheet').showModal(); };
$('#write').onsubmit = e => {
  e.preventDefault(); const t = $('#w-in').value.trim(); if (!t || !worker) return;
  $('#w-in').value = ''; $('#sheet').close(); on.typing = true; if (synth) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
  set('think'); worker.postMessage({ type: 'text', lang: /[а-яё]/i.test(t) ? 'ru' : 'es', text: t });
};
for (const k of ['pause', 'rate']) { const e = $('#o-' + k), v = store.get(k); if (v && [...e.options].some(o => o.value === v)) e.value = v; e.onchange = () => { store.set(k, e.value); if (k === 'pause' && worker) worker.postMessage({ type: 'pause', ms: +e.value }); }; }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state !== 'idle') stop('En pausa. Toca para seguir.'); } else if (!$('#s-prog').hidden) wake(); });
put('es', 'Toca el botón rojo y habla. Cuando te calles, se oirá en ruso. Después le toca a la otra persona.', 'hint');
put('ru', 'Говорите по-русски. Когда вы замолчите, перевод прозвучит по-испански.', 'hint');
flip(store.get('flip') === '1'); log(); boot();
