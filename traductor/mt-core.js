// Traducción: dos modelos encadenados (idioma -> inglés -> idioma), un token cada vez.
(function (g) {
  const D = 384, NV = 32000, EOS = 0, UNK = 1;
  class Model {
    constructor(meta) {
      this.scale = Math.sqrt(D) / meta.scale; this.layers = meta.layers; this.v = meta.v;
      this.ix = new Map(); this.byte = {}; this.max = 1; this.min = 0;
      meta.v.forEach(([p, s, t], i) => {
        if (t === 6) this.byte[parseInt(p.slice(3, 5), 16)] = i;
        else if (t === 1) { this.ix.set(p, i); this.max = Math.max(this.max, p.length); this.min = Math.min(this.min, s); }
      });
    }
    async load(ort, enc, dec, opt, off) {
      // La matriz de palabras ya va dentro del decodificador, traspuesta: se saca de ahí.
      const q = new Int8Array(dec.buffer, dec.byteOffset + off, D * NV), e = this.emb = new Int8Array(D * NV);
      for (let d = 0; d < D; d++) for (let i = 0, o = d * NV; i < NV; i++) e[i * D + d] = q[o + i];
      this.ort = ort;
      this.enc = await ort.InferenceSession.create(enc, opt);
      this.dec = await ort.InferenceSession.create(dec, opt);
    }
    encode(text) {
      const s = '▁' + text.normalize('NFKC').trim().replace(/\s+/g, '▁'), n = s.length;
      const best = new Float64Array(n + 1).fill(-Infinity), from = new Int32Array(n + 1), id = new Int32Array(n + 1);
      best[0] = 0;
      for (let i = 0; i < n; i++) {
        if (best[i] === -Infinity) continue;
        for (let l = 1; l <= this.max && i + l <= n; l++) {
          const k = this.ix.get(s.substr(i, l));
          if (k !== undefined && best[i] + this.v[k][1] > best[i + l]) { best[i + l] = best[i] + this.v[k][1]; from[i + l] = i; id[i + l] = k; }
        }
        const c = s.codePointAt(i) > 0xffff ? 2 : 1;
        if (best[i] + this.min - 10 > best[i + c]) { best[i + c] = best[i] + this.min - 10; from[i + c] = i; id[i + c] = -1; }
      }
      const out = [];
      for (let e = n; e > 0; e = from[e]) {
        if (id[e] >= 0) out.unshift(id[e]);
        else out.unshift(...[...new TextEncoder().encode(s.slice(from[e], e))].map(b => this.byte[b] ?? UNK));
      }
      return [...out, EOS];
    }
    decodeText(ids) {
      let s = '', by = [];
      const fl = () => { if (by.length) { s += new TextDecoder().decode(new Uint8Array(by)); by = []; } };
      for (const i of ids) { const [p, , t] = this.v[i]; if (t === 6) by.push(parseInt(p.slice(3, 5), 16)); else { fl(); if (t === 1) s += p; } }
      fl();
      return s.replace(/▁/g, ' ').trim();
    }
    put(x, o, id, pos) {
      const h = D / 2, e = id * D;
      for (let i = 0; i < D; i++) x[o + i] = id < 0 ? 0 : this.emb[e + i] * this.scale;
      for (let i = 0; i < h; i++) { const a = pos / Math.pow(10000, i / (h)); x[o + i] += Math.sin(a); x[o + h + i] += Math.cos(a); }
    }
    async translate(text) {
      const T = (d, s) => new this.ort.Tensor('float32', d, s), ids = this.encode(text), n = ids.length, x = new Float32Array(n * D);
      ids.forEach((id, i) => this.put(x, i * D, id, i));
      const ctx = await this.enc.run({ x: T(x, [1, n, D]) }), st = {}, out = [];
      for (let l = 1; l <= this.layers; l++) st['c' + l] = T(new Float32Array(D), [1, 1, D]);
      let prev = -1;
      for (let t = 0; t < Math.min(200, n * 3 + 10); t++) {
        const y = new Float32Array(D); this.put(y, 0, prev, t);
        const r = await this.dec.run({ x: T(y, [1, 1, D]), ...ctx, ...st }), L = r.logits.data;
        let b = 0; for (let i = 1; i < NV; i++) if (i !== UNK && L[i] > L[b]) b = i;
        if (b === EOS) break;
        out.push(b); prev = b;
        for (let l = 1; l <= this.layers; l++) st['c' + l] = r['d' + l];
      }
      return this.decodeText(out);
    }
  }
  g.MTModel = Model;
})(typeof self !== 'undefined' ? self : globalThis);
