// Species data from Pokemon Showdown's public data, and sprite naming.
import { champsUrl } from './champs.js';
export const DATA_URL = 'https://play.pokemonshowdown.com/data/pokedex.json';
const SPRITES = 'https://play.pokemonshowdown.com/sprites/home-centered/';

let dex = {};
let byStone = new Map();

export const toID = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const isMega = (e) => /Mega/.test(e?.forme || '');

export function setDex(data) {
  dex = data;
  byStone = new Map();
  for (const e of Object.values(dex)) {
    if (!isMega(e) || !e.requiredItem) continue;
    const key = toID(e.requiredItem);
    byStone.set(key, [...(byStone.get(key) || []), e]);
  }
}

// Returns { entry, cosmetic }. Cosmetic formes (Gastrodon-East) have no entry of their own.
export function find(name) {
  const clean = String(name ?? '').replace(/-\*$/, '').trim();
  if (dex[toID(clean)]) return { entry: dex[toID(clean)], cosmetic: '' };
  const parts = clean.split('-');
  for (let i = parts.length - 1; i > 0; i--) {
    const entry = dex[toID(parts.slice(0, i).join('-'))];
    if (entry) return { entry, cosmetic: parts.slice(i).join('-') };
  }
  return { entry: null, cosmetic: '' };
}

// The name a Pokemon is counted under: Megas and battle-only formes fold into their base.
export function identity(name) {
  const { entry } = find(name);
  if (!entry) return String(name ?? '').replace(/-\*$/, '').trim();
  if (typeof entry.battleOnly === 'string') return entry.battleOnly;
  if (isMega(entry)) return entry.baseSpecies;
  return entry.name;
}

// Same as identity, ignoring forme. Used where team preview hides the forme.
export function family(name) {
  const { entry } = find(name);
  return toID(entry?.baseSpecies || identity(name));
}

export function spriteId(name) {
  const { entry, cosmetic } = find(name);
  if (!entry) return toID(name);
  const forme = cosmetic || entry.forme;
  return toID(entry.baseSpecies || entry.name) + (forme ? '-' + toID(forme) : '');
}

// Tried in order: Champions sprite, then Showdown's render of the same forme, then the base.
export function spriteUrls(name) {
  // Vivillon patterns never matter here.
  if (/^vivillon/i.test(name)) name = 'Vivillon';
  const shown = [name, identity(name)].map((n) => {
    const { entry, cosmetic } = find(n);
    return entry ? champsUrl(entry.num, cosmetic || entry.forme) : null;
  });
  const renders = [spriteId(name), spriteId(identity(name)), toID(find(name).entry?.baseSpecies || name)]
    .filter(Boolean).map((id) => `${SPRITES}${id}.png`);
  return [...new Set([shown[0], renders[0], shown[1], ...renders.slice(1)].filter(Boolean))];
}

// The Mega form a set would use, or null.
export function megaFor(species, item, moves = []) {
  const base = identity(species);
  if (base === 'Rayquaza' && moves.some((m) => toID(m) === 'dragonascent')) return 'Rayquaza-Mega';
  const match = (byStone.get(toID(item)) || []).find(
    (e) => identity(e.name) === base || e.baseSpecies === base,
  );
  return match?.name || null;
}
