// Turns a Showdown battle log into one record per player.
import { identity, toID } from './dex.js';

const newSide = () => ({
  name: '', preview: [], sheet: [], brought: [], leads: [], megas: [], moves: {},
  ratingBefore: null, ratingAfter: null,
});

const speciesOf = (details) => details.split(',')[0].trim();

function unpack(packed) {
  return packed.split(']').map((set) => {
    const f = set.split('|');
    return {
      species: identity(f[1] || f[0]),
      item: f[2] || '',
      moves: (f[4] || '').split(',').filter(Boolean),
    };
  });
}

export function parseLog(log) {
  const sides = { p1: newSide(), p2: newSide() };
  const active = {}; // "p1: Nick" -> species
  const slots = {}; // "p1a" -> { species, added }
  const out = { sides, winner: null, finished: false, bestOf: null, turns: 0 };
  const add = (list, value) => (list.includes(value) ? false : (list.push(value), true));
  const sideOf = (ident) => sides[ident.slice(0, 2)];
  const keyOf = (ident) => `${ident.slice(0, 2)}${ident.slice(ident.indexOf(':'))}`;

  for (const line of String(log).split('\n')) {
    if (!line.startsWith('|')) continue;
    const p = line.split('|');
    const [, type, a = '', b = ''] = p;
    const side = sides[a.slice(0, 2)];
    if (type === 'player' && side && b) side.name = b;
    else if (type === 'poke' && side) side.preview.push(speciesOf(b).replace(/-\*$/, ''));
    else if (type === 'showteam' && side) side.sheet = unpack(p.slice(3).join('|'));
    else if ((type === 'switch' || type === 'drag' || type === 'replace') && side) {
      const species = identity(speciesOf(b));
      const slot = a.split(':')[0];
      // Illusion: the earlier switch showed a disguise, so undo it.
      if (type === 'replace' && slots[slot]?.added) {
        const wrong = slots[slot].species;
        side.brought = side.brought.filter((s) => s !== wrong);
        side.leads = side.leads.filter((s) => s !== wrong);
      }
      active[keyOf(a)] = species;
      slots[slot] = { species, added: add(side.brought, species) };
      if (out.turns === 0) add(side.leads, species);
    } else if (type === 'detailschange' && side && /-Mega/.test(b)) {
      add(side.megas, identity(speciesOf(b)));
    } else if (type === 'move' && side) {
      const from = p.slice(5).find((x) => x.startsWith('[from]'));
      const species = active[keyOf(a)];
      if (species && (!from || /lockedmove/.test(from))) {
        const used = (side.moves[species] ||= {});
        used[b] = (used[b] || 0) + 1;
      }
    } else if (type === 'turn') out.turns = Number(a);
    else if (type === 'win') { out.winner = a; out.finished = true; }
    else if (type === 'tie') out.finished = true;
    else if (type === 'raw') {
      const r = line.match(/\|raw\|(.*)'s rating: (\d+) &rarr; <strong>(\d+)/);
      const who = r && Object.values(sides).find((s) => toID(s.name) === toID(r[1]));
      if (who) { who.ratingBefore = Number(r[2]); who.ratingAfter = Number(r[3]); }
    } else if (type === 'uhtml' && a === 'bestof') {
      const m = line.match(/Game (\d+)<\/strong> of <a href="\/(game-bestof\d-[a-z0-9-]+)/);
      if (m) out.bestOf = { id: m[2], game: Number(m[1]) };
    }
  }
  return out;
}
