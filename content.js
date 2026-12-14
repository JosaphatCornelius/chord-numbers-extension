(() => {
  'use strict';
  if (window.__chordNumbersLoaded) return; // popup "Convert this page" may inject twice
  window.__chordNumbersLoaded = true;

  const { KEY_NAMES, detectKey, extractChords, convertText } = self.ChordTheory;

  // Where chords live. Sites with a <pre> text block (JRChord and most Indonesian/
  // Western chord sites) are covered by 'pre, code'. UG wraps each chord in
  // span[data-name]. If a site changes markup, tweak this one line.
  const ROOT_SELECTOR = 'pre, code, span[data-name]';

  const DEFAULTS = { mode: 'nashville', key: 'auto' }; // mode: nashville | roman | off
  const MODE_CYCLE = ['nashville', 'roman', 'off'];
  const MODE_LABEL = { nashville: 'Numbers', roman: 'Roman', off: 'Names' };

  let settings = { ...DEFAULTS };
  let detectedKey = null;
  let badge = null;
  let timer = null;
  let paused = false;
  // text node -> { orig, out, chords }
  const store = new WeakMap();

  function collectTextNodes() {
    const seen = new Set();
    for (const root of document.querySelectorAll(ROOT_SELECTOR)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) seen.add(n);
    }
    return [...seen]; // Set keeps insertion order ~ document order
  }

  function apply() {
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

    const all = entries.flatMap((e) => e.rec.chords);
    detectedKey = detectKey(all);
    const key = settings.key === 'auto' ? detectedKey : Number(settings.key);

    const mode = paused ? 'off' : settings.mode;
    for (const { node, rec } of entries) {
      const out = mode !== 'off' && key != null ? convertText(rec.orig, key, mode) : rec.orig;
      if (node.nodeValue !== out) node.nodeValue = out;
      rec.out = out;
      // UG: hover a converted chord to see its real name
      const el = node.parentElement;
      if (el && el.hasAttribute('data-name')) el.title = out !== rec.orig ? rec.orig.trim() : '';
    }
    updateBadge(entries.length, key);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(apply, 150);
  }

  function updateBadge(count, key) {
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
    const text = `${MODE_LABEL[settings.mode]} · Key ${key == null ? '?' : KEY_NAMES[key]}`;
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
    if (msg.type === 'getInfo' || msg.type === 'setPaused') send({ detectedKey, paused });
  });

  new MutationObserver(schedule).observe(document.body, {
    childList: true, subtree: true, characterData: true
  });
})();
