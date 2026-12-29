import { h, row, attempt, select, toast, sprite, pageHeader, confirmDialog, drawer, actionBar } from '../ui.js';
import { state, save, games, putGame, removeGame, uid } from '../store.js';
import { view, sets, matchupFor, planUsed, sameTeam, orderSlots, coreGroup, faced } from '../model.js';
import { addLink } from '../showdown.js';

const filters = { tab: 'all', team: null, result: '', opp: '', lead: '' };
const expanded = new Set();

export const allViews = () => games.map((g) => view(g, state.usernames, state.teams));
// Home sets the active team. Every page starts on it until you pick another to look at.
let viewing = null; // team picked on Planner or Stats
let seen; // the active team those picks were made under
const byId = (id) => state.teams.find((t) => t.id === id);
const home = () => byId(state.teamId) || state.teams[0];
function follow() {
  if (home()?.id === seen) return;
  seen = home()?.id;
  viewing = null;
  filters.team = null;
}
export const activeTeam = () => { follow(); return byId(viewing) || home(); };
export function lookAt(id) { follow(); viewing = id; filters.team = id; }

export function teamPicker(render) {
  if (state.teams.length < 2) return null;
  return select(state.teams.map((t) => [t.id, t.name]), activeTeam()?.id,
    (id) => { viewing = id; render(); }, 'Team');
}

const unique = (list) => [...new Set(list)].sort();
const isReviewed = (set) => set.games.every((v) => v.game.reviewed);
const current = (id) => games.find((g) => g.id === id);

// Writing a note without leaving the list. Clicking away keeps what was typed.
function noteDrawer({ title, context, value, onSave }) {
  const box = h('textarea', { value, 'aria-label': 'Note', placeholder: 'What happened, and what would you change?' });
  const save = () => { if (box.value.trim() !== value) onSave(box.value.trim()); };
  drawer({
    title,
    body: [context, box],
    dismiss: save,
    footer: (close) => [
      h('button', { class: 'quiet', onclick: close }, 'Cancel'),
      h('button', { onclick: () => { close(); save(); } }, 'Save note'),
    ],
  });
}

// Their six in the same order the planner uses.
const opponentOrder = (set) => {
  const first = set.games[0];
  const team = first.team || activeTeam();
  const planned = state.matchups.filter((m) => m.teamId === team?.id);
  const megas = [...set.games.flatMap((v) => v.opp.megas), ...(matchupFor(planned, first)?.megas || [])];
  return orderSlots([{ species: first.opp.preview, megas }], planned.length ? planned : [{ species: first.opp.preview }])[0];
};

function noteCell(text, open) {
  return text
    ? h('button', { class: 'note-text', title: 'Edit note', onclick: open }, text)
    : h('button', { class: 'link', onclick: open }, 'Add note');
}

const picks = (label, side) => {
  const back = side.brought.filter((s) => !side.leads.includes(s));
  return h('div', { class: 'side' }, h('span', { class: 'side-name' }, label),
    h('span', { class: 'team', title: 'Lead' }, side.leads.map((s) => sprite(s))),
    back.length ? [h('span', { class: 'plus', title: 'Leads, then back' }, '+'), h('span', { class: 'team', title: 'Back' }, back.map((s) => sprite(s)))] : null);
};

const score = (s) => h('span', {
  class: `score ${s.wins > s.losses ? 'win' : s.losses > s.wins ? 'loss' : ''}`,
  'aria-label': `${s.wins} wins, ${s.losses} losses`,
}, `${s.wins}-${s.losses}`);

function gameRow(v, matchup, render) {
  const used = matchup ? planUsed(matchup, v) : -1;
  const openNote = () => noteDrawer({
    title: `Game ${v.number} against ${v.opp.name}`,
    context: h('div', { class: 'sides' }, picks('You', v.me), picks('Them', v.opp)),
    value: v.game.note || '',
    onSave: async (text) => { await putGame({ ...current(v.game.id), note: text }); render(); },
  });
  return h('div', { class: 'game' },
    h('div', { class: 'game-title' },
      h('h4', {}, `Game ${v.number}`),
      h('span', { class: v.result === 'W' ? 'win' : v.result === 'L' ? 'loss' : 'muted' }, v.result === 'W' ? 'Won' : v.result === 'L' ? 'Lost' : 'Tie'),
      used >= 0 ? h('span', { class: 'muted' }, `Plan ${'ABCDE'[used]}`) : null),
    h('div', { class: 'sides' }, picks('You', v.me), picks('Them', v.opp)),
    h('div', { class: 'game-links' },
      v.game.url ? h('a', { href: v.game.url, target: '_blank', rel: 'noopener' }, 'Watch replay') : h('span', { class: 'muted' }, 'No link yet'),
      noteCell(v.game.note, openNote)));
}

