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
    return { root: pcOf(m[1], m[2]), rest, quality, bass: m[4] ? pcOf(m[4], m[5]) : null };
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

  // Guess the major key (relative minors map to their relative major, the usual
  // Nashville convention: Am F C G -> 6m 4 1 5 in C).
  function detectKey(chords) {
    if (!chords.length) return null;
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < 12; k++) {
      let score = 0;
      const isTonic = (c) => {
        const iv = (c.root - k + 12) % 12;
        return (iv === 0 && c.quality === 'M') || (iv === 9 && c.quality === 'm');
      };
      for (const c of chords) {
        const iv = (c.root - k + 12) % 12;
        const fits = DIATONIC.some(([i, q]) => i === iv && (q === c.quality || (q === 'd' && c.quality === 'm')));
        score += fits ? 1 : -0.5;
        if (isTonic(c)) score += 0.25;
      }
      if (isTonic(chords[0])) score += 1.5;
      if (isTonic(chords[chords.length - 1])) score += 1.5;
      if (score > bestScore) { bestScore = score; best = k; }
    }
    return best;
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

  function convertLine(line, key, mode) {
    const a = analyzeLine(line);
    if (!a) return line;
    let out = line.slice(0, a.toks[0].start);
    a.toks.forEach((t, i) => {
      if (i > 0) out += ' '.repeat(Math.max(1, t.start - out.length)); // keep original columns
      const c = i >= a.skip ? a.cls[i - a.skip] : null;
      out += c && c.chord ? c.lead + render(c.chord, key, mode) + c.trail : t.text;
    });
    const last = a.toks[a.toks.length - 1];
    out = out.padEnd(last.end, '\u00a0'); // never end up shorter than the original
    return out + line.slice(last.end);
  }

  const convertText = (text, key, mode) =>
    text.split('\n').map((l) => convertLine(l, key, mode)).join('\n');

  const api = { KEY_NAMES, parseChord, render, detectKey, extractChords, convertText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChordTheory = api;
})(typeof self !== 'undefined' ? self : this);
