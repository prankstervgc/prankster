#!/usr/bin/env python3
"""Makes the folder to put online.

    python3 build.py                                  the website only
    python3 build.py https://name.netlify.app         plus the extension people download from it

Only the files listed here are published. Your own data lives in your browser, not in these files.
"""
import json, pathlib, shutil, sys, zipfile
from urllib.parse import urlsplit

root = pathlib.Path(__file__).resolve().parent
out = root / 'site'
shutil.rmtree(out, ignore_errors=True)
out.mkdir()
shutil.copy(root / 'index.html', out)
for folder in ('css', 'js', 'img'):
    shutil.copytree(root / folder, out / folder, ignore=shutil.ignore_patterns('.*'))

if len(sys.argv) > 1:
    url = urlsplit(sys.argv[1])
    if url.scheme != 'https' or not url.hostname:
        sys.exit('Give the full address, starting https://')
    match = f"https://{url.hostname}{url.path.rstrip('/')}/*"
    manifest = json.loads((root / 'extension' / 'manifest.json').read_text())
    manifest['name'] = 'prankster'
    manifest['description'] = 'Saves your finished Showdown battles to prankster.'
    # The downloaded copy sends games to the website only, never to a copy run on someone's computer.
    for script in manifest['content_scripts']:
        if 'bridge.js' in script['js']:
            script['matches'] = [match]
    with zipfile.ZipFile(out / 'prankster-extension.zip', 'w') as z:
        z.writestr('prankster-extension/manifest.json', json.dumps(manifest, indent=2))
        for name in ('capture.js', 'relay.js', 'bridge.js', 'background.js'):
            z.write(root / 'extension' / name, f'prankster-extension/{name}')

print(f'Ready in {out}')
