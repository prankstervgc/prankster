// Reading Pokepaste text and links.
import { find, identity } from './dex.js';

export function parsePaste(text) {
  const sets = [];
  for (const block of String(text).replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length || lines[0].startsWith('===')) continue;
    const [head, item = ''] = lines[0].split(' @ ');
    let name = head.replace(/\s*\((M|F)\)\s*$/, '').trim();
    const nick = name.match(/\(([^()]+)\)$/);
    if (nick) name = nick[1];
    if (!find(name).entry) continue;
    sets.push({
      species: identity(name),
      item: item.trim(),
      ability: lines.find((l) => l.startsWith('Ability:'))?.slice(8).trim() || '',
      moves: lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim()),
    });
  }
  return sets.slice(0, 6);
}

const PASTE_LINK = /https?:\/\/(?:www\.)?(?:pokepast\.es\/[0-9a-f]+|vrpastes\.com\/[A-Za-z0-9]+)/g;

// Finds paste links in copied page content (HTML keeps the links behind link text).
export function extractPasteLinks(text, html = '') {
  return [...new Set([...`${html}\n${text}`.matchAll(PASTE_LINK)].map((m) => m[0]))];
}

// Accepts a pokepast.es link or the paste text itself.
export async function loadTeam(input) {
  const value = String(input).trim();
  const link = value.match(/pokepast\.es\/([0-9a-f]+)/);
  if (link && !value.includes('\n')) {
    const res = await fetch(`https://pokepast.es/${link[1]}/json`);
    if (!res.ok) throw new Error('That paste could not be loaded.');
    const data = await res.json();
    return { sets: parsePaste(data.paste), title: data.title || '', url: `https://pokepast.es/${link[1]}` };
  }
  if (/vrpastes\.com/.test(value) && !value.includes('\n')) {
    throw new Error('VRPastes links can\u2019t be read directly. Paste the team text instead.');
  }
  return { sets: parsePaste(value), title: '', url: '' };
}
