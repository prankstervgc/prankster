import { h, sprite, row, attempt, toast, percent, pageHeader } from '../ui.js';
import { stats, faced, isTough, planUsed, orderSlots } from '../model.js';
import { state } from '../store.js';
import { allViews, activeTeam, teamPicker, addOpponent } from './replays.js';

let tab = 'matchups';

export function statsView({ render }) {
  const team = activeTeam();
  const views = allViews().filter((v) => v.team && v.team.id === team?.id);
  const data = stats(views);

  const matchups = () => {
    const rows = faced(views, state.matchups.filter((m) => m.teamId === team?.id));
    const tough = rows.filter(isTough).length;
    const line = (r) => {
      const usedA = r.matchup ? r.views.filter((v) => planUsed(r.matchup, v) === 0).length : 0;
      return h('article', { class: `card versus${isTough(r) ? ' tough' : ''}` },
        h('div', { class: 'who-faced' }, h('strong', {}, r.matchup?.name || r.name || 'Opponent'),
          isTough(r) ? h('span', { class: 'loss' }, 'Tough matchup') : null),
        row(orderSlots([{ species: r.species, megas: r.megas }])[0]),
        h('div', { class: 'versus-rate' }, h('b', { class: r.wins * 2 < r.games ? 'loss' : 'win' }, percent(r.wins, r.games)),
          h('span', { class: 'muted' }, `${r.wins} of ${r.games} ${r.games === 1 ? 'game' : 'games'}`)),
        h('div', { class: 'versus-plan' }, r.matchup
          ? h('span', { class: 'muted' }, `Plan A used ${usedA} of ${r.games}`)
          : h('button', { class: 'quiet', onclick: attempt(async () => { await addOpponent(team, r); toast('Added to your planner.'); render(); }) }, 'Add to planner')));
    };
    if (!rows.length) return [h('p', { class: 'muted' }, 'No opposing teams yet.')];
    return [h('p', { class: 'muted' }, tough
      ? `${tough} tough ${tough === 1 ? 'matchup' : 'matchups'}: under half won across 3 or more games.`
      : 'A matchup is marked tough when you win under half of 3 or more games.'), ...rows.map(line)];
  };

  const table = (title, rows, label = 'Win rate') => h('section', { class: 'card' }, h('h2', {}, title),
    rows.length ? h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Games'), h('th', {}, label))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('td', {}, h('span', { class: 'who' }, r.key.split(' + ').map((s) => sprite(s)), h('span', {}, r.key))),
        h('td', {}, r.games),
        h('td', {}, h('span', { class: 'bar' }, h('i', { style: `width:${(r.wins / r.games) * 100}%` })), percent(r.wins, r.games))))))
      : h('p', { class: 'muted' }, 'No games yet.'));

  const moves = () => Object.entries(data.moves).map(([mon, used]) => {
    const total = Object.values(used).reduce((a, b) => a + b, 0);
    return h('section', { class: 'card' }, h('h2', { class: 'who' }, sprite(mon), mon),
      h('table', {}, h('tbody', {}, Object.entries(used).sort((a, b) => b[1] - a[1]).map(([move, n]) =>
        h('tr', {}, h('td', {}, move), h('td', {}, `${n} uses`),
          h('td', {}, h('span', { class: 'bar' }, h('i', { style: `width:${(n / total) * 100}%` })), percent(n, total)))))));
  });

  const content = {
    team: () => [table('When you bring it', data.brought), table('When you lead it', data.led),
      data.mega.length ? table('When it Mega Evolves', data.mega) : null],
    leads: () => [table('Lead pairs', data.pairs)],
    against: () => [table('Against each Pok\u00e9mon', data.against)],
    moves,
    matchups,
  };

  return h('div', {},
    pageHeader('Stats', teamPicker(render)),
    h('p', { class: 'big' }, data.games ? `${percent(data.wins, data.games)} won across ${data.games} games` : 'Stats appear after your first game.'),
    h('nav', { class: 'tabs' }, [['matchups', 'Matchups'], ['team', 'Your Pok\u00e9mon'], ['leads', 'Leads'], ['against', 'Opponents'], ['moves', 'Moves']].map(([id, label]) =>
      h('button', { class: `tab${tab === id ? ' on' : ''}`, onclick: () => { tab = id; render(); } }, label))),
    content[tab]());
}
