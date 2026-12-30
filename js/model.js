// Matching, grouping and statistics. No DOM or storage in here.
import { family, toID } from './dex.js';
import { parseLog } from './log.js';

export const sameTeam = (a, b) =>
  a.length === b.length && a.map(family).sort().join() === b.map(family).sort().join();

export const shared = (a, b) => {
  const set = new Set(b.map(family));
  return a.filter((s) => set.has(family(s))).length;
};

const cache = new WeakMap();
const parsed = (game) => {
  if (!cache.has(game)) cache.set(game, parseLog(game.log));
  return cache.get(game);
};

// A stored game seen from your side.
export function view(game, usernames, teams) {
  const log = parsed(game);
  const names = [...usernames, game.me || ''].map(toID).filter(Boolean);
  const mine = names.includes(toID(log.sides.p2.name)) ? 'p2' : 'p1';
  const known = names.includes(toID(log.sides[mine].name));
  const me = log.sides[mine];
  const opp = log.sides[mine === 'p1' ? 'p2' : 'p1'];
  const team = known ? teams.find((t) => sameTeam(t.sets.map((s) => s.species), me.preview)) : null;
  return {
    game, me, opp, team, known,
    result: !log.winner ? 'T' : toID(log.winner) === toID(me.name) ? 'W' : 'L',
    setId: log.bestOf?.id || game.id,
    number: log.bestOf?.game || 1,
    turns: log.turns,
  };
}

// Groups views into best-of-three sets, newest first.
export function sets(views) {
  const map = new Map();
  for (const v of views) map.set(v.setId, [...(map.get(v.setId) || []), v]);
  return [...map.entries()].map(([id, games]) => {
    games.sort((a, b) => a.number - b.number);
    const wins = games.filter((g) => g.result === 'W').length;
    const losses = games.filter((g) => g.result === 'L').length;
    return { id, games, wins, losses, time: Math.max(...games.map((g) => g.game.time)) };
  }).sort((a, b) => b.time - a.time);
}

// One result for each match: a best-of-three counts once, for whoever took more games.
// A match that is level has no result yet, so it is left out.
export const matches = (views) => sets(views).filter((s) => s.wins !== s.losses)
  .map((s) => ({ ...s.games[0], result: s.wins > s.losses ? 'W' : 'L' }));

const tally = (map, key, won) => {
  const row = map.get(key) || { key, games: 0, wins: 0 };
  row.games++;
  if (won) row.wins++;
  map.set(key, row);
};

