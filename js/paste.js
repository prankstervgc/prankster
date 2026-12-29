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
  const vr = value.match(/vrpastes\.com\/([A-Za-z0-9]+)/);
  if (vr && !value.includes('\n')) return loadVRPaste(vr[1]);
  return { sets: parsePaste(value), title: '', url: '' };
}

// VRPastes serves each team as data from its own address.
async function loadVRPaste(id) {
  const res = await fetch(`https://vrpaste-backend.vercel.app/api/paste/${id}?lang=english`);
  if (!res.ok) throw new Error('That paste could not be loaded.');
  const data = await res.json();
  if (data.is_encrypted || !Array.isArray(data.teams)) throw new Error('That paste is locked with a password.');
  const sets = data.teams.filter((t) => find(t.species || t.name).entry).map((t) => ({
    species: identity(t.species || t.name),
    item: t.item || '',
    ability: t.ability || '',
    moves: (t.moves || []).filter(Boolean),
  }));
  return { sets: sets.slice(0, 6), title: data.title || '', url: `https://www.vrpastes.com/${id}` };
}

export const isMatchPage = (value) => /^https:\/\/(www\.)?worldcupvgc\.com\/matches\/[a-z0-9-]+\/?$/i.test(value.trim());

// Each paste link in a page or a copied page, with the player it belongs to when the page says.
export function pagePastes(html) {
  const found = new Map();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const link of doc.querySelectorAll('a[href*="vrpastes.com/"], a[href*="pokepast.es/"]')) {
    const url = link.getAttribute('href').match(/https?:\/\/(?:www\.)?(?:pokepast\.es\/[0-9a-f]+|vrpastes\.com\/[A-Za-z0-9]+)/)?.[0];
    if (!url || found.has(url)) continue;
    let name = '';
    // The closest box around the link that also names a player, without reaching into other rows.
    for (let box = link.parentElement; box && !name; box = box.parentElement) {
      if (box.querySelectorAll('a[href*="vrpastes.com/"], a[href*="pokepast.es/"]').length > 1) break;
      const player = box.querySelector('a[href*="/players/"][title]');
      name = player?.getAttribute('title').trim() || '';
    }
    found.set(url, name);
  }
  return [...found].map(([url, name]) => ({ url, name }));
}

// Asks the extension for a page. Resolves to '' when there is no extension that can.
export function fetchMatchPage(url) {
  return new Promise((resolve) => {
    let timer = setTimeout(() => done(''), 1500);
    function done(html) { clearTimeout(timer); window.removeEventListener('message', hear); resolve(html); }
    function hear(event) {
      if (event.source !== window || event.data?.url !== url) return;
      if (event.data.type === 'vgc-page-started') { clearTimeout(timer); timer = setTimeout(() => done(''), 20000); }
      if (event.data.type === 'vgc-page-result') done(event.data.html);
    }
    window.addEventListener('message', hear);
    window.postMessage({ type: 'vgc-page', url }, location.origin);
  });
}

export const isStandings = (value) => /^https:\/\/circuit\.victoryroad\.pro\/tournament\/[a-z0-9-]+\/?(#.*)?$/i.test(value.trim());

// The teams on a Victory Road standings page, best placed first.
export function standingsPastes(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('tr')].map((row) => ({
    place: Number(row.querySelector('.c-pos')?.textContent),
    name: row.querySelector('.jug')?.textContent.trim() || '',
    url: row.querySelector('a[href*="vrpastes.com/"], a[href*="pokepast.es/"]')?.getAttribute('href') || '',
  })).filter((p) => p.place && p.url).sort((a, b) => a.place - b.place);
}

// Victory Road lets any website read its pages, so no extension is needed.
export async function fetchStandings(url) {
  const res = await fetch(url.trim()).catch(() => null);
  if (!res?.ok) throw new Error('That tournament page could not be loaded.');
  return standingsPastes(await res.text());
}
