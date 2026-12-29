// Arreglos de texto alrededor del traductor: muletillas, preguntas, cortesía y frases hechas.
(function (g) {
  const W = '[\\p{L}\\p{N}]', B = `(?<!${W})`, E = `(?!${W})`;
  const rx = (s, f = 'giu') => new RegExp(B + '(?:' + s + ')' + E, f);
  const cap = s => s.replace(/^([^\p{L}]*)(\p{L})/u, (_, a, b) => a + b.toUpperCase());
  const norm = s => s.toLowerCase().replace(/ё/g, 'е').normalize('NFD').replace(/[\u0300\u0301]/g, '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const clean = s => s.replace(/\s+([,.?!])/g, '$1').replace(/([,.?!])(?=[\p{L}¿¡])/gu, '$1 ').replace(/([,.])(?:\s*[,.])+/g, '$1').replace(/^[\s,.]+/, '').replace(/\s+/g, ' ').trim();
  const dedup = s => s.replace(new RegExp(`${B}(${W}{1,12})(?:[ ,]+\\1)+${E}`, 'giu'), (m, w) => /^(no|sí|si|да|нет|muy|очень)$/i.test(w) ? m : w);

  function es(s) {
    s = clean(s).replace(/¿\s+/g, '¿');
    s = s.replace(/^e[,.\s]+(?!h?i)(?=\S)/i, '');
    const full = s;
    s = s.replace(rx('eh+|ehm+|em+|mm+|hm+|um+|o sea|en plan|digamos|y tal|o algo así|ya sabes'), ' ').replace(/[,.]?\s*¿(?:sabes|no|vale|eh)\s*\?/giu, '. ');
    s = clean(s).replace(/^(?:(?:bueno|pues|a ver|mira|vale|entonces)[\s,.]+)+(?=(?:\S+\s+){2})/iu, '');
    s = clean(dedup(s)) || full;
    s = s.replace(/^([^¿?.!]{9,}?)[,\s]+(?=¿)/u, '$1. ').replace(/([^.?!¿\s])[,\s]+(?=¿)/gu, (m, a, i) => i > 9 ? a + '. ' : m);
    return s.split(/(?<=[.?!])\s+/).map(p => {
      if (/[.!]$/.test(p)) p = p.slice(0, -1);
      const q = p.replace(/[¿?]/g, '').trim();
      if (!q) return '';
      const ask = /[¿?]/.test(p) || new RegExp('^(?:(?:hola|perdone?|disculpe|por favor|y|buenos días|buenas tardes)[ ,]+)*(?:qué|cuál|cuáles|cuánto|cuánta|cuántos|cuántas|cómo|dónde|cuándo|quién|adónde|a qué|de qué|en qué|de dónde|a dónde|por qué|para qué|a cuánto|cuanto|donde está|me puede|me puedes|puede|puedes|puedo|podría|podrías|podemos|tiene|tienes|tienen|hay|se puede|sabe|sabes|habla|hablas|aceptan|es posible|está lejos|está cerca)' + E, 'iu').test(q);
      return cap(ask ? '¿' + cap(q) + '?' : q + '.');
    }).filter(Boolean).join(' ');
  }

  const RUQ = new RegExp('^(?:(?:здравствуйте|извините|простите|скажите|скажите пожалуйста|а|и|привет|пожалуйста)[ ,]+)*(?:что|кто|где|на сколько|во сколько|до скольки|цель ваш|вам на как|вам \\p{L}+ть$|вы (?:женаты|замужем|откуда|были|приехали)|у вас нет мелочи|картой или|наличными или|куда|откуда|когда|почему|зачем|сколько|как вас|как тебя|как дела|как вы|как давно|как долго|как пройти|как это|как доехать|какой|какая|какое|какие|какую|чей|можно|хотите|будете|желаете|можете|не хотите|есть ли|вам (?:нужен|нужна|нужны|нравится|помочь|с|чай|кофе)|вы (?:надолго|впервые|уже|говорите|понимаете|хотите|будете|из|один|одна|первый|здесь|готовы|знаете)|у вас есть|ты (?:говоришь|хочешь|понимаешь|из|знаешь)|тебе (?:нравится|нужен|нужна|нужно))' + E, 'iu');
  function ru(s) {
    s = clean(s); const full = s;
    s = s.replace(rx('э+|эм+|мм+|хм+|ну|как бы|типа|короче|в общем|это самое'), ' ');
    s = clean(dedup(s)) || full;
    // Sin puntuación del reconocedor: se separa el saludo y cada pregunta que empieza a mitad de frase.
    s = s.replace(/^(здравствуйте|добрый день|добрый вечер|доброе утро|привет|извините|простите|спасибо|нет|да)\s+(?=\S+\s+\S)(?!большое|вам|конечно|пожалуйста)/iu, '$1. ')
      .replace(/(\S\s+\S+)\s+(?=(?:вам нравится|вам нужен|как давно|сколько вам|как вас зовут|карты мы|картой или наличными|наличными или картой|вам нужно|меня зовут|я сейчас|повторите|хорошей поездки|хорошего дня)(?!\p{L}))/giu, '$1. ')
      .replace(/([^\s,.?!]{3,})\s+(?=(?:надо|лучше|потом|но|только|потому что|если|когда|чтобы)\s)/giu, (m, a, i, all) => all.slice(0, i).trim() || !/^(?:а|и|не|это|мне|вам|нам|тебе|очень|что|есть)$/i.test(a) ? a + ', ' : m);
    return s.split(/(?<=[.?!])\s+/).map(p => {
      const q = p.replace(/[.?!]+$/, '').trim().replace(/(москв|росси|испани|петербург|казан|сочи)(?=\p{L}*)/giu, m => cap(m.toLowerCase()));
      return q && cap(q) + (/\?$/.test(p) || RUQ.test(q) || rx('ли').test(q) ? '?' : '.');
    }).filter(Boolean).join(' ');
  }
  // Números rusos dichos con palabras -> cifras, para que precios y horas lleguen exactos.
  const NUM = {}; ('ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать'.split(' ')).forEach((w, i) => NUM[w] = i);
  Object.assign(NUM, { одна: 1, две: 2, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900 });
  const MIL = /^тысяч[аиу]?$/i;
  function digits(s) {
    const t = s.split(/(\s+)/), w = t.filter((_, i) => i % 2 === 0), out = [];
    for (let i = 0; i < w.length;) {
      let j = i, vals = [], end = '';
      while (j < w.length && !end) {
        const m = w[j].match(/^([\p{L}]+)([.,?!]*)$/u), k = m && m[1].toLowerCase();
        if (!k || !(k in NUM || MIL.test(k))) break;
        vals.push(MIL.test(k) ? 'M' : NUM[k]); end = m[2]; j++;
      }
      if (vals.length && (vals.length > 1 || vals[0] === 'M' || vals[0] > 12)) {
        const prev = (out[out.length - 1] || '').toLowerCase();
        // «veintiuna treinta» se dice en tres palabras: 20 + 1 + 30.
        const two = vals[0] === 20 && vals.length > 2 && vals[1] < 4, hour = two ? 20 + vals[1] : vals[0], rest = vals.slice(two ? 2 : 1);
        const mins = rest.reduce((a, b) => a + (b === 'M' ? 1e6 : b), 0);
        const clock = /^(в|до|с|на|к|около)$/.test(prev) && hour < 24 && rest.length > 0 && !(vals[0] === 20 && vals.length === 2 && vals[1] < 10) && mins < 60 && mins > 9 && !/^(руб|дол|евро)/i.test(w[j] || '');
        if (clock) out.push(hour + ':' + String(mins).padStart(2, '0') + end);
        else {
          // Cada cifra debe ser de un orden menor que la anterior; si no, son números sueltos («пять шесть»).
          let tot = 0, cur = 0, low = Infinity, parts = [];
          for (const v of vals) {
            if (v === 'M') { tot += (cur || 1) * 1000; cur = 0; low = Infinity; continue; }
            const ord = v >= 100 ? 100 : v >= 20 ? 10 : 1;
            if (ord >= low || (v >= 10 && v < 20 && low === 1)) { parts.push(tot + cur); tot = cur = 0; }
            cur += v; low = v >= 10 && v < 20 ? 1 : ord;
          }
          parts.push(tot + cur); out.push(parts.join(' ') + end);
        }
        i = j;
      } else { out.push(w[i]); i++; }
    }
    return out.join(' ');
  }
  // Palabras que el traductor lee mal en un viaje: se cambian por otras que entiende bien.
  const pre = {
    es: s => s.replace(rx('datáfono'), 'terminal de tarjetas').replace(rx('(?:póngame|ponme|me pones?|me da|deme|dame)'), m => /¿/.test(s) ? m : 'quiero')
      .replace(rx('me (?:lleva|puede llevar|llevas)(?= al?(?!\\p{L}))'), m => /¿/.test(s) ? m : 'lléveme').replace(rx('quería'), 'quiero').replace(/^Quería/, 'Quiero').replace(rx('cajero(?! automático)'), 'cajero automático').replace(rx('(?:un )?enchufe'), 'una toma de corriente').replace(rx('tengo fiebre'), 'tengo la temperatura alta')
      .replace(rx('lleva(?=(?: \\p{L}+)? (?:carne|cerdo|pescado|leche|huevo|gluten|alcohol|azúcar|cebolla|marisco|picante))'), 'contiene').replace(rx('(?:vengo|he venido) (?:por|de) turismo'), 'soy turista').replace(rx('típic[oa] rus[oa]'), 'de la cocina rusa').replace(rx('coger'), 'tomar').replace(rx('no me funciona(n)? (el|la) (\\p{L}+)'), (m, n, a, w) => 'mi ' + w + ' no funciona').replace(rx('móvil'), 'teléfono'),
    ru: s => digits(s.replace(rx('полторы тысячи'), 'тысяча пятьсот')).replace(rx('с вас'), 'это стоит').replace(rx('чек'), 'кассовый чек').replace(/(\p{L}+?)(ого|его) пути/giu, (m, a, b) => a + (b === 'ого' ? 'ой' : 'ей') + ' платформы').replace(rx('карт[ау] не (?:проходит|работает)'), 'банковская карта не работает').replace(/не принимаем\s+только/giu, 'не принимаем. Только').replace(rx('номер на'), 'номер в гостинице на').replace(rx('пересадка на'), 'сделайте пересадку на').replace(rx('мелочи'), 'мелких денег').replace(rx('свободных столиков нет'), 'все столы заняты').replace(rx('нет свободных столиков'), 'все столы заняты').replace(rx('подъедет'), 'приедет').replace(rx('есть температура|температура есть'), 'высокая температура').replace(rx('наличка'), 'наличные').replace(rx('загран|загранник'), 'паспорт')
  };
  const en = s => s.replace(/\b(have|had) (?:a|the) reservation\b/gi, '$1 booked a room').replace(/\breservation\b/gi, 'booking').replace(/\b(?:gas-free|ungassed|non-?gas(?:eous)?|gasless|uncarbonated|non-carbonated) water\b/gi, 'ungassed water').replace(/ungassed water bottle/gi, 'bottle of ungassed water').replace(/\bI (?:want|would like|need) the bill(?: please)?/gi, 'Bring the bill, please').replace(/\bbathroom\b/gi, 'toilet').replace(/\bcash(?:ier'?s?)? (?:check|cheque)\b/gi, 'receipt').replace(/\bcan you talk\b/gi, 'can you speak');

  const verbs = { хочешь: 'хотите', дашь: 'дадите', ешь: 'едите', отведи: 'отвезите', покажи: 'покажите', скажи: 'скажите', дай: 'дайте', помоги: 'помогите', подожди: 'подождите', возьми: 'возьмите', смотри: 'смотрите', посмотри: 'посмотрите', слушай: 'послушайте', послушай: 'послушайте', говори: 'говорите', повтори: 'повторите', напиши: 'напишите', вызови: 'вызовите', позвони: 'позвоните', принеси: 'принесите', иди: 'идите', извини: 'извините', прости: 'простите', отвези: 'отвезите', привези: 'привезите', поставь: 'поставьте', остановись: 'остановитесь', останови: 'остановите', открой: 'откройте', закрой: 'закройте', садись: 'садитесь', привет: 'здравствуйте', сделай: 'сделайте', расскажи: 'расскажите', объясни: 'объясните', дорогой: 'дорогой', твой: 'ваш', твоя: 'ваша', твоё: 'ваше', твое: 'ваше', твои: 'ваши', твоего: 'вашего', твоей: 'вашей', твою: 'вашу', твоих: 'ваших', твоим: 'вашим', твоём: 'вашем', тебя: 'вас', тебе: 'вам', тобой: 'вами', ты: 'вы' };
  const like = (a, b) => a[0] !== a[0].toLowerCase() ? cap(b) : b;
  // Con desconocidos en ruso se habla de «вы»; el modelo a veces tutea.
  function polite(s) {
    return s.replace(/(^|[^\p{L}])(ты)(\s+(?:не\s+|уже\s+)?)(\p{L}+?)(л|ла)(ся|сь)?(?!\p{L})/giu, (m, a, t, sp, r, l, refl) => a + like(t, 'вы') + sp + r + 'ли' + (refl ? 'сь' : ''))
      .replace(/\p{L}+/gu, w => {
        const k = w.toLowerCase();
        if (verbs[k]) return like(w, verbs[k]);
        if (/^(лишь|тишь|мышь|брешь|роскошь|плешь)$/.test(k)) return w;
        return w.replace(/ешься$/, 'етесь').replace(/ёшься$/, 'ётесь').replace(/ишься$/, 'итесь').replace(/ешь$/, 'ете').replace(/ёшь$/, 'ёте').replace(/ишь$/, 'ите');
      });
  }
  const tail = (s, src) => { // quita lo que el modelo añade de su cuenta
    s = s.replace(/^[\s\-–—•]+/, '').replace(/[«»"“”]/g, '').trim();
    if (/[?]$/.test(src) && !/\?/.test(s)) s = s.replace(/[.!]*$/, '?');
    return s;
  };
  function post(to, s, src) {
    s = tail(s, src);
    if (to === 'ru') return cap(polite(s.replace(/законопроект(?!\p{L}{3})/giu, m => like(m, 'счёт'))));
    s = s.replace(/\binodoro\b/gi, 'baño');
    if (/\?/.test(s) && !/¿/.test(s)) s = s.replace(/([^.?!]*)\?/, (_, a) => a.replace(/^(\s*)/, '$1¿') + '?');
    else if (/^¿/.test(s) && !/\?/.test(s)) s = /\?$/.test(src) ? s + '?' : s.slice(1);
    return s.replace(/(^|[.?!]\s+)([¿¡]?)(\p{L})/gu, (_, a, b, c) => a + b + c.toUpperCase()).replace(/([ap]\.m\.\s+)(\p{Lu})/gu, (_, a, b) => a + b.toLowerCase());
  }

  let book = { es: new Map(), ru: new Map() };
  function setBook(pairs) {
    for (const [e, r] of pairs) { const a = norm(e), b = norm(r); if (!book.es.has(a)) book.es.set(a, r); if (!book.ru.has(b)) book.ru.set(b, e); }
  }
  // Tolera un fallo pequeño del reconocedor, pero nunca cambia una negación, un número ni una palabra corta.
  const near = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q.push(Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]))); p = q; } return p[b.length]; };
  function find(from, text) {
    const k = norm(text), hit = book[from].get(k); if (hit || k.length < 14) return hit;
    const w = k.split(' '); let best, min = 3;
    for (const [c, out] of book[from]) {
      if (Math.abs(c.length - k.length) > 2) continue;
      const v = c.split(' '); if (v.length !== w.length || !v.every((x, i) => x === w[i] || (x.length > 4 && w[i].length > 4 && x.slice(0, 3) === w[i].slice(0, 3)))) continue;
      const d = near(k, c); if (d < min) { min = d; best = out; }
    }
    return best;
  }
  // El modelo pierde el hilo con frases muy largas: se parten por una coma o un enlace cerca del centro.
  function pieces(p) {
    const w = p.split(' '); if (w.length <= 24) return [p];
    let best = 0, min = Infinity;
    for (let i = 6; i < w.length - 5; i++) {
      const link = /^(?:pero|porque|así|aunque|entonces|luego|después|además|y|но|потому|поэтому|а|и|потом|если|затем)$/i.test(w[i]), comma = /,$/.test(w[i - 1]);
      if (!link && !comma) continue;
      const d = Math.abs(i - w.length / 2) - (link && comma ? 5 : comma ? 2 : 0); if (d < min) { min = d; best = i; }
    }
    if (!best) return [p];
    const a = w.slice(0, best).join(' ').replace(/,$/, ''), b = w.slice(best).join(' '), q = /\?$/.test(p);
    return [...pieces(a.replace(/^¿/, '') + '.'), ...pieces((q ? '¿'.repeat(+/^¿/.test(p)) : '') + cap(b))];
  }
  // Traduce frase a frase: lo que está en la lista de frases revisadas sale de ahí; el resto, del modelo.
  async function translate(from, text, mt, onStart = () => {}, onPart = () => {}) {
    const to = from === 'es' ? 'ru' : 'es', t = (from === 'es' ? es : ru)(text), whole = find(from, t); onStart(t);
    if (whole) { const o = cap(/[.?!]$/.test(whole) ? whole : whole + '.'); onPart(o); return { src: t, out: o, book: true }; }
    const out = { a: [], push(x) { this.a.push(x); onPart(x); } };
    for (const p of t.split(/(?<=[.?!])\s+/).flatMap(pieces)) {
      const k = find(from, p);
      if (k) { out.push(cap(/[.?!]$/.test(k) ? k : k + '.')); continue; }
      out.push(post(to, await mt('en-' + to, en(await mt(from + '-en', pre[from](p)))), p));
    }
    return { src: t, out: out.a.join(' ') };
  }
  g.Rules = { es, ru, translate, setBook, norm, polite, digits };
})(typeof self !== 'undefined' ? self : globalThis);
