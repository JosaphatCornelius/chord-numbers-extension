const DEFAULTS = { mode: 'nashville', key: 'auto' };
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const modeEl = document.getElementById('mode');
const keyEl = document.getElementById('key');
const statusEl = document.getElementById('status');

function fillKeys(detected) {
  keyEl.innerHTML = '';
  keyEl.add(new Option(detected == null ? 'Auto' : `Auto (detected: ${NAMES[detected]})`, 'auto'));
  NAMES.forEach((n, i) => keyEl.add(new Option(`${n} major`, String(i))));
  chrome.storage.sync.get(DEFAULTS, (s) => (keyEl.value = String(s.key)));
}

function refreshInfo() {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return;
    chrome.tabs.sendMessage(tab.id, { type: 'getInfo' }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      fillKeys(res.detectedKey);
    });
  });
}

fillKeys(null);
chrome.storage.sync.get(DEFAULTS, (s) => (modeEl.value = s.mode));
refreshInfo();

modeEl.addEventListener('change', () => chrome.storage.sync.set({ mode: modeEl.value }));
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
