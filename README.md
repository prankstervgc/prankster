# VGC companion

Replay tracker and matchup planner. Plain web files with no build step. All data stays in the browser.

## Run it

    python3 vgc-companion/serve.py

Open http://localhost:5178. Keep using the same address: saved data belongs to it.

## Capture extension

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose "Load unpacked" and select the `extension` folder.
3. Reload any open Showdown tab, then open the app.

Tested with a real private battle.

## Put it online

The website is hosted on GitHub Pages. In the repository, set Settings > Pages > Source to "GitHub Actions". After that, every push to `main` runs `build.py` and publishes the result, including the extension download.

The website starts blank. Data belongs to an address, so games saved on localhost stay where they are, and your own extension keeps sending to localhost only.

The `private` folder is never committed or published.

## Planner

Drag teams by their row and groups by their header. Dropping a group onto the middle of another nests it. Teams show Megas first, speed control (`SPEED_CONTROL` in `js/model.js`) last, and the rest by how common they are in the group. A group made from chosen Pokémon also catches new teams that have them all.

## Tests

    cd vgc-companion && node --test tests/

## Not done yet

- Importing the two Google Sheets