export function stats(views) {
  const brought = new Map(), led = new Map(), pairs = new Map(), mega = new Map(), against = new Map();
  const moves = {};
  // Who you faced is judged by the match. What you picked can change each game.
  const played = matches(views);
  for (const v of played) v.opp.preview.forEach((s) => tally(against, s, v.result === 'W'));
  for (const v of views) {
    const won = v.result === 'W';
    v.me.brought.forEach((s) => tally(brought, s, won));
    v.me.leads.forEach((s) => tally(led, s, won));
    v.me.megas.forEach((s) => tally(mega, s, won));
    if (v.me.leads.length === 2) tally(pairs, [...v.me.leads].sort().join(' + '), won);
    for (const [mon, used] of Object.entries(v.me.moves)) {
      moves[mon] ||= {};
      for (const [move, n] of Object.entries(used)) moves[mon][move] = (moves[mon][move] || 0) + n;
    }
  }
  const rows = (map) => [...map.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
  return {
    games: views.length, matches: played.length, wins: played.filter((v) => v.result === 'W').length, brought: rows(brought), led: rows(led), pairs: rows(pairs),
    mega: rows(mega), against: rows(against), moves,
  };
}

const tally6 = (teams) => {
  const count = new Map();
  for (const s of teams.flat()) count.set(family(s), (count.get(family(s)) || 0) + 1);
  return (s) => count.get(family(s)) || 0;
};

// The most common Pokemon first. Ties go to the more common one overall, then by name,
// so reordering teams changes nothing.
export function slotSorter(teams, all = teams) {
  const here = tally6(teams), overall = tally6(all);
  return (team) => [...team].sort((a, b) =>
    here(b) - here(a) || overall(b) - overall(a) || family(a).localeCompare(family(b)));
}

// Speed control decides how a team plays, so it always sits at the far right.
export const SPEED_CONTROL = ['Whimsicott', 'Farigiraf', 'Indeedee', 'Indeedee-F', 'Tornadus', 'Talonflame'];

// Slot order for teams shown together: Mega Evolutions first, speed control last, and
// everything between by how common it is in the group, so shared Pokemon line up.
// Each entry is { species, megas }.
export function orderSlots(teams, all = teams) {
  const sort = slotSorter(teams.map((t) => t.species), all.map((t) => t.species));
  const speed = SPEED_CONTROL.map(family);
  return teams.map(({ species, megas = [] }) => {
    const mega = new Set(megas.map(family));
    const isSpeed = (s) => speed.includes(family(s));
    const front = sort(species.filter((s) => mega.has(family(s))));
    const back = species.filter((s) => !mega.has(family(s)) && isSpeed(s))
      .sort((a, b) => speed.indexOf(family(b)) - speed.indexOf(family(a)));
    const middle = sort(species.filter((s) => !mega.has(family(s)) && !isSpeed(s)));
    return [...front, ...middle, ...back];
  });
}

export const hasCore = (species, core) => {
  const have = new Set(species.map(family));
  return core.every((s) => have.has(family(s)));
};

// The group a new team belongs in: the one with the largest core it contains.
export const coreGroup = (folders, species) => folders
  .filter((f) => f.core?.length && !f.auto && hasCore(species, f.core))
  .sort((a, b) => b.core.length - a.core.length)[0];

const average = (teams) => {
  let total = 0, pairs = 0;
  teams.forEach((a, i) => teams.slice(i + 1).forEach((b) => { total += shared(a.species, b.species); pairs++; }));
  return pairs ? total / pairs : 0;
};

// Groups teams around a shared pair of Pokemon, taking the pair that covers the most teams
// first. Two teams only make a group if they share four. A team left over joins a group
// when it shares four with someone in it.
export function cluster(matchups) {
  let rest = [...matchups];
  const groups = [];
  for (;;) {
    const all = new Map(rest.flatMap((m) => m.species).map((s) => [family(s), s]));
    const keys = [...all.keys()].sort();
    let best = null;
    keys.forEach((x, i) => keys.slice(i + 1).forEach((y) => {
      const teams = rest.filter((m) => { const has = m.species.map(family); return has.includes(x) && has.includes(y); });
      if (teams.length < 2) return;
      const score = average(teams);
      if (teams.length < 3 && score < 4) return;
      if (!best || teams.length > best.teams.length || (teams.length === best.teams.length && score > best.score)) {
        best = { core: [all.get(x), all.get(y)], teams, score };
      }
    }));
    if (!best) break;
    groups.push(best);
    rest = rest.filter((m) => !best.teams.includes(m));
  }
  for (const m of rest) {
    const home = groups.find((g) => g.teams.some((o) => shared(o.species, m.species) >= 4));
    home?.teams.push(m);
  }
  return groups.map(({ core, teams }) => ({ core, teams }));
}

// Moves a team into a group, before or after another team, or to the end.
export function moveTeam(list, id, folderId, targetId = null, after = false) {
  if (id === targetId) return;
  const [item] = list.splice(list.findIndex((m) => m.id === id), 1);
  item.folderId = folderId;
  const at = list.findIndex((m) => m.id === targetId);
  if (at < 0) list.push(item);
  else list.splice(at + (after ? 1 : 0), 0, item);
}

// where is 'before', 'inside' or 'after' the target; no target means the end of the top level.
export function moveGroup(folders, id, targetId = null, where = 'inside') {
  for (let f = folders.find((x) => x.id === targetId); f; f = folders.find((x) => x.id === f.parentId)) {
    if (f.id === id) return; // a group cannot go inside itself
  }
  const [item] = folders.splice(folders.findIndex((f) => f.id === id), 1);
  const at = folders.findIndex((f) => f.id === targetId);
  item.parentId = at < 0 ? '' : where === 'inside' ? targetId : folders[at].parentId;
  if (at < 0 || where === 'inside') folders.push(item);
  else folders.splice(at + (where === 'after' ? 1 : 0), 0, item);
}

const samePicks = (a, b) =>
  a.length === b.length && a.map(family).sort().join() === b.map(family).sort().join();

// Which plan a game followed: the four brought (when all four were seen) and both leads.
export function planUsed(matchup, v) {
  return matchup.plans.findIndex((plan) => {
    const picks = plan.picks.filter(Boolean);
    if (picks.length < 2 || !samePicks(picks.slice(0, 2), v.me.leads)) return false;
    const seen = new Set(picks.map(family));
    return v.me.brought.every((s) => seen.has(family(s)));
  });
}

// Every opposing six you have played, with your record against it, worst first.
export function faced(views, matchups) {
  const map = new Map();
  for (const v of [...views].sort((a, b) => a.game.time - b.game.time)) {
    if (v.opp.preview.length !== 6) continue;
    const key = v.opp.preview.map(family).sort().join();
    const row = map.get(key) || { key, species: v.opp.preview, megas: new Set(), views: [] };
    v.opp.megas.forEach((s) => row.megas.add(s));
    row.name = v.opp.name; // the latest person you met with it
    row.views.push(v);
    map.set(key, row);
  }
  const rate = (row) => (row.matches ? row.wins / row.matches : 1);
  return [...map.values()].map((row) => {
    const played = matches(row.views);
    return {
      ...row, games: row.views.length, sets: sets(row.views).length, matches: played.length,
      wins: played.filter((v) => v.result === 'W').length, megas: [...row.megas],
      matchup: matchups.find((m) => sameTeam(m.species, row.species)),
    };
  }).sort((a, b) => rate(a) - rate(b) || b.matches - a.matches);
}

// A six you keep playing ranked with that is not saved as a team yet: the most recent first.
export function recentSix(views, dismissed = []) {
  const map = new Map();
  for (const v of views) {
    if (v.team || !v.known || v.me.preview.length !== 6 || v.me.ratingBefore == null) continue;
    const key = v.me.preview.map(family).sort().join();
    const found = map.get(key) || { key, games: 0, time: 0 };
    found.games++;
    if (v.game.time >= found.time) Object.assign(found, { time: v.game.time, view: v });
    map.set(key, found);
  }
  return [...map.values()].filter((f) => f.games >= 2 && !dismissed.includes(`six:${f.key}`))
    .sort((a, b) => b.time - a.time)[0] || null;
}

// A bad matchup: under half won, over enough games to mean something.
export const isTough = (row) => row.matches >= 3 && row.wins / row.matches < 0.5;

export const matchupFor = (matchups, v) =>
  matchups.find((m) => m.teamId === v.team?.id && sameTeam(m.species, v.opp.preview));

// Older notes hold every plan in one box, as "Plan A: ..." paragraphs. Each of those moves to
// its own plan; anything else stays as the general note.
export function splitNotes(matchup) {
  const general = [];
  for (const part of (matchup.notes || '').split(/\n\s*\n|\n(?=\s*(?:plan\s+[a-e]|note|general)\s*:)/i)) {
    const text = part.trim();
    if (!text) continue;
    const found = text.match(/^plan\s+([a-e])\s*:\s*([\s\S]*)$/i);
    const plan = found && matchup.plans['abcde'.indexOf(found[1].toLowerCase())];
    if (plan) plan.note = [plan.note, found[2].trim()].filter(Boolean).join('\n\n');
    else general.push(text.replace(/^(note|general)\s*:\s*/i, ''));
  }
  matchup.notes = general.join('\n\n');
  return matchup;
}

// Every note on a matchup as one piece of text.
export const allNotes = (m) => [...m.plans.map((p, i) => p.note && `Plan ${'ABCDE'[i]}: ${p.note}`), m.notes]
  .filter(Boolean).join('\n\n');
