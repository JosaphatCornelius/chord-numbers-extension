const DEFAULTS = { mode: 'nashville', key: 'auto', sensitivity: 5 };
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const modeEl = document.getElementById('mode');
const keyEl = document.getElementById('key');
const statusEl = document.getElementById('status');
const sensEl = document.getElementById('sens');
const sensValEl = document.getElementById('sensVal');

function sensLabel(v) {
  v = Number(v);
  return v === 0 ? 'Off' : `${v <= 3 ? 'Low' : v <= 7 ? 'Medium' : 'High'} (${v})`;
}

const toggleEl = document.getElementById('toggle');

function setToggleLabel(paused) {
  toggleEl.textContent = paused ? 'Turn on again for this page' : 'Turn off for this page';
  toggleEl.dataset.paused = paused ? '1' : '';
}

function fillKeys(label) {
  keyEl.innerHTML = '';
  keyEl.add(new Option(label ? `Auto (detected: ${label})` : 'Auto', 'auto'));
  NAMES.forEach((n, i) => keyEl.add(new Option(`${n} major`, String(i))));
  chrome.storage.sync.get(DEFAULTS, (s) => (keyEl.value = String(s.key)));
}

function refreshInfo() {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return;
    chrome.tabs.sendMessage(tab.id, { type: 'getInfo' }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      fillKeys(res.keyLabel);
      setToggleLabel(res.paused);
    });
  });
}

fillKeys(null);
chrome.storage.sync.get(DEFAULTS, (s) => {
  modeEl.value = s.mode;
  sensEl.value = s.sensitivity;
  sensValEl.textContent = sensLabel(s.sensitivity);
});
refreshInfo();

modeEl.addEventListener('change', () => chrome.storage.sync.set({ mode: modeEl.value }));
sensEl.addEventListener('input', () => (sensValEl.textContent = sensLabel(sensEl.value)));
sensEl.addEventListener('change', () => {
  chrome.storage.sync.set({ sensitivity: Number(sensEl.value) });
  setTimeout(refreshInfo, 300); // the detected key label may now differ
});
keyEl.addEventListener('change', () => chrome.storage.sync.set({ key: keyEl.value }));

document.getElementById('inject').addEventListener('click', async () => {
  statusEl.textContent = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const s = await chrome.storage.sync.get(DEFAULTS);
    if (s.mode === 'off') { await chrome.storage.sync.set({ mode: 'nashville' }); modeEl.value = 'nashville'; }
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['theory.js', 'content.js'] });
    setTimeout(refreshInfo, 400);
  } catch (e) {
    statusEl.textContent = "Can't run on this page.";
  }
});

toggleEl.addEventListener('click', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return;
    const paused = !toggleEl.dataset.paused;
    chrome.tabs.sendMessage(tab.id, { type: 'setPaused', paused }, (res) => {
      if (chrome.runtime.lastError || !res) { statusEl.textContent = 'Not active on this page.'; return; }
      statusEl.textContent = '';
      setToggleLabel(res.paused);
    });
  });
});
