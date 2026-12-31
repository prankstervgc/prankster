import { h, row, attempt, percent, toast, pageHeader, moreMenu } from '../ui.js';
import { renameTeam, changeTeam, deleteTeam, offerCopy } from '../teams.js';
import { recentSix } from '../model.js';
import { state, save, uid, games } from '../store.js';
import { loadTeam } from '../paste.js';
import { sync, extensionSeen } from '../showdown.js';
import { installSteps } from './settings.js';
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
  // Opening a team's planner or replays makes it the active team.
  const activate = async (team) => { state.teamId = team.id; await save(); };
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
        h('a', { class: 'button quiet', href: '#/planner', onclick: () => activate(team) }, 'Planner'),
        h('a', { class: 'button quiet', href: '#/replays', onclick: () => activate(team) }, 'Replays'),
        team.id === active?.id ? null : h('button', { class: 'link', onclick: async () => { state.teamId = team.id; await save(); toast(`${team.name} is now your active team.`); render(); } }, 'Make active')));
  };

  const fields = h('form', { onsubmit: submit }, username, paste, h('button', {}, state.teams.length ? 'Add team' : 'Show my team'));

  // Shown until there is a team and the extension has answered, or until it is hidden.
  const setup = !state.setupHidden && (!state.teams.length || !extensionSeen);
  const step = (n, title, done, ...body) => h('li', { class: `card step${done ? ' done' : ''}` },
    h('h3', {}, h('span', { class: 'number', 'aria-hidden': 'true' }, done ? '\u2713' : n), title, done ? h('span', { class: 'muted' }, 'Done') : null),
    body);
  const steps = setup && h('section', {},
    h('h2', {}, 'Get set up'),
    h('ol', { class: 'setup' },
      step(1, 'Add your Showdown name and team', state.teams.length > 0,
        state.teams.length ? null : [h('p', { class: 'muted' }, 'Your recent public replays are brought in straight away.'), fields]),
      step(2, 'Add the Chrome extension', extensionSeen,
        extensionSeen ? null : [
          h('p', { class: 'muted' }, 'It records the battles you play on Showdown, private ones too, and sends them here. After each battle it also has Showdown save a replay, which others can find unless a player ticked \u201cDon\u2019t allow spectators\u201d. It works in Chrome on a computer.'),
          installSteps()]),
      step(3, 'Play on Showdown', games.length > 0 && extensionSeen,
        h('p', { class: 'muted' }, 'Play as normal. Each battle shows up in Replays when it ends. Use Planner to prepare for the teams you expect to face.'))),
    state.teams.length ? h('button', { class: 'link', onclick: async () => { state.setupHidden = true; await save(); render(); } }, 'Hide these steps') : null);
  const form = setup && !state.teams.length ? null : h('section', { class: 'card' }, h('h2', {}, 'Add a team'), fields);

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

  return h('div', { class: 'narrow' },
    pageHeader('Home'),
    h('p', { class: 'lead' }, 'Saves your Showdown replays and helps you plan matchups.'),
    steps,
    suggestion,
    state.teams.length ? h('section', {}, h('h2', {}, 'Your teams'),
      h('p', { class: 'muted' }, 'Each six you use has its own planner, replays and stats.'),
      state.teams.filter((t) => !t.archived).sort((a, b) => (b === active) - (a === active)).map(card)) : null,
    form,
    state.setupHidden ? h('button', { class: 'link', onclick: async () => { state.setupHidden = false; await save(); render(); } }, 'Show setup steps') : null);
}