const markSet = async (set, reviewed) => {
  for (const v of set.games) await putGame({ ...current(v.game.id), reviewed });
};

// Adds an opposing six to a team's planner.
export async function addOpponent(team, { species, megas, name }) {
  if (!team) throw new Error('Add your own team on the Home page first.');
  if (species.length !== 6) throw new Error('This replay does not show all six of their Pok\u00e9mon.');
  const home = coreGroup(state.folders.filter((f) => f.teamId === team.id), species);
  state.matchups.push({ id: uid(), teamId: team.id, name: name || 'Opponent', url: '', species: [...species], megas: [...megas], folderId: home?.id || '', plans: [{ picks: [] }], notes: '' });
  await save();
}

const saveOpponent = (v) => addOpponent(v.team || activeTeam(), { species: v.opp.preview, megas: v.opp.megas, name: v.opp.name });

// Opposing teams met in two or more sets that have no plan yet.
function repeatPrompt(views, render) {
  const found = state.teams.flatMap((team) => faced(views.filter((v) => v.team?.id === team.id), state.matchups.filter((m) => m.teamId === team.id))
    .filter((r) => r.sets > 1 && !r.matchup && !state.dismissed.includes(`${team.id}:${r.key}`))
    .map((r) => ({ ...r, team })));
  const next = found.sort((a, b) => b.sets - a.sets)[0];
  if (!next) return null;
  return h('aside', { class: 'card prompt' },
    h('p', {}, h('strong', {}, `You've played this team ${next.sets} times and it isn't in your planner.`),
      h('span', { class: 'muted' }, ` You won ${next.wins} of ${next.games} games.`)),
    row(orderSlots([{ species: next.species, megas: next.megas }])[0]),
    h('div', { class: 'actions' },
      h('button', { class: 'quiet', onclick: attempt(async () => { await addOpponent(next.team, next); toast('Added to your planner.'); render(); }) }, 'Add to planner'),
      h('button', { class: 'link', onclick: async () => { state.dismissed.push(`${next.team.id}:${next.key}`); await save(); render(); } }, 'Not now')));
}

async function deleteSet(set, render) {
  const many = set.games.length > 1;
  if (!await confirmDialog(`This deletes ${many ? `all ${set.games.length} games in this set` : 'this game'} and any notes on ${many ? 'them' : 'it'}. It can't be undone.`)) return;
  for (const v of set.games) await removeGame(v.game.id);
  delete state.setNotes[set.id];
  expanded.delete(set.id);
  await save();
  render();
}

