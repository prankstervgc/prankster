// Run with: node --test tests/
// Uses live Showdown data and a public replay, so it needs a connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setDex, identity, spriteId, megaFor, DATA_URL } from '../js/dex.js';
import { parsePaste, extractPasteLinks } from '../js/paste.js';
import { parseLog } from '../js/log.js';
import { view, sets, stats, orderSlots, planUsed, cluster, moveTeam, moveGroup, coreGroup, faced, isTough, recentSix, splitNotes } from '../js/model.js';
import { parseLink } from '../js/showdown.js';

const dex = await (await fetch(DATA_URL)).json();
setDex(dex);

test('Megas count as their base Pokemon and keep their own sprite', () => {
  assert.equal(identity('Charizard-Mega-Y'), 'Charizard');
  assert.equal(identity('Floette-Mega'), 'Floette-Eternal');
  assert.equal(spriteId('Charizard-Mega-Y'), 'charizard-megay');
  assert.equal(megaFor('Raichu', 'Raichunite X'), 'Raichu-Mega-X');
  assert.equal(megaFor('Charizard', 'Leftovers'), null);
});

test('every Mega has a sprite', { timeout: 120000 }, async () => {
  const names = Object.values(dex).filter((e) => /Mega/.test(e.forme || '')).map((e) => e.name);
  const missing = [];
  for (let i = 0; i < names.length; i += 8) {
    await Promise.all(names.slice(i, i + 8).map(async (name) => {
      const res = await fetch(`https://play.pokemonshowdown.com/sprites/gen5/${spriteId(name)}.png`, { method: 'HEAD' });
      if (!res.ok) missing.push(name);
    }));
  }
  assert.deepEqual(missing, []);
});

test('paste text is read, with nicknames, gender and items', () => {
  const sets6 = parsePaste('Zed (Charizard) (M) @ Charizardite Y\nAbility: Blaze\n- Heat Wave\n\nFloette-Eternal (F) @ Floettite\n- Protect');
  assert.deepEqual(sets6.map((s) => [s.species, s.item]), [['Charizard', 'Charizardite Y'], ['Floette-Eternal', 'Floettite']]);
  assert.deepEqual(extractPasteLinks('see https://pokepast.es/abc123', '<a href="https://pokepast.es/def456">x</a>').length, 2);
});

test('replay links keep their private code', () => {
  assert.equal(parseLink('https://replay.pokemonshowdown.com/gen9x-12-abc9pw?p2').path, 'gen9x-12-abc9pw');
  assert.equal(parseLink('https://replay.pokemonshowdown.com/gen9x-12-abc9pw').id, 'gen9x-12');
});

const replay = await (await fetch('https://replay.pokemonshowdown.com/gen9championsvgc2026regmdbo3-2724274080.json')).json();

test('a real replay parses into teams, leads, Megas and a winner', () => {
  const log = parseLog(replay.log);
  assert.equal(log.finished, true);
  for (const side of Object.values(log.sides)) {
    assert.equal(side.preview.length, 6);
    assert.equal(side.leads.length, 2);
    assert.ok(side.brought.length >= 2 && side.brought.length <= 4);
    assert.ok(Object.keys(side.moves).length > 0);
  }
  assert.ok(log.sides.p1.megas.includes('Charizard'));
  assert.equal(log.bestOf.game, 1);

  const me = log.sides.p1.name;
  const team = { id: 't', sets: log.sides.p1.preview.map((s) => ({ species: identity(s) })) };
  const v = view({ id: 'a', log: replay.log, time: 1 }, [me], [team]);
  assert.equal(v.team, team);
  assert.equal(sets([v])[0].games.length, 1);
  assert.equal(stats([v]).games, 1);
  const plan = { plans: [{ picks: [...v.me.leads, ...v.me.brought.filter((s) => !v.me.leads.includes(s))] }] };
  assert.equal(planUsed(plan, v), 0);
});

test('shared Pokemon keep their slots and the odd one goes last', () => {
  const [a, b] = orderSlots([
    { species: ['Pelipper', 'Charizard', 'Garchomp', 'Kingambit', 'Sneasler', 'Milotic'] },
    { species: ['Milotic', 'Sneasler', 'Incineroar', 'Garchomp', 'Charizard', 'Kingambit'] },
  ]);
  assert.deepEqual(a.slice(0, 4), b.slice(0, 4));
  assert.ok(a.includes('Pelipper') && b.includes('Incineroar'));
});

