// Everything you can do to one of your own teams.
import { h, attempt, toast, drawer, confirmDialog } from './ui.js';
import { state, save, uid, games, removeGames } from './store.js';
import { loadTeam } from './paste.js';
import { view, shared, sameTeam } from './model.js';
import { family } from './dex.js';

const speciesOf = (team) => team.sets.map((s) => s.species);
const views = () => games.map((g) => view(g, state.usernames, state.teams));

export function renameTeam(team, render) {
  const name = h('input', { value: team.name, 'aria-label': 'Team name' });
  let close;
  const submit = async () => {
    if (!name.value.trim()) return toast('Give the team a name.');
    team.name = name.value.trim();
    close();
    await save();
    render();
  };
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  close = drawer({
    title: 'Rename team',
    body: name,
    footer: (done) => [h('button', { class: 'quiet', onclick: done }, 'Cancel'), h('button', { onclick: submit }, 'Rename')],
  });
  name.select();
}

// Copies one team's matchups and groups to another, dropping picks the new six lacks.
export function copyPlanner(from, to) {
  const ids = new Map(state.folders.filter((f) => f.teamId === from.id).map((f) => [f.id, uid()]));
  state.folders.push(...state.folders.filter((f) => f.teamId === from.id).map((f) => ({
    ...structuredClone(f), id: ids.get(f.id), teamId: to.id, parentId: ids.get(f.parentId) || '',
  })));
  const mine = speciesOf(to);
  state.matchups.push(...state.matchups.filter((m) => m.teamId === from.id).map((m) => ({
    ...structuredClone(m), id: uid(), teamId: to.id, folderId: ids.get(m.folderId) || '',
    plans: m.plans.map((p) => ({ ...p, picks: p.picks.filter((s) => mine.includes(s)) })),
  })));
}

// When a new team is five or more of a planned one, offers to bring its planner across.
export async function offerCopy(team) {
  if (state.matchups.some((m) => m.teamId === team.id)) return;
  const near = state.teams.find((t) => t.id !== team.id && shared(speciesOf(t), speciesOf(team)) >= 5
    && state.matchups.some((m) => m.teamId === t.id));
  if (!near) return;
  const n = shared(speciesOf(near), speciesOf(team));
  if (!await confirmDialog(`This team shares ${n} Pok\u00e9mon with ${near.name}. Copy its matchups and plans across?`,
    { title: 'Copy the planner?', action: 'Copy plans', cancel: 'Start empty', danger: false })) return;
  copyPlanner(near, team);
  await save();
}

// A changed six becomes a new team, so old results stay with the old one.
export function changeTeam(team, render) {
  const box = h('textarea', { 'aria-label': 'New team', placeholder: 'New Pok\u00e9paste link or team text' });
  const submit = (close) => attempt(async () => {
    if (!box.value.trim()) throw new Error('Paste the new team first.');
    const { sets, url } = await loadTeam(box.value);
    if (sets.length !== 6) throw new Error('A team needs six Pok\u00e9mon.');
    const same = sameTeam(sets.map((s) => s.species), speciesOf(team));
    if (same) Object.assign(team, { sets, url });
    else {
      const next = { id: uid(), name: `${team.name} (new)`, sets, url };
      state.teams.push(next);
      copyPlanner(team, next);
      state.teamId = next.id;
    }
    close();
    await save();
    toast(same ? 'Team updated.' : 'Saved as a new team with your plans copied.');
    render();
  });
  drawer({
    title: `Change ${team.name}`,
    body: [h('p', { class: 'muted' }, 'The same six just updates items and moves. A different six is saved as a new team and this one keeps its history.'), box],
    footer: (close) => [h('button', { class: 'quiet', onclick: close }, 'Cancel'), h('button', { onclick: submit(close) }, 'Save changes')],
  });
}

export async function deleteTeam(team, render) {
  const theirs = views().filter((v) => v.team?.id === team.id).map((v) => v.game.id);
  const wipe = h('input', { type: 'checkbox' });
  const extra = theirs.length ? h('label', { class: 'check' }, wipe, `Also delete its ${theirs.length} saved ${theirs.length === 1 ? 'game' : 'games'}`) : null;
  if (!await confirmDialog(`This deletes ${team.name} and its planner. ${theirs.length ? 'Its games are kept unless you tick the box.' : ''}`,
    { action: 'Delete team', extra })) return;
  state.teams = state.teams.filter((t) => t !== team);
  state.matchups = state.matchups.filter((m) => m.teamId !== team.id);
  state.folders = state.folders.filter((f) => f.teamId !== team.id);
  if (state.undo?.teamId === team.id) state.undo = null;
  if (state.teamId === team.id) state.teamId = state.teams[0]?.id || null;
  // Do not turn straight round and suggest saving the same six again.
  state.dismissed.push(`six:${speciesOf(team).map(family).sort().join()}`);
  if (wipe.checked) await removeGames(theirs);
  await save();
  toast(`Deleted ${team.name}.`);
  render();
}

export const unsavedGames = () => views().filter((v) => !v.team).map((v) => v.game.id);

export async function deleteUnsaved(render) {
  const ids = unsavedGames();
  if (!await confirmDialog(`This deletes ${ids.length} saved ${ids.length === 1 ? 'game' : 'games'} not played with one of your teams, and their notes. It can't be undone.`,
    { action: 'Delete games' })) return;
  await removeGames(ids);
  toast(`Deleted ${ids.length} ${ids.length === 1 ? 'game' : 'games'}.`);
  render();
}
