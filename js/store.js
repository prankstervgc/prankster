// Everything is kept in this browser (IndexedDB). Nothing is sent anywhere.
import { splitNotes } from './model.js';

const blank = () => ({
  usernames: [], teams: [], folders: [], matchups: [], setNotes: {}, teamId: null, deleted: [], seeded: false, undo: null, dismissed: [], unsortedClosed: false, replayGroups: [], setGroup: {}, looseSetsClosed: false, setupHidden: false, notesSplit: false, shareName: '',
});

export const state = blank();
export let games = [];
let db;

const request = (r) => new Promise((ok, fail) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
const tx = (store, mode) => db.transaction(store, mode).objectStore(store);

export async function open() {
  const r = indexedDB.open('vgc-companion', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('games', { keyPath: 'id' });
    r.result.createObjectStore('meta');
  };
  db = await request(r);
  Object.assign(state, (await request(tx('meta', 'readonly').get('state'))) || {});
  games = await request(tx('games', 'readonly').getAll());
  if (!state.notesSplit) {
    // The notes as they were are kept aside, in case the split gets one wrong.
    await putMeta('notes-before-split', state.matchups.map((m) => ({ id: m.id, name: m.name, notes: m.notes })));
    state.matchups.forEach(splitNotes);
    state.notesSplit = true;
    await save();
  }
}

export const save = () => request(tx('meta', 'readwrite').put({ ...state }, 'state'));

export const getMeta = (key) => request(tx('meta', 'readonly').get(key));
export const putMeta = (key, value) => request(tx('meta', 'readwrite').put(value, key));

export async function putGame(game) {
  const i = games.findIndex((g) => g.id === game.id);
  if (i >= 0) games[i] = game;
  else games.push(game);
  await request(tx('games', 'readwrite').put(game));
}

// Deleted games are remembered so that a later search does not bring them back.
export async function removeGames(ids) {
  const gone = new Set(ids);
  state.deleted = [...new Set([...state.deleted, ...ids])];
  games = games.filter((g) => !gone.has(g.id));
  for (const id of gone) await request(tx('games', 'readwrite').delete(id));
  await save();
}

export async function removeGame(id) {
  state.deleted = [...new Set([...state.deleted, id])];
  await save();
  games = games.filter((g) => g.id !== id);
  await request(tx('games', 'readwrite').delete(id));
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export const backup = () => JSON.stringify({ app: 'vgc-companion', version: 1, state, games });

// Merges a backup file into what is already here. Nothing existing is removed.
export async function restore(text) {
  const data = JSON.parse(text);
  if (data.app !== 'vgc-companion') throw new Error('That file is not a VGC companion backup.');
  if (!data.state.notesSplit) (data.state.matchups || []).forEach(splitNotes);
  for (const key of ['teams', 'folders', 'matchups', 'replayGroups']) {
    const have = new Set(state[key].map((x) => x.id));
    state[key].push(...(data.state[key] || []).filter((x) => !have.has(x.id)));
  }
  state.usernames = [...new Set([...state.usernames, ...(data.state.usernames || [])])];
  state.setNotes = { ...data.state.setNotes, ...state.setNotes };
  state.setGroup = { ...data.state.setGroup, ...state.setGroup };
  state.teamId ||= data.state.teamId;
  for (const game of data.games || []) {
    if (!games.some((g) => g.id === game.id)) await putGame(game);
  }
  await save();
}