test('grouping gathers every team around its most shared pair', () => {
  const team = (id, ...species) => ({ id, species });
  const groups = cluster([
    team('a', 'Raichu', 'Rillaboom', 'Arcanine', 'Gholdengo', 'Milotic', 'Salamence'),
    team('b', 'Raichu', 'Rillaboom', 'Arcanine', 'Gholdengo', 'Primarina', 'Staraptor'),
    team('c', 'Raichu', 'Rillaboom', 'Incineroar', 'Volcarona', 'Primarina', 'Floette'),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].teams.length, 3);
});

test('teams and groups can be moved, but not inside themselves', () => {
  const teams = [{ id: 'a', folderId: '' }, { id: 'b', folderId: 'f' }];
  moveTeam(teams, 'a', 'f', 'b', true);
  assert.deepEqual(teams.map((t) => [t.id, t.folderId]), [['b', 'f'], ['a', 'f']]);

  const folders = [{ id: 'x', parentId: '' }, { id: 'y', parentId: 'x' }, { id: 'z', parentId: '' }];
  moveGroup(folders, 'x', 'y', 'inside');
  assert.equal(folders.find((f) => f.id === 'x').parentId, '');
  moveGroup(folders, 'z', 'x', 'before');
  assert.deepEqual(folders.map((f) => f.id), ['z', 'x', 'y']);
});

test('Megas lead, speed control ends, and core groups catch new teams', () => {
  const [order] = orderSlots([{ species: ['Whimsicott', 'Garchomp', 'Charizard', 'Kingambit', 'Floette-Eternal', 'Basculegion'], megas: ['Charizard', 'Floette-Eternal'] }]);
  assert.deepEqual(order.slice(0, 2).sort(), ['Charizard', 'Floette-Eternal']);
  assert.equal(order.at(-1), 'Whimsicott');
  const folders = [{ core: ['Kingambit', 'Sneasler'] }, { core: ['Kingambit', 'Sneasler', 'Basculegion'] }];
  assert.equal(coreGroup(folders, ['Sneasler', 'Kingambit', 'Basculegion']), folders[1]);
  assert.equal(coreGroup(folders, ['Kingambit']), undefined);
});

test('opposing teams are tallied by their six, with bad matchups marked', () => {
  const six = ['Raichu', 'Rillaboom', 'Arcanine', 'Gholdengo', 'Milotic', 'Salamence'];
  const game = (result, setId, time) => ({ result, setId, game: { time }, opp: { name: 'x', preview: six, megas: [] } });
  const [row] = faced([game('L', 'a', 1), game('L', 'a', 2), game('W', 'b', 3)], [{ species: [...six].reverse() }]);
  // one match lost and one won, so it is not tough however many games the loss took
  assert.deepEqual([row.games, row.matches, row.wins, row.sets, !!row.matchup, isTough(row)], [3, 2, 1, 2, true, false]);
  const [bad] = faced([game('L', 'a', 1), game('L', 'b', 2), game('L', 'c', 3)], []);
  assert.equal(isTough(bad), true);
});

test('an unsaved six is suggested after two ranked games', () => {
  const six = ['Raichu', 'Rillaboom', 'Arcanine', 'Gholdengo', 'Milotic', 'Salamence'];
  const game = (rating, time) => ({ known: true, team: null, game: { time }, me: { preview: six, ratingBefore: rating } });
  assert.equal(recentSix([game(1100, 1), game(null, 2)]), null);
  const found = recentSix([game(1100, 1), game(1120, 2)]);
  assert.equal(found.games, 2);
  assert.equal(recentSix([game(1100, 1), game(1120, 2)], [`six:${found.key}`]), null);
});

test('one box of notes splits into a note for each plan, keeping the rest', () => {
  const m = splitNotes({ notes: 'Plan A: lead fast.\n\nPlan B: wait.\nNote: watch speed.\n\nPlan C: no such plan', plans: [{ picks: [] }, { picks: [] }] });
  assert.deepEqual(m.plans.map((p) => p.note), ['lead fast.', 'wait.']);
  assert.equal(m.notes, 'watch speed.\n\nPlan C: no such plan');
  assert.equal(splitNotes({ notes: 'Just a thought', plans: [] }).notes, 'Just a thought');
});
