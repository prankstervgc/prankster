// Getting games in: username search, pasted links and the extension.
import { games, putGame, state } from './store.js';
import { toID } from './dex.js';
import { parseLog } from './log.js';

const HOST = 'https://replay.pokemonshowdown.com';

export function parseLink(link) {
  const m = String(link).match(/replay\.pokemonshowdown\.com\/([a-z0-9-]+?)(-[a-z0-9]+pw)?(?:\.json|\.log)?(?:[?#].*)?$/i);
  return m ? { id: m[1], path: m[1] + (m[2] || '') } : null;
}

// Adds or completes a game. Returns true if something new was stored.
export async function addGame({ id, url = '', log = '', time = Date.now(), me = '' }) {
  if (state.deleted.includes(id)) return false;
  const old = games.find((g) => g.id === id);
  if (old) {
    if (url && !old.url) { await putGame({ ...old, url }); return true; }
    return false;
  }
  if (!log || !parseLog(log).finished) return false; // unfinished battles wait
  await putGame({ id, url, log, time, me, note: '', reviewed: false });
  return true;
}

export async function addLink(link) {
  const parsed = parseLink(link.trim());
  if (!parsed) throw new Error('That is not a Showdown replay link.');
  const res = await fetch(`${HOST}/${parsed.path}.json`);
  if (!res.ok) throw new Error('Showdown has no replay at that link.');
  const data = await res.json();
  if (!parseLog(data.log).finished) throw new Error('That battle has not finished yet.');
  state.deleted = state.deleted.filter((id) => id !== parsed.id); // adding by link brings it back
  return addGame({ id: parsed.id, url: `${HOST}/${parsed.path}`, log: data.log, time: data.uploadtime * 1000 });
}

// Public replays only. `pages` controls how far back to look.
export async function sync(pages = 1) {
  let added = 0;
  for (const name of state.usernames) {
    let before = '';
    for (let page = 0; page < pages; page++) {
      const res = await fetch(`${HOST}/search.json?user=${encodeURIComponent(toID(name))}${before}`);
      if (!res.ok) throw new Error('Showdown search is not responding.');
      const list = await res.json();
      const fresh = list.filter((r) => /vgc/i.test(r.id) && !games.some((g) => g.id === r.id && g.url) && !state.deleted.includes(r.id));
      for (const r of fresh) {
        const one = await fetch(`${HOST}/${r.id}.json`);
        if (!one.ok) continue;
        const data = await one.json();
        if (await addGame({ id: r.id, url: `${HOST}/${r.id}`, log: data.log, time: r.uploadtime * 1000, me: name })) added++;
      }
      if (list.length < 51) break;
      before = `&before=${list.at(-1).uploadtime}`;
    }
  }
  return added;
}

// The extension hands over captured games through window messages.
export let extensionSeen = false;
export function listenForExtension(onChange) {
  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.data?.type !== 'vgc-games') return;
    let changed = !extensionSeen; // redraw once so Settings shows the connection
    extensionSeen = true;
    const done = [];
    for (const item of event.data.items) {
      changed = (await addGame(item)) || changed;
      done.push(item.key);
    }
    if (done.length) window.postMessage({ type: 'vgc-ack', keys: done }, location.origin);
    if (changed) onChange();
  });
  window.postMessage({ type: 'vgc-ready' }, location.origin);
}
