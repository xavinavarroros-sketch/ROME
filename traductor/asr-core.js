// Reconocimiento de voz: audio 16 kHz -> texto, en español o ruso.
(function (g) {
  const SR = 16000, NFFT = 512, WIN = 400, HOP = 160, NMEL = 80, BINS = 257;
  const hann = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
  const h2m = f => f < 1000 ? f * 3 / 200 : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27);
  const m2h = m => m < 15 ? m * 200 / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15));
  const mel = (() => {
    const mx = h2m(8000), p = Array.from({ length: NMEL + 2 }, (_, i) => m2h(mx * i / (NMEL + 1))), out = [];
    for (let m = 0; m < NMEL; m++) {
      const w = new Float64Array(BINS), [a, b, c] = [p[m], p[m + 1], p[m + 2]];
      let lo = BINS, hi = 0;
      for (let k = 0; k < BINS; k++) {
        const f = k * SR / NFFT, v = Math.max(0, Math.min((f - a) / (b - a), (c - f) / (c - b)));
        if (v > 0) { w[k] = v * 2 / (c - a); lo = Math.min(lo, k); hi = k; }
      }
      out.push([lo, hi, w]);
    }
    return out;
  })();
  const cosT = new Float64Array(NFFT / 2), sinT = new Float64Array(NFFT / 2), rev = new Uint16Array(NFFT);
  for (let i = 0; i < NFFT / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / NFFT); sinT[i] = Math.sin(2 * Math.PI * i / NFFT); }
  for (let i = 0; i < NFFT; i++) { let r = 0; for (let b = 0; b < 9; b++) if (i >> b & 1) r |= 256 >> b; rev[i] = r; }
  function fft(re, im) {
    for (let i = 0; i < NFFT; i++) { const j = rev[i]; if (j > i) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
    for (let s = 2; s <= NFFT; s <<= 1) {
      const h = s >> 1, st = NFFT / s;
      for (let i = 0; i < NFFT; i += s) for (let j = 0, k = 0; j < h; j++, k += st) {
        const a = i + j, b = a + h, xr = re[b] * cosT[k] + im[b] * sinT[k], xi = im[b] * cosT[k] - re[b] * sinT[k];
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
  function features(x) {
    const T = Math.floor(x.length / HOP) + 1, F = new Float32Array(NMEL * T);
    const y = new Float32Array(x.length); y[0] = x[0];
    for (let i = 1; i < x.length; i++) y[i] = x[i] - 0.97 * x[i - 1];
    const re = new Float64Array(NFFT), im = new Float64Array(NFFT), pw = new Float64Array(BINS);
    for (let t = 0; t < T; t++) {
      re.fill(0); im.fill(0);
      const s = t * HOP - WIN / 2;
      for (let i = 0; i < WIN; i++) { const j = s + i; if (j >= 0 && j < y.length) re[i + 56] = y[j] * hann[i]; }
      fft(re, im);
      for (let k = 0; k < BINS; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
      for (let m = 0; m < NMEL; m++) {
        const [lo, hi, w] = mel[m]; let e = 0;
        for (let k = lo; k <= hi; k++) e += w[k] * pw[k];
        F[m * T + t] = Math.log(e + 5.960464477539063e-8);
      }
    }
    for (let m = 0; m < NMEL; m++) {
      let mu = 0, v = 0; const o = m * T;
      for (let t = 0; t < T; t++) mu += F[o + t]; mu /= T;
      for (let t = 0; t < T; t++) v += (F[o + t] - mu) ** 2;
      const sd = Math.sqrt(v / Math.max(1, T - 1)) + 1e-5;
      for (let t = 0; t < T; t++) F[o + t] = (F[o + t] - mu) / sd;
    }
    return { F, T };
  }
  function parseTokens(txt) {
    const a = [];
    for (const l of txt.split('\n')) { const i = l.lastIndexOf(' '); if (i > 0) a[+l.slice(i + 1)] = l.slice(0, i); }
    return a;
  }
  // Ruso: espectro al estilo Kaldi, que es con el que se entrenó ese modelo.
  const povey = Float64Array.from(hann, v => Math.pow(v, 0.85));
  const melK = (() => {
    const M = f => 1127 * Math.log(1 + f / 700), a = M(20), d = (M(7600) - a) / (NMEL + 1), out = [];
    for (let m = 0; m < NMEL; m++) {
      const w = new Float64Array(BINS), l = a + m * d; let lo = BINS, hi = 0;
      for (let k = 0; k < 256; k++) {
        const x = M(k * SR / NFFT), v = x <= l || x >= l + 2 * d ? 0 : x <= l + d ? (x - l) / d : (l + 2 * d - x) / d;
        if (v > 0) { w[k] = v; lo = Math.min(lo, k); hi = k; }
      }
      out.push([lo, hi, w]);
    }
    return out;
  })();
  function fbank(x) {
    const n = x.length, T = Math.floor((n + HOP / 2) / HOP), F = new Float32Array(T * NMEL);
    const re = new Float64Array(NFFT), im = new Float64Array(NFFT), pw = new Float64Array(BINS);
    for (let t = 0; t < T; t++) {
      re.fill(0); im.fill(0);
      const s = t * HOP + HOP / 2 - WIN / 2; let mu = 0;
      for (let i = 0; i < WIN; i++) { let j = s + i; while (j < 0 || j >= n) j = j < 0 ? -j - 1 : 2 * n - 1 - j; mu += re[i] = x[j]; }
      mu /= WIN;
      for (let i = 0; i < WIN; i++) re[i] -= mu;
      for (let i = WIN - 1; i > 0; i--) re[i] -= 0.97 * re[i - 1];
      re[0] *= 0.03;
      for (let i = 0; i < WIN; i++) re[i] *= povey[i];
      fft(re, im);
      for (let k = 0; k < BINS; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
      for (let m = 0; m < NMEL; m++) {
        const [lo, hi, w] = melK[m]; let e = 0;
        for (let k = lo; k <= hi; k++) e += w[k] * pw[k];
        F[t * NMEL + m] = Math.log(Math.max(e, 1.1920929e-7));
      }
    }
    return { F, T };
  }
  const tidy = s => s.replace(/<unk>/g, '').replace(/▁/g, ' ').replace(/\s+/g, ' ').trim();
  // conf: probabilidad media (log) de lo que ha elegido el modelo; cuanto más cerca de 0, más seguro.
  async function spanish(ort, m, audio) {
    const { F, T } = features(audio);
    const r = await m.enc.run({
      audio_signal: new ort.Tensor('float32', F, [1, NMEL, T]),
      length: new ort.Tensor('int64', BigInt64Array.from([BigInt(T)]), [1])
    });
    const [, n, V] = r.logprobs.dims, lp = r.logprobs.data, B = V - 1;
    let prev = B, score = 0, voiced = 0, out = '';
    for (let t = 0; t < n; t++) {
      const o = t * V; let b = 0;
      for (let k = 1; k < V; k++) if (lp[o + k] > lp[o + b]) b = k;
      score += lp[o + b];
      if (b !== B) voiced++;
      if (b !== prev && b !== B) out += m.tokens[b];
      prev = b;
    }
    return { text: tidy(out), conf: score / n, voiced };
  }
  // Silencios de más de 0,4 s, medidos en el propio audio (en fotogramas de 40 ms).
  function silences(a) {
    const E = [], out = []; let n = 0;
    for (let i = 0; i + 320 <= a.length; i += 320) { let e = 0; for (let j = 0; j < 320; j++) e += a[i + j] ** 2; E.push(Math.sqrt(e / 320)); }
    const th = [...E].sort((x, y) => x - y)[E.length * .9 | 0] * .08;
    E.forEach((e, i) => { if (e < th) n++; else { if (n >= 19) out.push((i - n) / 2 + 2); n = 0; } });
    return out;
  }
  const LINK = /(?:^|[▁.])(?:и|а|но|в|во|на|с|со|к|ко|по|у|о|об|от|до|из|за|для|без|или|что|как|если|когда|чтобы|потому|это|не|мой|моя|ваш|ваша|эээ?|ну)$/;
  async function russian(ort, m, audio) {
    const quiet = silences(audio);
    const { F, T } = fbank(audio), I = (a, d) => new ort.Tensor('int64', BigInt64Array.from(a.map(BigInt)), d);
    const e = await m.enc.run({ x: new ort.Tensor('float32', F, [1, T, NMEL]), x_lens: I([T], [1]) });
    const [, n, D] = e.encoder_out.dims, E = e.encoder_out.data;
    let c = [-1, 0], dec = (await m.dec.run({ y: I(c, [1, 2]) })).decoder_out, score = 0, voiced = 0, out = '', words = 0;
    for (let t = 0; t < n; t++) {
      const L = (await m.join.run({ encoder_out: new ort.Tensor('float32', E.slice(t * D, t * D + D), [1, D]), decoder_out: dec })).logit.data;
      let b = 0, z = 0; for (let k = 1; k < L.length; k++) if (L[k] > L[b]) b = k;
      for (let k = 0; k < L.length; k++) z += Math.exp(L[k] - L[b]);
      score -= Math.log(z);
      if (b !== 0) {
        // Este modelo no pone puntuación: una pausa larga entre palabras cuenta como fin de frase.
        const tk = m.tokens[b];
        if (tk[0] === '▁') {
          let gap = false; while (quiet.length && t >= quiet[0]) { quiet.shift(); gap = true; }
          if (gap && words > 2 && !LINK.test(out)) { out += '.'; words = 0; } words++;
        }
        out += tk; voiced++;
        c = [c[1], b]; dec = (await m.dec.run({ y: I(c, [1, 2]) })).decoder_out;
      }
    }
    return { text: tidy(out), conf: score / n, voiced, frames: n };
  }
  g.ASR = { SR, parseTokens, spanish, russian };
})(typeof self !== 'undefined' ? self : globalThis);
