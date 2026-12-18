(() => {
  'use strict';
  if (window.__chordNumbersLoaded) return; // popup "Convert this page" may inject twice
  window.__chordNumbersLoaded = true;

  const { KEY_NAMES, parseChord, render, segmentKeys, keyLabel, extractChords, convertText } = self.ChordTheory;

  // Text-sheet sites: JRChord & co. use <pre>/<code>, Ultimate Guitar wraps chords in span[data-name].
  // If a site changes markup, tweak this one line.
  const ROOT_SELECTOR = 'pre, code, span[data-name]';
  // Chordify has no text sheet: every chord is its own grid cell, handled by the cell finder below.
  const CELL_MODE = /(^|\.)chordify\.net$/.test(location.hostname);
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT']);

  // mode: nashville | roman | off.  key: 'auto' or 0-11.  sensitivity: 0 (one key) .. 10 (catch every key change)
  const DEFAULTS = { mode: 'nashville', key: 'auto', sensitivity: 5 };
  const MODE_CYCLE = ['nashville', 'roman', 'off'];
  const MODE_LABEL = { nashville: 'Numbers', roman: 'Roman', off: 'Names' };

  let settings = { ...DEFAULTS };
  let detectedLabel = ''; // e.g. "G → Ab"
  let badge = null;
  let timer = null;
  let paused = false;
  // text node -> { orig, out, chords }   (text-sheet mode only)
  const store = new WeakMap();

  const effectiveMode = () => (paused ? 'off' : settings.mode);

  // One key per chord. A key picked in the popup pins the whole song; "Auto" detects the
  // key and, when sensitivity > 0, where the song changes key.
  function resolveKeys(chords) {
    let r;
    if (settings.key !== 'auto') {
      const k = Number(settings.key);
      r = { keys: chords.map(() => k), segments: chords.length ? [{ from: 0, to: chords.length - 1, key: k }] : [] };
    } else {
      r = segmentKeys(chords, Number(settings.sensitivity) || 0);
    }
    detectedLabel = r.segments.length ? keyLabel(r.segments) : '';
    return r;
  }

  // ---------- text-sheet mode (JRChord, Ultimate Guitar, "Convert this page") ----------
  function collectTextNodes() {
    const seen = new Set();
    for (const root of document.querySelectorAll(ROOT_SELECTOR)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) seen.add(n);
    }
    return [...seen]; // Set keeps insertion order ~ document order
  }

  function applyText() {
    const entries = [];
    for (const node of collectTextNodes()) {
      const cur = node.nodeValue;
      let rec = store.get(node);
      // If the text isn't what we last wrote, the page changed it (transpose,
      // re-render...). Treat the new text as the original.
      if (!rec || cur !== rec.out) {
        rec = { orig: cur, out: cur, chords: cur.trim() ? extractChords(cur) : [] };
        store.set(node, rec);
      }
      if (rec.chords.length) entries.push({ node, rec });
    }

    const { keys, segments } = resolveKeys(entries.flatMap((e) => e.rec.chords));
    const mode = effectiveMode();
    let idx = 0;
    for (const { node, rec } of entries) {
      const ks = keys.slice(idx, idx + rec.chords.length); // this node's chords, in order
      idx += rec.chords.length;
      const out = mode !== 'off' && ks.length ? convertText(rec.orig, ks, mode) : rec.orig;
      if (node.nodeValue !== out) node.nodeValue = out;
      rec.out = out;
      // UG: hover a converted chord to see its real name (and its key, if the song changes key)
      const el = node.parentElement;
      if (el && el.hasAttribute('data-name')) {
        el.title = out !== rec.orig ? rec.orig.trim() + (segments.length > 1 ? ` (key ${KEY_NAMES[ks[0]]})` : '') : '';
      }
    }
    return { count: entries.length };
  }

  // ---------- cell mode (Chordify) ----------
  // We never edit the page's text (its framework owns it). Instead we put the converted
  // label in a data-nn attribute and let CSS hide the original and draw the label via ::after.
  // The original text stays in the DOM, so detection is stateless and transpose just works.
  function ensureStyle() {
    if (document.getElementById('chord-numbers-style')) return;
    const s = document.createElement('style');
    s.id = 'chord-numbers-style';
    s.textContent =
      '[data-nn]{font-size:0!important}' +
      '[data-nn]>*{display:none!important}' +
      '[data-nn]::after{content:attr(data-nn);font-size:var(--nn-fs,14px)}';
    document.head.appendChild(s);
  }

  const textIsChord = (el) => !!parseChord(el.textContent.trim());

  function findCells() {
    const cells = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || SKIP_TAGS.has(p.tagName) || (badge && badge.contains(p))) continue;
      const t = n.nodeValue.trim();
      // the first piece of a cell (the "F" of "Fₘ⁷") must parse on its own
      if (!t || !parseChord(t)) continue;
      // climb to the smallest element whose whole text is exactly one chord
      let el = p;
      for (let i = 0; i < 5 && el.parentElement && el.parentElement !== document.body && textIsChord(el.parentElement); i++) {
        el = el.parentElement;
      }
      if (textIsChord(el)) cells.add(el);
    }
    return keepDominant([...cells]);
  }

  // The song grid holds almost all chord cells on the page. Keep only cells inside the
  // deepest container that holds >= 60% of them, so the header chord list, the "Key" field
  // and the chord-diagram panel stay as real chord names.
  function keepDominant(cells) {
    if (cells.length < 4) return cells;
    const count = new Map();
    for (const c of cells) for (let a = c.parentElement; a; a = a.parentElement) count.set(a, (count.get(a) || 0) + 1);
    let best = null, bestDepth = -1;
    for (const [a, k] of count) {
      if (k < cells.length * 0.6) continue;
      let d = 0;
      for (let x = a; x; x = x.parentElement) d++;
      if (d > bestDepth) { best = a; bestDepth = d; }
    }
    return best ? cells.filter((c) => best.contains(c)) : cells;
  }

  function setCell(el, label, note) {
    if (label == null) {
      if (el.hasAttribute('data-nn')) {
        el.removeAttribute('data-nn');
        el.removeAttribute('title');
        el.style.removeProperty('--nn-fs');
      }
      return;
    }
    if (!el.hasAttribute('data-nn')) {
      const fs = getComputedStyle(el).fontSize;
      el.style.setProperty('--nn-fs', fs && parseFloat(fs) > 0 ? fs : '14px');
    }
    if (el.getAttribute('data-nn') !== label) el.setAttribute('data-nn', label);
    el.title = el.textContent.trim() + (note ? ` (key ${note})` : ''); // hover = real chord name
  }

  function applyCells() {
    ensureStyle();
    const cells = findCells();
    const parsed = cells.map((el) => parseChord(el.textContent.trim()));
    const { keys, segments } = resolveKeys(parsed);
    const mode = effectiveMode();
    cells.forEach((el, i) =>
      setCell(el, mode !== 'off' ? render(parsed[i], keys[i], mode) : null, segments.length > 1 ? KEY_NAMES[keys[i]] : ''));
    return { count: cells.length };
  }

  // ---------- shared ----------
  function apply() {
    const { count } = CELL_MODE ? applyCells() : applyText();
    updateBadge(count);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(apply, 150);
  }

  function updateBadge(count) {
    if (!count || paused) { if (badge) badge.style.display = 'none'; return; }
    if (!badge) {
      badge = document.createElement('div');
      Object.assign(badge.style, {
        position: 'fixed', right: '16px', bottom: '16px', zIndex: 2147483647,
        padding: '8px 12px', borderRadius: '999px', background: '#1f6feb', color: '#fff',
        font: '600 13px system-ui, sans-serif', cursor: 'pointer', userSelect: 'none',
        boxShadow: '0 2px 8px rgba(0,0,0,.35)'
      });
      badge.title = 'Click to cycle: Numbers / Roman / Names';
      badge.addEventListener('click', () => {
        const next = MODE_CYCLE[(MODE_CYCLE.indexOf(settings.mode) + 1) % MODE_CYCLE.length];
        chrome.storage.sync.set({ mode: next });
      });
      document.body.appendChild(badge);
    }
    badge.style.display = '';
    const text = `${MODE_LABEL[settings.mode]} · Key ${detectedLabel || '?'}`;
    if (badge.textContent !== text) badge.textContent = text;
  }

  chrome.storage.sync.get(DEFAULTS, (s) => { settings = { ...DEFAULTS, ...s }; apply(); });
  chrome.storage.onChanged.addListener((changes) => {
    for (const [k, v] of Object.entries(changes)) settings[k] = v.newValue;
    apply();
  });
  chrome.runtime.onMessage.addListener((msg, _sender, send) => {
    if (!msg) return;
    if (msg.type === 'setPaused') { paused = !!msg.paused; apply(); }
    if (msg.type === 'getInfo' || msg.type === 'setPaused') send({ keyLabel: detectedLabel, paused });
  });

  // Only re-scan when something chord-related changed. Chordify updates timers and the
  // playhead constantly; re-scanning the whole page for those would be wasteful.
  function chordNearby(node) {
    if (store.has(node)) return true;
    if (parseChord((node.nodeValue || '').trim())) return true;
    let el = node.parentElement;
    for (let i = 0; i < 3 && el; i++, el = el.parentElement) if (textIsChord(el)) return true;
    return false;
  }

  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') {
        if (chordNearby(r.target)) return schedule();
      } else if (r.addedNodes.length || r.removedNodes.length) {
        if (r.addedNodes.length === 1 && r.addedNodes[0] === badge) continue;
        return schedule();
      }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
