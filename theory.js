// Pure music-theory + text helpers (no DOM). Also importable from Node for testing.
(function (root) {
  const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const NASH = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
  const ROMAN = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
  // Diatonic chords of a major key: [semitones above tonic, quality]  (M / m / d)
  const DIATONIC = [[0, 'M'], [2, 'm'], [4, 'm'], [5, 'M'], [7, 'M'], [9, 'm'], [11, 'd']];

  // Everything after the root letter must look like a chord suffix. This is what
  // stops lyric words ("Dad", "Bed", "Amen") from being read as chords on plain-text sites.
  const REST_OK = /^(?:maj|min|dim|aug|sus|add|alt|[mM]|°|ø|\+|-|\d+|\/\d+|[#b]|[()]|,)*$/;

  const pcOf = (letter, acc) =>
    (NOTE_PC[letter] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;

  // Map typographic variants to plain ASCII: ♯ ♭ Δ − and Chordify's sub/superscripts
  // (Fₘ⁷ -> Fm7, A♭ᵐᵃʲ⁷ -> Abmaj7, Aˢᵘˢ⁴ -> Asus4).
  const UNI = { 'Δ': 'maj' };
  [
    ['⁰¹²³⁴⁵⁶⁷⁸⁹', '0123456789'],
    ['₀₁₂₃₄₅₆₇₈₉', '0123456789'],
    ['⁺₊', '++'], ['⁻₋−', '---'], ['⁽₍', '(('], ['⁾₎', '))'],
    ['ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ', 'abcdefghijklmnoprstuvwxyz'],
    ['ₐₑₒₓₕₖₗₘₙₚₛₜ', 'aeoxhklmnpst'],
    ['♯♭', '#b']
  ].forEach(([from, to]) => [...from].forEach((ch, i) => (UNI[ch] = to[i])));
  const normalizeChordText = (s) => s.replace(/[^\x00-\x7F]/g, (ch) => (ch in UNI ? UNI[ch] : ch));

  // "F#m7/C#" -> { root: 6, rest: "m7", quality: "m", bass: 1 }
  function parseChord(name) {
    name = normalizeChordText(name);
    const m = /^([A-G])([#b]?)((?:[^/]|\/\d)*)(?:\/([A-G])([#b]?))?$/.exec(name);
    if (!m || !REST_OK.test(m[3])) return null; // e.g. "N.C.", "Dad"
    const rest = m[3];
    let quality = 'M';
    if (/^(dim|°|ø)/.test(rest)) quality = 'd';
    else if (/^(m(?!aj)|min|-)/.test(rest)) quality = 'm';
    const dominant = quality === 'M' && /^(7|9|11|13)/.test(rest); // C7, G13, E7b9, D9sus4 ...
    return { root: pcOf(m[1], m[2]), rest, quality, dominant, bass: m[4] ? pcOf(m[4], m[5]) : null };
  }

  // "7" right after a number is ambiguous ("57"), so superscript a leading digit run.
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const supIfDigit = (rest) => rest.replace(/^\d+(?:\/\d+)?/, (d) => [...d].map((x) => SUP[x] || x).join(''));

  // mode: 'nashville' | 'roman'. key: pitch class 0-11 of the major key.
  function render(c, key, mode) {
    const iv = (c.root - key + 12) % 12;
    let out;
    if (mode === 'nashville') {
      out = NASH[iv] + supIfDigit(c.rest); // Em in G -> "6m", G7 in C -> "5⁷"
    } else {
      const t = ROMAN[iv];
      const acc = /^[b#]?/.exec(t)[0];
      const base = t.slice(acc.length);
      if (c.quality === 'm') out = acc + base.toLowerCase() + c.rest.replace(/^(min|m|-)/, '');
      else if (c.quality === 'd') {
        const sym = c.rest.startsWith('ø') ? 'ø' : '°';
        out = acc + base.toLowerCase() + sym + c.rest.replace(/^(dim|°|ø)/, '');
      } else out = acc + base + c.rest;
    }
    if (c.bass != null) out += '/' + NASH[(c.bass - key + 12) % 12];
    return out;
  }

  // ---- key detection ------------------------------------------------------------
  const isTonic = (c, k) => {
    const iv = (c.root - k + 12) % 12;
    return (iv === 0 && c.quality === 'M') || (iv === 9 && c.quality === 'm');
  };

  // How well chord c fits major key k (higher = better). Shared by whole-song and
  // per-section detection. Relative minors map to their relative major, the usual
  // Nashville convention: Am F C G -> 6m 4 1 5 in C.
  //
  // Chords that are *intentionally* borrowed are not evidence of a different key, so they
  // score close to neutral instead of as mistakes: secondary dominants, tritone subs,
  // passing diminished chords, and modal interchange (chords from the parallel minor).
  function chordFit(c, k) {
    const iv = (c.root - k + 12) % 12;
    let s;
    if (DIATONIC.some(([i, q]) => i === iv && (q === c.quality || (q === 'd' && c.quality === 'm')))) s = 1;
    else if (c.dominant && (iv === 2 || iv === 4 || iv === 9 || iv === 11)) s = 0.5; // V/V, V/vi, V/ii, V/iii
    else if (c.dominant && iv === 1) s = 0;                                          // tritone sub of V
    else if (c.quality === 'M' && iv === 4) s = 0.5;                                 // E -> Am (7th left off)
    else if (c.quality === 'M' && iv === 2) s = 0.25;                                // D -> G
    else if (c.quality === 'M' && (iv === 3 || iv === 8 || iv === 10)) s = 0;       // bIII, bVI, bVII
    else if (c.quality === 'm' && iv === 5) s = 0;                                   // iv minor (Fm in C)
    else if (c.quality === 'd') s = 0;                                               // passing diminished
    else s = -0.5;
    return s + (isTonic(c, k) ? 0.5 : 0); // a chord that IS the tonic is real evidence
  }

  function detectKey(chords) {
    if (!chords.length) return null;
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < 12; k++) {
      let score = 0;
      for (const c of chords) score += chordFit(c, k);
      if (isTonic(chords[0], k)) score += 1.5;
      if (isTonic(chords[chords.length - 1], k)) score += 1.5;
      if (score > bestScore) { bestScore = score; best = k; }
    }
    return best;
  }

  // Sensitivity 1..10 -> cost of switching key. Higher sensitivity = cheaper switch.
  const switchPenalty = (sens) => 7.5 - 0.5 * sens;
  const MIN_SEGMENT_EVENTS = 3; // a "key" lasting fewer chord changes than this is noise
  // Songs tend to start on the tonic, but a short final section often just stops mid-loop,
  // so the "ends on the tonic" hint is much weaker here than in whole-song detectKey.
  const SEG_START_BONUS = 1.0, SEG_END_BONUS = 0.5;

  const sameChord = (a, b) => a.root === b.root && a.rest === b.rest && a.bass === b.bass;

  // Split a song's chords (in order) into key regions.
  // Viterbi over the 12 major keys: every chord scores how well it fits the current key,
  // and changing key costs switchPenalty(sensitivity). Sensitivity 0 = one key for the song.
  // Returns { keys: [pc per chord], segments: [{from, to, key}] } (indices into `chords`).
  function segmentKeys(chords, sensitivity) {
    const n = chords.length;
    if (!n) return { keys: [], segments: [] };
    const runs = (arr) => {
      const out = [];
      arr.forEach((k, i) => (out.length && out[out.length - 1].key === k ? (out[out.length - 1].to = i) : out.push({ from: i, to: i, key: k })));
      return out;
    };
    if (!sensitivity) {
      const k = detectKey(chords);
      const keys = chords.map(() => k);
      return { keys, segments: runs(keys) };
    }

    // Collapse consecutive repeats (Chordify prints one cell per beat) so a long-held
    // chord counts once, not once per beat.
    const ev = [], evOf = [];
    for (const c of chords) {
      if (!ev.length || !sameChord(ev[ev.length - 1], c)) ev.push(c);
      evOf.push(ev.length - 1);
    }

    const lam = switchPenalty(sensitivity);
    const T = ev.length;
    let prev = Array.from({ length: 12 }, (_, k) => chordFit(ev[0], k) + (isTonic(ev[0], k) ? SEG_START_BONUS : 0));
    const back = [];
    for (let t = 1; t < T; t++) {
      let bj = 0;
      for (let j = 1; j < 12; j++) if (prev[j] > prev[bj]) bj = j;
      const cur = new Array(12), bp = new Array(12);
      for (let k = 0; k < 12; k++) {
        const stay = prev[k], sw = prev[bj] - lam;
        if (stay >= sw) { cur[k] = stay + chordFit(ev[t], k); bp[k] = k; }
        else { cur[k] = sw + chordFit(ev[t], k); bp[k] = bj; }
      }
      back.push(bp);
      prev = cur;
    }
    let last = 0, lastScore = -Infinity;
    for (let k = 0; k < 12; k++) {
      const sc = prev[k] + (isTonic(ev[T - 1], k) ? SEG_END_BONUS : 0);
      if (sc > lastScore) { lastScore = sc; last = k; }
    }
    const path = new Array(T);
    path[T - 1] = last;
    for (let t = T - 1; t >= 1; t--) path[t - 1] = back[t - 1][path[t]];

    // absorb blips shorter than MIN_SEGMENT_EVENTS into a neighbouring key
    for (;;) {
      const r = runs(path);
      const i = r.findIndex((x) => r.length > 1 && x.to - x.from + 1 < MIN_SEGMENT_EVENTS);
      if (i < 0) break;
      const target = r[i > 0 ? i - 1 : i + 1].key;
      for (let t = r[i].from; t <= r[i].to; t++) path[t] = target;
    }

    const keys = chords.map((_, i) => path[evOf[i]]);
    return { keys, segments: runs(keys) };
  }

  // "G → Ab → G"
  function keyLabel(segments) {
    const names = [];
    for (const sg of segments) {
      const n = KEY_NAMES[sg.key];
      if (names[names.length - 1] !== n) names.push(n);
    }
    return names.length > 4 ? names.slice(0, 4).join(' → ') + ' …' : names.join(' → ');
  }

  // ---- plain-text chord sheets -------------------------------------------------
  // Non-chord things that may sit on a chord line: "|", "x2", "(2x)", "N.C.", "-", ...
  const MARKER = /^(?:[\[(]?(?:[x×]\d+|\d+[x×])[\])]?|\|+|-+|–|—|→|\.{2,}|\/|%|N\.?C\.?)$/i;
  const LABEL = /^[A-Za-z][A-Za-z0-9'\-]*$/; // "Intro:", "Reff :" before chords on the same line

  function classify(tok) {
    if (MARKER.test(tok)) return { marker: true };
    const m = /^([\[(|]*)(.+?)([\])|,:;.]*)$/.exec(tok);
    if (!m) return null;
    const chord = parseChord(m[2]);
    return chord ? { chord, lead: m[1], trail: m[3] } : null;
  }

  // A line is a "chord line" only if EVERY token is a chord/marker (after an
  // optional label) and there is at least one real chord. Lyrics never pass this.
  function analyzeLine(line) {
    const toks = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(line))) toks.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    if (!toks.length) return null;
    let skip = 0;
    if (!classify(toks[0].text) && LABEL.test(toks[0].text.replace(/:$/, ''))) {
      if (toks[0].text.endsWith(':')) skip = 1;
      else if (toks[1] && toks[1].text === ':') skip = 2;
    }
    const cls = [];
    for (let i = skip; i < toks.length; i++) {
      const c = classify(toks[i].text);
      if (!c) return null;
      cls.push(c);
    }
    if (!cls.some((c) => c.chord)) return null;
    return { toks, skip, cls };
  }

  function extractChords(text) {
    const out = [];
    for (const line of text.split('\n')) {
      const a = analyzeLine(line);
      if (a) for (const c of a.cls) if (c.chord) out.push(c.chord);
    }
    return out;
  }

  function convertLine(line, nextKey, mode) {
    const a = analyzeLine(line);
    if (!a) return line;
    let out = line.slice(0, a.toks[0].start);
    a.toks.forEach((t, i) => {
      if (i > 0) out += ' '.repeat(Math.max(1, t.start - out.length)); // keep original columns
      const c = i >= a.skip ? a.cls[i - a.skip] : null;
      out += c && c.chord ? c.lead + render(c.chord, nextKey(), mode) + c.trail : t.text;
    });
    const last = a.toks[a.toks.length - 1];
    out = out.padEnd(last.end, '\u00a0'); // never end up shorter than the original
    return out + line.slice(last.end);
  }

  // key: one pitch class for every chord, or an array with one pitch class per chord
  // (in reading order) when the song changes key.
  function convertText(text, key, mode) {
    let i = 0;
    const nextKey = Array.isArray(key) ? () => key[i++] : () => key;
    return text.split('\n').map((l) => convertLine(l, nextKey, mode)).join('\n');
  }

  const api = { KEY_NAMES, parseChord, render, detectKey, segmentKeys, keyLabel, extractChords, convertText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChordTheory = api;
})(typeof self !== 'undefined' ? self : this);