function setCard(set, render) {
  const first = set.games[0];
  const open = expanded.has(set.id);
  const matchup = matchupFor(state.matchups, first);
  const reviewed = isReviewed(set);
  const notes = [state.setNotes[set.id], ...set.games.map((v) => v.game.note && `G${v.number}: ${v.game.note}`)].filter(Boolean);
  const toggle = () => { if (open) expanded.delete(set.id); else expanded.add(set.id); render(); };
  const known = matchup || state.matchups.some((m) => m.teamId === (first.team || activeTeam())?.id && sameTeam(m.species, first.opp.preview));

  return h('article', { class: `card set${open ? ' open' : ''}` },
    h('button', { class: 'set-head', 'aria-expanded': String(open), onclick: toggle },
      h('span', { class: 'opponent' }, h('strong', {}, first.opp.name || 'Unknown opponent'),
        h('span', { class: 'muted' }, new Date(set.time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
          reviewed ? ', reviewed' : '')),
      row(opponentOrder(set)),
      score(set),
      h('span', { class: 'toggle', 'aria-hidden': 'true' }),
      notes.length ? h('span', { class: 'preview' },
        h('span', {}, notes[0]), notes.length > 1 ? h('b', {}, `+${notes.length - 1}`) : null) : null),
    open ? h('div', { class: 'set-body' },
      set.games.map((v) => gameRow(v, matchup, render)),
      set.games.length > 1 ? h('div', { class: 'set-note' }, h('h4', {}, 'Set note'),
        noteCell(state.setNotes[set.id], () => noteDrawer({
          title: `Set against ${first.opp.name}`,
          value: state.setNotes[set.id] || '',
          onSave: async (text) => { state.setNotes[set.id] = text; await save(); render(); },
        }))) : null,
      matchup?.notes ? h('div', { class: 'set-note' }, h('h4', {}, 'Your plan'), h('p', {}, matchup.notes)) : null,
      h('footer', {},
        h('button', { class: 'danger outline', onclick: attempt(() => deleteSet(set, render)) }, set.games.length > 1 ? 'Delete set' : 'Delete game'),
        h('span', { class: 'spacer' }),
        known ? h('span', { class: 'muted' }, 'Opponent is in your planner')
          : h('button', { class: 'quiet', onclick: attempt(async () => { await saveOpponent(first); toast('Added to your planner.'); render(); }) }, 'Save opposing team'),
        reviewed ? null : h('button', { class: 'quiet', onclick: attempt(async () => { await markSet(set, true); render(); }) }, 'Mark reviewed'))) : null);
}

function openAddReplay(render) {
  const box = h('textarea', { 'aria-label': 'Replay links', placeholder: 'Paste one or more Showdown replay links' });
  const submit = (close) => attempt(async () => {
    const links = box.value.split(/\s+/).filter(Boolean);
    if (!links.length) throw new Error('Paste a replay link first.');
    let added = 0;
    const failed = [];
    for (const link of links) {
      try { added += (await addLink(link)) ? 1 : 0; } catch { failed.push(link); }
    }
    toast(`Added ${added} ${added === 1 ? 'game' : 'games'}.${failed.length ? ` ${failed.length} could not be read.` : ''}`);
    if (failed.length) box.value = failed.join('\n');
    else close();
    render();
  });
  drawer({
    title: 'Add replays',
    body: box,
    footer: (close) => [h('button', { class: 'quiet', onclick: close }, 'Cancel'), h('button', { onclick: submit(close) }, 'Add replays')],
  });
}

export function replays({ render }) {
  const views = allViews();
  follow();
  // A team that has since been deleted falls back to the active one.
  if (filters.team === null || (filters.team && filters.team !== 'none' && !byId(filters.team))) filters.team = home()?.id || '';
  const mine = (v) => !filters.team || (filters.team === 'none' ? !v.team : v.team?.id === filters.team);
  const all = sets(views).filter((s) => s.games.some(mine)); // the tabs count this team only
  const todo = all.filter((s) => !isReviewed(s));
  const done = all.filter(isReviewed);
  // Wins and losses are about the whole set; the other filters match any game in it.
  const outcome = (s) => (s.wins > s.losses ? 'W' : s.losses > s.wins ? 'L' : 'T');
  const shown = (filters.tab === 'review' ? todo : filters.tab === 'reviewed' ? done : all).filter((s) => (!filters.result || outcome(s) === filters.result) && s.games.some((v) =>
    mine(v) &&
    (!filters.opp || v.opp.preview.includes(filters.opp)) &&
    (!filters.lead || v.me.leads.includes(filters.lead))));

  const tab = (id, label, n) => h('button', {
    class: `tab${filters.tab === id ? ' on' : ''}`,
    onclick: () => { filters.tab = id; render(); },
  }, label, h('span', { class: 'count' }, n));

  const filter = (key, label, options) => select([['', label], ...options], filters[key], (v) => { filters[key] = v; render(); }, label);

  return h('div', {},
    pageHeader('Replays'),
    h('nav', { class: 'tabs' }, tab('all', 'All', all.length), tab('review', 'To review', todo.length), tab('reviewed', 'Reviewed', done.length)),
    repeatPrompt(views, render),
    h('div', { class: 'filters' },
      state.teams.length ? filter('team', 'All teams', [...state.teams.map((t) => [t.id, t.name]), ['none', 'No saved team']]) : null,
      filter('result', 'Any result', [['W', 'Wins'], ['L', 'Losses']]),
      filter('opp', 'Any opponent Pok\u00e9mon', unique(views.flatMap((v) => v.opp.preview)).map((s) => [s, s])),
      filter('lead', 'Any lead', unique(views.flatMap((v) => v.me.leads)).map((s) => [s, s]))),
    shown.length ? shown.map((s) => setCard(s, render)) : h('p', { class: 'empty-state' }, 'No games here.'),
    actionBar(
      h('button', { onclick: () => openAddReplay(render) }, 'Add replays')));
}
