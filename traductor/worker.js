// Todo el trabajo pesado: escuchar, reconocer y traducir. No sale nada del teléfono.
importScripts('ort.wasm.min.js', 'asr-core.js', 'mt-core.js', 'rules.js');
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('./', self.location).href; ort.env.logLevel = 'error';
const CACHE = 'tr-modelos-1', opt = { executionProviders: ['wasm'] };
let es, ru, vad, MT = {}, ready = false;
const say = (type, d = {}) => postMessage({ type, ...d });

async function file(f) {
  const c = await caches.open(CACHE), out = new Uint8Array(f.size); let o = 0;
  for (const p of f.parts) {
    const r = await c.match(new URL(p.path, self.location).href); if (!r) throw Error('Falta ' + p.path);
    const b = new Uint8Array(await r.arrayBuffer()); out.set(b, o); o += b.length;
  }
  if (o !== f.size) throw Error('Archivo incompleto: ' + f.name);
  return out;
}
async function load(list, book) {
  const F = Object.fromEntries(list.map(f => [f.name, f])), S = async n => ort.InferenceSession.create(await file(F[n]), opt);
  const txt = async n => new TextDecoder().decode(await file(F[n]));
  let k = 0; const step = () => say('step', { k: ++k, n: 7 });
  Rules.setBook(book);
  es = { enc: await S('es.onnx'), tokens: ASR.parseTokens(await txt('es.tokens')) }; step();
  ru = { enc: await S('ru.enc'), dec: await S('ru.dec'), join: await S('ru.join'), tokens: ASR.parseTokens(await txt('ru.tokens')) }; step();
  for (const p of ['es-en', 'en-ru', 'ru-en', 'en-es']) {
    const meta = JSON.parse(await txt(p + '.json')); MT[p] = new MTModel(meta);
    await MT[p].load(ort, await file(F[p + '.enc']), await file(F[p + '.dec']), opt, meta.emb); step();
  }
  vad = await S('vad'); step(); resetVad(); ready = true; say('ready');
}

// --- Audio: del ritmo del micrófono a 16 kHz
let rs = null;
function resampler(rate) {
  const R = rate / 16000, H = Math.ceil(16 * Math.max(1, R)), PH = 128, fc = 0.92 / Math.max(1, R), tab = [];
  for (let p = 0; p <= PH; p++) {
    const w = new Float32Array(2 * H); let s = 0;
    for (let i = 0; i < 2 * H; i++) { const x = i - H + 1 - p / PH, a = Math.PI * x * fc; w[i] = Math.abs(x) >= H ? 0 : (x === 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos(Math.PI * x / H)); s += w[i]; }
    for (let i = 0; i < 2 * H; i++) w[i] /= s;
    tab.push(w);
  }
  let buf = new Float32Array(2 * H), pos = H;
  return x => {
    const b = new Float32Array(buf.length + x.length); b.set(buf); b.set(x, buf.length);
    const out = [];
    while (Math.floor(pos) + H < b.length) {
      const i = Math.floor(pos), w = tab[Math.round((pos - i) * PH)]; let s = 0;
      for (let k = 0; k < 2 * H; k++) s += b[i - H + 1 + k] * w[k];
      out.push(s); pos += R;
    }
    const cut = Math.max(0, Math.floor(pos) - H); buf = b.slice(cut); pos -= cut;
    return out;
  };
}

