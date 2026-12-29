import { lookAt } from './replays.js';
import { h, row, attempt, percent, toast, pageHeader, moreMenu } from '../ui.js';
import { renameTeam, changeTeam, deleteTeam, offerCopy } from '../teams.js';
import { recentSix } from '../model.js';
import { state, save, uid, games } from '../store.js';
import { loadTeam } from '../paste.js';
import { sync } from '../showdown.js';
import { view } from '../model.js';

export async function addTeam(input, name) {
  const { sets, title, url } = await loadTeam(input);
  if (sets.length !== 6) throw new Error(`Found ${sets.length} Pok\u00e9mon. A team needs six.`);
  const team = { id: uid(), name: name || title || `Team ${state.teams.length + 1}`, url, sets };
  state.teams.push(team);
  state.teamId = team.id;
  await save();
  return team;
}

export function home({ render }) {
  const views = games.map((g) => view(g, state.usernames, state.teams));
  const username = h('input', { name: 'username', value: state.usernames[0] || '', placeholder: 'Showdown username', required: true, 'aria-label': 'Showdown username' });
  const paste = h('textarea', { rows: 3, placeholder: 'Pok\u00e9paste link or team text', required: !state.teams.length, 'aria-label': 'Pok\u00e9paste link or team text' });

  const submit = attempt(async () => {
    const name = username.value.trim();
    if (name) state.usernames = [name, ...state.usernames.slice(1)];
    const added = paste.value.trim() ? await addTeam(paste.value) : null;
    await save();
    if (added) await offerCopy(added);
    await render();
    if (await sync(3).catch(() => 0)) { toast('Imported your recent public replays.'); await render(); }
  });

  const active = state.teams.find((t) => t.id === state.teamId) || state.teams[0];
  const card = (team) => {
    const mine = views.filter((v) => v.team?.id === team.id);
    const wins = mine.filter((v) => v.result === 'W').length;
    return h('article', { class: 'card team-card' },
      h('header', {}, h('div', { class: 'team-name' }, h('h3', {}, team.name),
        team.id === active?.id && state.teams.length > 1 ? h('span', { class: 'badge' }, 'Active') : null,
        moreMenu(`Options for ${team.name}`, [
        { label: 'Rename', pick: () => renameTeam(team, render) },
        { label: 'Change team', pick: () => changeTeam(team, render) },
        { label: 'Delete team', danger: true, pick: () => deleteTeam(team, render) },
      ])),
        h('span', { class: 'muted' }, mine.length ? `${mine.length} games, ${percent(wins, mine.length)} won` : 'No games yet')),
      row(team.sets.map((s) => s.species), 'lg'),
      h('div', { class: 'actions' },
        h('a', { class: 'button quiet', href: '#/planner', onclick: () => lookAt(team.id) }, 'Planner'),
        h('a', { class: 'button quiet', href: '#/replays', onclick: () => lookAt(team.id) }, 'Replays'),
        team.id === active?.id ? null : h('button', { class: 'link', onclick: async () => { state.teamId = team.id; await save(); toast(`${team.name} is now your active team.`); render(); } }, 'Make active')));
  };

  const form = h('section', { class: 'card' },
    h('h2', {}, state.teams.length ? 'Add a team' : 'Your details'),
    h('form', { onsubmit: submit }, username, paste, h('button', {}, state.teams.length ? 'Add team' : 'Show my team')));

  const recent = recentSix(views, state.dismissed);
  const suggestion = recent && h('aside', { class: 'card prompt' },
    h('p', {}, h('strong', {}, "You've been using this six recently."), h('span', { class: 'muted' }, ` ${recent.games} ranked games.`)),
    row(recent.view.me.preview, 'lg'),
    h('div', { class: 'actions' },
      h('button', { class: 'quiet', onclick: attempt(async () => {
        const me = recent.view.me;
        const sets = me.sheet.length === 6 ? me.sheet : me.preview.map((species) => ({ species, item: '', moves: [] }));
        const team = { id: uid(), name: `Team ${state.teams.length + 1}`, url: '', sets };
        state.teams.push(team);
        state.teamId = team.id;
        await save();
        await offerCopy(team);
        await render();
        renameTeam(team, render);
      }) }, 'Save as a team'),
      h('button', { class: 'link', onclick: async () => { state.dismissed.push(`six:${recent.key}`); await save(); render(); } }, 'Not now')));

  return h('div', {},
    pageHeader('Home'),
    h('p', { class: 'lead' }, 'Replay saver and matchup planner.',
      state.teams.length ? null : ' Enter your Showdown name and team to get started.'),
    suggestion,
    state.teams.length ? h('section', {}, h('h2', {}, 'Your teams'),
      h('p', { class: 'muted' }, 'Each six you use has its own planner, replays and stats.'),
      state.teams.filter((t) => !t.archived).sort((a, b) => (b === active) - (a === active)).map(card)) : null,
    form,
    state.teams.length ? null : h('section', { class: 'steps' },
      [['Planner', 'Add the teams you face. Choose your four and keep notes for each one.'],
        ['Replays', 'Your Showdown games are saved here by set, with what both sides brought.']]
        .map(([title, text]) => h('div', {}, h('h3', {}, title), h('p', { class: 'muted' }, text)))));
}
