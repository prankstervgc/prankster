// Turns plans into something to send: a link that carries them, or a file that holds them.
import { find } from './dex.js';
import { champsUrl } from './champs.js';
import { sets } from './model.js';

const PUBLIC = 'https://prankstervgc.github.io/prankster/';
// Where shared plans are kept. This key is meant to be public: it can only save a plan or fetch one by its code.
const STORE = 'https://bnztnasoqnswzhoiwhay.supabase.co/rest/v1/rpc/create_share';
const KEY = 'sb_publishable_rMDRBseyXbp1cgMx790NRw_z4BkHtNv';

const spriteFile = (species) => {
  const entry = find(species)?.entry;
  return entry ? champsUrl(entry.num, entry.forme || '') : null;
};

const day = (time) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// The matches against one team that have at least one replay to watch.
export const watchable = (views) => sets(views).filter((s) => s.games.some((g) => g.game.url));

export const describe = (set) => ({
  result: `${set.wins > set.losses ? 'Won' : set.wins < set.losses ? 'Lost' : 'Level'} ${set.wins}\u2013${set.losses}`,
  opponent: set.games[0].opp.name,
  when: day(set.time),
});

const replay = (set, notes, setNotes) => {
  const { result, opponent, when } = describe(set);
  return {
    result, opponent, date: when, note: (notes && setNotes[set.id]) || '',
    games: set.games.filter((g) => g.game.url).map((v) => ({
      number: v.number, outcome: { W: 'won', L: 'lost', T: 'tied' }[v.result], url: v.game.url,
      me: [v.me.leads, v.me.brought], them: [v.opp.leads, v.opp.brought], note: (notes && v.game.note) || '',
    })),
  };
};

// teams: [{ matchup, group, six, sets }]
export function payload({ owner, teamName, about, mine, teams, notes, setNotes }) {
  const list = teams.map(({ matchup, group, six, sets: chosen = [] }) => ({
    name: matchup.name, group, six,
    plans: matchup.plans.map((p, i) => ({ letter: 'ABCDE'[i], picks: p.picks, note: (notes && p.note) || '' }))
      .filter((p) => p.picks.length || p.note),
    note: (notes && matchup.notes) || '',
    replays: chosen.map((s) => replay(s, notes, setNotes)),
  }));
  const species = new Set([...mine, ...list.flatMap((t) => [...t.six, ...t.plans.flatMap((p) => p.picks),
    ...t.replays.flatMap((r) => r.games.flatMap((g) => [...g.me.flat(), ...g.them.flat()]))])]);
  const img = {};
  for (const s of species) { const file = spriteFile(s); if (file) img[s] = file; }
  return {
    v: 1,
    heading: owner ? `${owner}'s game plan${list.length === 1 ? '' : 's'}` : teamName,
    sub: owner ? `${teamName}, ${about}` : `Game plan${list.length === 1 ? '' : 's'} ${about === 'every matchup' ? 'for every matchup' : about}`,
    mine, teams: list, img,
  };
}

async function pack(data) {
  const stream = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Saves a copy of the plans online and gives back a short address for it.
export async function link(data) {
  // A copy run on your own computer is no use to anyone else, so it points at the website.
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const res = await fetch(STORE, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_data: await pack(data) }),
  }).catch(() => null);
  if (!res?.ok) {
    const why = (await res?.json().catch(() => null))?.message;
    throw new Error(`${why || 'Could not make a link. Check your connection.'} Download file still works.`);
  }
  return `${new URL('share.html', local ? PUBLIC : location.href.split('#')[0])}?s=${await res.json()}`;
}

const dataUrl = async (path) => {
  const blob = await (await fetch(path)).blob();
  return new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
};

export async function file(data) {
  const [css, script] = await Promise.all(['css/share.css', 'js/share-view.js'].map(async (p) => (await fetch(p)).text()));
  const img = {};
  for (const [s, path] of Object.entries(data.img)) img[s] = await dataUrl(path);
  const escape = (t) => t.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(data.heading)}</title>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..800&display=swap" rel="stylesheet">
<style>${css}</style></head><body><main id="app"></main>
<script>window.SHARE=${JSON.stringify({ ...data, img }).replace(/</g, '\\u003c')}</script>
<script>${script}</script></body></html>`;
}