// --- Detector de voz: decide cuándo empieza y acaba cada frase
let h, c, pend = [], pre = [], seg = null, quiet = 0, voice = 0, hits = 0, lastPartial = 0, cost = 0, force = null, auto = false, chunks = [], texts = [], total = 0, fresh = 0, prev = null, endMs = 900, endNow = false;
function resetVad() { h = new Float32Array(128); c = new Float32Array(128); pend = []; pre = []; seg = null; quiet = voice = hits = 0; rs = null; endNow = false; chunks = []; texts = []; total = fresh = 0; if (auto) { force = null; auto = false; } }
async function audio(rate, data) {
  if (!ready) return;
  if (!rs || rs.rate !== rate) { rs = resampler(rate); rs.rate = rate; }
  for (const v of rs(data)) pend.push(v);
  while (pend.length >= 512) {
    const f = Float32Array.from(pend.splice(0, 512));
    const r = await vad.run({ x: new ort.Tensor('float32', f, [1, 512]), h: new ort.Tensor('float32', h, [2, 1, 64]), c: new ort.Tensor('float32', c, [2, 1, 64]) });
    h = r.new_h.data; c = r.new_c.data; const p = r.prob.data[0];
    if (!seg) {
      pre.push(f); if (pre.length > 16) pre.shift();
      hits = p > 0.5 ? hits + 1 : 0;
      if (hits >= 3) { seg = pre; pre = []; quiet = 0; voice = fresh = hits; total = seg.length; lastPartial = 0; say('speech'); }
    } else {
      seg.push(f); total++;
      if (p > 0.35) { quiet = 0; voice++; fresh++; } else quiet++;
      // Cuanto más se alarga alguien, más pausa se le deja para pensar.
      const wait = endMs * (total * 32 > 6000 ? 1.5 : 1);
      if (endNow || quiet * 32 >= wait || total * 32 > 120000) { await finish(); return; }
      if ((seg.length * 32 > 9000 && quiet * 32 >= 448) || seg.length * 32 > 19000) { await commit(); continue; }
      if (cost < 900 && quiet < 6 && (seg.length - lastPartial) * 32 > 1300 + cost) { lastPartial = seg.length; await partial(); }
    }
  }
}
// Intervención larga: se va reconociendo por trozos mientras la persona sigue hablando.
async function commit() {
  let cut = seg.length, hard = quiet * 32 < 448;
  if (hard) { // sin pausa: se corta en el punto más silencioso de los últimos tres segundos
    let min = Infinity;
    for (let i = seg.length - 95; i < seg.length - 6; i++) { let e = 0; for (const f of [seg[i], seg[i + 1]]) for (const v of f) e += v * v; if (e < min) { min = e; cut = i + 1; } }
  }
  const a = join(seg.slice(0, cut)); seg = seg.slice(cut); lastPartial = 0; fresh = hard ? 6 : 0;
  const x = await hear(a), t = x[x.lang];
  chunks.push({ a, hard });
  if (letters(t)) { texts.push(tail(t, hard)); if (!force) { force = x.lang; auto = true; } }
  say('partial', { lang: x.lang, text: texts.join(' ') });
}
function join(parts) {
  const a = new Float32Array(parts.length * 512); parts.forEach((p, i) => a.set(p, i * 512));
  let m = 0; for (const v of a) m = Math.max(m, Math.abs(v));
  const g = Math.min(20, 0.6 / (m || 1));
  for (let i = 0; i < a.length; i++) a[i] = a[i] * g + (Math.random() - 0.5) * 0.002;
  return a;
}
// ¿Español o ruso? Pesos ajustados con 180 frases de prueba; se suma quién habló antes, porque lo normal es turnarse.
const letters = t => t.replace(/[^\p{L}]/gu, '').length;
function lexical(m, t) {
  t = '▁' + t.replace(/[.,?!¿¡]/g, '').trim().toLowerCase().replace(/ /g, '▁'); const n = t.length; if (n < 2) return -4;
  const b = new Float64Array(n + 1).fill(-1e9); b[0] = 0;
  for (let i = 0; i < n; i++) for (let k = 1; k <= 16 && i + k <= n; k++) { const j = m.ix.get(t.substr(i, k)), s = j !== undefined ? m.v[j][1] : k === 1 ? -20 : -1e9; b[i + k] = Math.max(b[i + k], b[i] + s); }
  return b[n] / n;
}
function which(e, r) {
  if (force) return force;
  const a = letters(e.text), b = letters(r.text);
  if (!a !== !b) return a ? 'es' : 'ru';
  let s = 13.218 * e.conf - 45.842 * r.conf + 1.719 * (a - b) / Math.max(4, a + b) + 1.188 * lexical(MT['es-en'], e.text) - 0.135 * lexical(MT['ru-en'], r.text) + 2.356;
  if (prev) s += prev === 'es' ? -1 : 1;
  return s > 0 ? 'es' : 'ru';
}
async function hear(a) {
  const t = performance.now();
  const e = force === 'ru' ? null : await ASR.spanish(ort, es, a), r = force === 'es' ? null : await ASR.russian(ort, ru, a);
  cost = performance.now() - t;
  const lang = !e ? 'ru' : !r ? 'es' : which(e, r);
  return { lang, es: e ? e.text : '', ru: r ? r.text : '' };
}
// Prueba completa antes del avión: dos grabaciones pasan por todo el recorrido.
async function selftest(a, b) {
  const e = await ASR.spanish(ort, es, a), r = await ASR.russian(ort, ru, b), mt = (p, q) => MT[p].translate(q);
  const x = await Rules.translate('es', e.text, mt), y = await Rules.translate('ru', r.text, mt);
  say('tested', { ok: /café/i.test(e.text) && /паспорт/i.test(r.text) && /коф|латте/i.test(x.out) && /pasaporte/i.test(y.out), detail: [e.text, x.out, r.text, y.out] });
}
// Corte forzado: la frase sigue en el trozo siguiente. Corte en una pausa: ahí acaba la frase.
const tail = (t, hard) => hard ? t.replace(/[.,]+$/, '') : /[.?!,]$/.test(t) ? t : t + '.';
async function partial() { const x = await hear(join(seg)); if (x[x.lang]) say('partial', { lang: x.lang, text: [...texts, x[x.lang]].join(' ') }); }
let last = null;
async function finish() {
  const s = seg, done = texts, ch = chunks, v = voice; seg = null; pend = [];
  if (v < 6) { resetVad(); say('nothing'); return; }
  say('thinking');
  let lang = force;
  if (fresh >= 4 || !ch.length) { const a = join(s), x = await hear(a); lang = x.lang; if (letters(x[lang])) { done.push(x[lang]); ch.push({ a }); } }
  resetVad();
  if (!done.length) { say('nothing'); return; }
  last = ch; await answer(lang, done.join(' '));
}
async function answer(lang, text, id) {
  const t = performance.now();
  const r = await Rules.translate(lang, text, (p, q) => MT[p].translate(q), src => say('start', { lang, src, id }), out => say('part', { out }));
  prev = lang; force = null;
  say('done', { lang, src: r.src, out: r.out, id, ms: Math.round(performance.now() - t + cost) });
}
// Si se equivocó de idioma: vuelve a escuchar el mismo audio como si fuera el otro.
async function redo(lang, id) {
  if (!last) return say('nothing');
  const out = [];
  for (const c of last) { const t = (lang === 'es' ? await ASR.spanish(ort, es, c.a) : await ASR.russian(ort, ru, c.a)).text; if (letters(t)) out.push(tail(t, c.hard)); }
  if (!out.length) return say('nothing');
  await answer(lang, out.join(' '), id);
}

let chain = Promise.resolve(), queued = 0;
onmessage = ({ data: m }) => {
  if (m.type === 'force') { force = m.lang; return; }
  if (m.type === 'end') { endNow = !!seg; return; }
  if (m.type === 'prev') { prev = m.lang; return; }
  if (m.type === 'pause') { endMs = m.ms; return; }
  if (m.type === 'audio' && queued > 200) return;
  queued++;
  chain = chain.then(async () => {
    if (m.type === 'load') await load(m.files, m.book);
    else if (m.type === 'audio') await audio(m.rate, m.data);
    else if (m.type === 'reset') { resetVad(); force = m.force || null; }
    else if (m.type === 'text') await answer(m.lang, m.text);
    else if (m.type === 'test') await selftest(m.es, m.ru);
    else if (m.type === 'redo') await redo(m.lang, m.id);
  }).catch(e => say('error', { during: m.type, message: String(e && e.message || e) })).finally(() => queued--);
};
