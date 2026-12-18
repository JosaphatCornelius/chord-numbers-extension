# chord-numbers-extension

A browser extension that shows chord sheets as Nashville numbers or Roman numerals instead of chord names. I'm building it to get better at playing guitar: learning progressions by number (1 4 5 6m) lets me play a song in any key and spot the same patterns across different songs, without leaning on chord names.

## Tech Stack

* **Core:** Vanilla JavaScript, Chrome Extension (Manifest V3)
* **Database:** None (settings are saved with `chrome.storage.sync`)
* **Infrastructure:** None, it runs entirely in the browser

## Quick Start

```bash
# Clone the repository
git clone https://github.com/yourusername/chord-numbers-extension.git
cd chord-numbers-extension

# No build step. Load the folder into your browser:
# 1. Open chrome://extensions
# 2. Turn on "Developer mode"
# 3. Click "Load unpacked" and select this folder
```

*Note: Works in Chromium-based browsers (Chrome, Edge, Brave). No dependencies to install.*

## Usage

Open a chord page on Ultimate Guitar, JRChord or Chordify and the chords convert automatically. For any other site, open the extension popup and click "Convert this page".

Example, a song detected in the key of E:

```
Before:  C#m   A   E   F#m   C#m   B
After:   6m    4   1   2m    6m    5
```

* Click the badge in the corner of the page to cycle between Numbers, Roman and original chord names.
* Use the popup to pick the display style or pin a key for the whole song.
* **Key changes:** the "Key changes" slider controls how eagerly the extension notices a modulation (0 = one key for the whole song). Each section is numbered against its own key, so a chorus that lifts a half step still reads `6m 4 1 5`, the same shape as the verse. Intentional borrowing (secondary dominants, tritone subs, passing diminished chords, chords from the parallel minor) is treated as part of the home key, not as a key change. The badge shows the keys it found, e.g. `Key G → Ab`.
* Use "Turn off for this page" in the popup to pause conversion until you reload the page.
* Hover a chord on Ultimate Guitar or Chordify to see its real name.

The chord logic lives in `theory.js` and has no browser dependencies, so you can try it in Node:

```javascript
const T = require('./theory.js');

const chord = T.parseChord('F#m7');
console.log(T.render(chord, 4, 'nashville')); // "2m7" (in the key of E)
```

## Contributing & License

Pull requests are welcome. For major changes, please open an issue first to discuss what you would like to change.

Distributed under the MIT License. See `LICENSE` for more information.
