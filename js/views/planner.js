import { h, sprite, row, attempt, select, toast, pageHeader, confirmDialog, drawer, moreMenu, actionBar, multiSearch, liquid } from '../ui.js';
import { state, save, uid } from '../store.js';
import { loadTeam, extractPasteLinks, isMatchPage, fetchMatchPage, pagePastes, isStandings, standingsPastes, fetchStandings } from '../paste.js';
import { orderSlots, cluster, shared, hasCore, coreGroup, moveTeam, moveGroup, sameTeam } from '../model.js';
import { family, find, megaFor } from '../dex.js';
import { activeTeam, teamPicker } from './replays.js';
import { PACKS } from '../starter.js';
import { openShare } from './share.js';

let openId = null; // the matchup whose editor is open
const folded = new Set(); // matchups showing only their name and team
let sheetShown = null; // so a redraw neither slides the editor in again nor loses its place
let sheetTop = 0;
let closeSheet = null;
const shutSheet = () => { openId = sheetShown = null; sheetTop = 0; document.documentElement.classList.remove('sheet-open'); };
window.addEventListener('hashchange', shutSheet);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openId && !document.querySelector('dialog[open]')) closeSheet?.();
});
const wanted = []; // Pokemon being searched for
let draft = { name: '', text: '', html: '' };
let cutoff = 8; // how far down a tournament's standings to import; 0 is everyone
let dragging = null; // { type: 'team' | 'group', id }
let clipboard = null;

const persist = async (render) => { await save(); render(); };

// The group with this name, made if there is none yet.
function groupNamed(team, name) {
  let group = state.folders.find((f) => f.teamId === team.id && f.name === name);
  if (!group) state.folders.push(group = { id: uid(), teamId: team.id, name, parentId: '', closed: false, auto: false, core: [] });
  return group;
}

async function addMatchup(team, input, name, { player = '', group = '' } = {}) {
  const { sets, title, url } = await loadTeam(input);
  if (sets.length !== 6) throw new Error('That team does not have six Pok\u00e9mon.');
  const species = sets.map((s) => s.species);
  const exists = state.matchups.find((m) => m.teamId === team.id && m.url && m.url === url);
  if (exists) {
    // A team imported before it had its full label or group picks them up now.
    if (player && exists.name === player) exists.name = name;
    if (group && !state.folders.some((f) => f.id === exists.folderId)) exists.folderId = groupNamed(team, group).id;
    return false;
  }
  const megas = sets.filter((x) => megaFor(x.species, x.item, x.moves)).map((x) => x.species);
  const home = group ? groupNamed(team, group) : coreGroup(state.folders.filter((f) => f.teamId === team.id), species);
  state.matchups.push({ id: uid(), teamId: team.id, name: name || title || species.slice(0, 2).join(' and '), url, species, megas, folderId: home?.id || '', plans: [{ picks: [] }], notes: '' });
  return true;
}

// Anything typed here is kept if the drawer is closed by clicking away.
function openAdd(team, render) {
  const name = h('input', { value: draft.name, placeholder: 'Name (optional)', 'aria-label': 'Name', oninput: (e) => { draft.name = e.target.value; } });
  const box = h('textarea', {
    value: draft.text, 'aria-label': 'Teams to add',
    placeholder: 'A paste link, a Victory Road tournament or World Cup match link, team text, or a results page you copied',
    oninput: (e) => { draft.text = e.target.value; showCutoff(); },
    onpaste: (e) => { draft.html = e.clipboardData.getData('text/html'); },
  });
  const clear = () => { draft = { name: '', text: '', html: '' }; };
  // Only a tournament page has placings to choose between.
  const choice = h('div', {});
  function showCutoff() {
    if (!isStandings(draft.text)) return choice.replaceChildren();
    choice.replaceChildren(h('span', { class: 'label' }, 'Which teams'),
      select([['8', 'Top 8'], ['16', 'Top 16'], ['32', 'Top 32'], ['64', 'Top 64'], ['0', 'Everyone']], String(cutoff),
        (v) => { cutoff = Number(v); showCutoff(); }, 'Which teams'));
  }
  showCutoff();
  let busy = false;
  const add = (close, button) => attempt(async () => {
    if (!box.value.trim()) throw new Error('Paste a team or a link first.');
    let html = draft.html;
    if (isMatchPage(box.value)) {
      toast('Reading the match page.');
      html = await fetchMatchPage(box.value.trim());
    }
    const isTeamText = box.value.includes('\n- ');
    // Page markup says whose team each link is; otherwise take the links as they come.
    let pastes = isTeamText || !html ? [] : standingsPastes(html);
    if (isStandings(box.value)) {
      toast('Reading the tournament page.');
      pastes = await fetchStandings(box.value);
      if (!pastes.length) throw new Error('There are no teams on that page yet.');
    }
    if (isStandings(box.value) && cutoff) pastes = pastes.filter((p) => p.place <= cutoff);
    if (!pastes.length && !isTeamText && html) pastes = pagePastes(html);
    if (!isTeamText && !pastes.length) pastes = extractPasteLinks(box.value, html).map((url) => ({ url, name: '' }));
    let added = 0, failed = 0;
    if (isMatchPage(box.value) && !pastes.length) throw new Error('There are no teams on that page yet.');
    if (!pastes.length) added += (await addMatchup(team, box.value, name.value.trim())) ? 1 : 0;
    else {
      if (pastes.length > 1) toast(`Reading ${pastes.length} teams.`);
      for (const [i, paste] of pastes.entries()) {
        button.textContent = `Adding ${i + 1} of ${pastes.length}`;
        const label = (pastes.length === 1 && name.value.trim()) || paste.label || paste.name;
        try { added += (await addMatchup(team, paste.url, label, { player: paste.name, group: paste.group })) ? 1 : 0; }
        catch { failed++; }
      }
    }
    toast(`Added ${added} ${added === 1 ? 'team' : 'teams'}.${failed ? ` ${failed} could not be read.` : ''}`);
    clear();
    close();
    await persist(render);
  });
  // A long import cannot be started twice.
  const submit = (close) => async (e) => {
    if (busy) return;
    busy = true;
    const button = e.currentTarget;
    button.disabled = true;
    await add(close, button)();
    busy = false;
    button.disabled = false;
    button.textContent = 'Add teams';
  };
  drawer({
    title: 'Add teams',
    body: [name, box, choice],
    footer: (close) => [
      h('button', { class: 'quiet', onclick: () => { clear(); close(); } }, 'Cancel'),
      h('button', { onclick: submit(close) }, 'Add teams'),
    ],
  });
}

// Ready-made packs, so a new planner does not start empty. Pick a pack, then pick from it.
function openStarters(team, render) {
  const close = drawer({
    title: 'Starter pack',
    body: h('div', { class: 'pick-list' }, PACKS.map((pack) => h('button', {
      class: 'pack', onclick: () => { close(); openPack(team, pack, render); },
    }, h('strong', {}, pack.name), h('span', { class: 'muted' }, `${pack.teams.length} teams`)))),
    footer: (done) => [h('button', { class: 'quiet', onclick: done }, 'Cancel')],
  });
}

function openPack(team, pack, render) {
  const mine = state.matchups.filter((m) => m.teamId === team.id);
  const offered = pack.teams.filter((s) => !mine.some((m) => m.url === s.url));
  const picked = new Set();
  let button;
  const count = () => {
    button.disabled = !picked.size;
    button.textContent = picked.size ? `Add ${picked.size} ${picked.size === 1 ? 'team' : 'teams'}` : 'Add teams';
    all.checked = picked.size === offered.length;
  };
  const boxes = offered.map((s) => h('input', {
    type: 'checkbox', onchange: (e) => { if (e.target.checked) picked.add(s); else picked.delete(s); count(); },
  }));
  const all = h('input', {
    type: 'checkbox',
    onchange: () => {
      boxes.forEach((box, i) => { box.checked = all.checked; if (all.checked) picked.add(offered[i]); else picked.delete(offered[i]); });
      count();
    },
  });
  const add = async (done) => {
    const group = groupNamed(team, pack.name);
    for (const s of offered.filter((x) => picked.has(x))) {
      state.matchups.push({ id: uid(), teamId: team.id, name: s.name, url: s.url, species: [...s.species], megas: [...s.megas], folderId: group.id, plans: [{ picks: [] }], notes: '' });
    }
    done();
    await persist(render);
    toast(`Added ${picked.size} ${picked.size === 1 ? 'team' : 'teams'}.`);
  };
  const close = drawer({
    title: pack.name,
    body: offered.length ? h('div', { class: 'pick-list adding' },
      h('label', { class: 'pick all' }, all, 'Select all'),
      offered.map((s, i) => h('label', { class: 'pick' }, boxes[i], h('span', {}, h('strong', {}, s.name), row(s.species, 'sm')))))
      : h('p', { class: 'muted' }, 'Every team in this pack is already in your planner.'),
    footer: (done) => {
      button = h('button', { onclick: () => add(done) }, 'Add teams');
      button.disabled = true;
      return [h('button', { class: 'quiet', onclick: () => { close(); openStarters(team, render); } }, 'Back'), button];
    },
  });
}

// Tick the teams to take out of the planner, several at once.
function openRemove(team, render) {
  const teams = state.matchups.filter((m) => m.teamId === team.id);
  const picked = new Set();
  let button;
  const count = () => {
    button.disabled = !picked.size;
    button.textContent = picked.size ? `Remove ${picked.size} ${picked.size === 1 ? 'team' : 'teams'}` : 'Remove teams';
    all.checked = picked.size === teams.length;
  };
  const boxes = teams.map((m) => h('input', {
    type: 'checkbox', onchange: (e) => { if (e.target.checked) picked.add(m.id); else picked.delete(m.id); count(); },
  }));
  const all = h('input', {
    type: 'checkbox',
    onchange: () => {
      boxes.forEach((box, i) => { box.checked = all.checked; if (all.checked) picked.add(teams[i].id); else picked.delete(teams[i].id); });
      count();
    },
  });
  const remove = async (close) => {
    const n = picked.size;
    const what = n === 1 ? teams.find((m) => picked.has(m.id)).name : `${n} teams`;
    if (!await confirmDialog(`This removes ${what} from your planner, with their plans and notes. Your replays are kept.`, 'Remove')) return;
    state.matchups = state.matchups.filter((m) => !picked.has(m.id));
    close();
    await persist(render);
    toast(`Removed ${n} ${n === 1 ? 'team' : 'teams'}.`);
  };
  drawer({
    title: 'Remove teams',
    body: h('div', { class: 'pick-list' },
      h('label', { class: 'pick all' }, all, 'Select all'),
      teams.map((m, i) => h('label', { class: 'pick' }, boxes[i], h('span', {}, h('strong', {}, m.name), row(m.species, 'sm'))))),
    footer: (close) => {
      button = h('button', { class: 'danger', onclick: () => remove(close) }, 'Remove teams');
      button.disabled = true;
      return [h('button', { class: 'quiet', onclick: close }, 'Cancel'), button];
    },
  });
}

// Remembers where everything was, so a regroup can be taken back.
const snapshot = (team) => {
  state.undo = {
    teamId: team.id,
    folders: structuredClone(state.folders.filter((f) => f.teamId === team.id)),
    places: Object.fromEntries(state.matchups.filter((m) => m.teamId === team.id).map((m) => [m.id, m.folderId])),
  };
};

function undoGrouping(render) {
  const { teamId, folders, places } = state.undo;
  state.folders = [...state.folders.filter((f) => f.teamId !== teamId), ...folders];
  for (const m of state.matchups) if (m.id in places) m.folderId = places[m.id];
  state.undo = null;
  persist(render);
}

// The Pokemon a group is built around, if its name or settings say.
const coreOf = (f) => {
  if (f.core) return f.core;
  const names = f.name.split(' and ');
  return names.length > 1 && names.every((n) => find(n).entry) ? names : [];
};

// Creates a group, or edits the one passed in.
function openGroup(render, current) {
  const team = activeTeam();
  const teams = state.matchups.filter((m) => m.teamId === team.id);
  const folders = state.folders.filter((f) => f.teamId === team.id);
  let parentId = '';
  const core = current ? [...coreOf(current)] : [];
  const name = h('input', { value: current?.name || '', placeholder: current ? 'Group name' : 'Name (optional with Pok\u00e9mon)', 'aria-label': 'Group name' });

  const counts = new Map();
  for (const s of teams.flatMap((m) => m.species)) counts.set(s, (counts.get(s) || 0) + 1);
  for (const s of core) if (!counts.has(s)) counts.set(s, 0); // still removable with no teams left
  const common = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
  const hint = current ? 'These are shown on the group. New teams with all of them join it.' : 'Pick Pok\u00e9mon to move every team that has all of them.';
  const matches = h('p', { class: 'muted', role: 'status' });
  const describe = () => {
    const n = teams.filter((m) => hasCore(m.species, core)).length;
    matches.textContent = current || !core.length ? hint : `${n} ${n === 1 ? 'team has' : 'teams have'} ${core.join(', ')}.`;
  };
  describe();
  const chips = common.map((s) => h('button', {
    type: 'button', class: core.includes(s) ? 'chip on' : 'chip', 'aria-pressed': String(core.includes(s)), title: s,
    onclick: (e) => {
      const i = core.indexOf(s);
      if (i < 0) core.push(s); else core.splice(i, 1);
      e.currentTarget.classList.toggle('on', i < 0);
      e.currentTarget.setAttribute('aria-pressed', String(i < 0));
      describe();
    },
  }, sprite(s, 'sm')));

  const where = h('div', {});
  const pickParent = () => where.replaceChildren(h('span', { class: 'label' }, 'Inside'),
    select([['', 'No group'], ...folders.map((f) => [f.id, folderPath(f)])], parentId, (id) => { parentId = id; pickParent(); }, 'Inside'));
  if (!current && folders.length) pickParent();

  let close;
  const submit = async () => {
    // A name that was only the old Pokemon follows the new ones.
    const typed = current && current.name === coreOf(current).join(' and ') && name.value.trim() === current.name ? '' : name.value.trim();
    const value = typed || core.join(' and ');
    if (!value) return toast('Give the group a name or pick its Pok\u00e9mon.');
    if (current) Object.assign(current, { name: value, auto: false, core: [...core] });
    else {
      snapshot(team);
      const folder = { id: uid(), teamId: team.id, name: value, parentId, closed: false, auto: false, core: [...core] };
      state.folders.push(folder);
      if (core.length) teams.filter((m) => hasCore(m.species, core)).forEach((m) => { m.folderId = folder.id; });
    }
    close();
    await persist(render);
  };
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  close = drawer({
    title: current ? 'Edit group' : 'New group',
    body: [name, h('span', { class: 'label' }, 'Pok\u00e9mon in this group'), matches, h('div', { class: 'palette' }, chips), where],
    footer: (done) => [
      h('button', { class: 'quiet', onclick: done }, 'Cancel'),
      h('button', { onclick: submit }, current ? 'Save' : 'Create group'),
    ],
  });
}

const folderPath = (f) => {
  const parent = state.folders.find((x) => x.id === f.parentId);
  return parent ? `${folderPath(parent)} / ${f.name}` : f.name;
};

const inside = (folderId, ancestorId) => {
  for (let f = state.folders.find((x) => x.id === folderId); f; f = state.folders.find((x) => x.id === f.parentId)) {
    if (f.id === ancestorId) return true;
  }
  return false;
};

// Groups this button made can be rebuilt; groups you named or nested things in are left alone.
const isAuto = (f) => (f.auto ?? coreOf(f).length > 0) && !state.folders.some((x) => x.parentId === f.id);

async function autoGroup(team, render) {
  const old = state.folders.filter((f) => f.teamId === team.id && isAuto(f));
  const ids = new Set(old.map((f) => f.id));
  const candidates = state.matchups.filter((m) => m.teamId === team.id
    && (!m.folderId || ids.has(m.folderId) || !state.folders.some((f) => f.id === m.folderId)));
  const groups = cluster(candidates);
  if (!groups.length) return toast('No ungrouped teams are similar enough.');
  snapshot(team);
  state.folders = state.folders.filter((f) => !ids.has(f.id));
  candidates.forEach((m) => { m.folderId = ''; });
  for (const { core, teams } of groups) {
    const folder = { id: uid(), teamId: team.id, name: core.join(' and '), parentId: '', closed: false, auto: true, core };
    state.folders.push(folder);
    teams.forEach((m) => { m.folderId = folder.id; });
  }
  await persist(render);
  toast('Teams regrouped. Use Undo grouping to go back.');
}

// Marks an element as somewhere the dragged team or group can land.
function dropTarget(el, render, place, apply) {
  const clear = () => el.classList.remove('drop-before', 'drop-after', 'drop-inside');
  el.addEventListener('dragover', (e) => {
    const where = dragging && place(e);
    if (!where) return;
    e.preventDefault();
    e.stopPropagation();
    clear();
    el.classList.add(`drop-${where}`);
  });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) clear(); });
  el.addEventListener('drop', (e) => {
    const where = dragging && place(e);
    clear();
    if (!where) return;
    e.preventDefault();
    e.stopPropagation();
    apply(where);
    dragging = null;
    document.body.classList.remove('dragging');
    persist(render);
  });
}

function draggable(el, type, id) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => {
    dragging = { type, id };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    setTimeout(() => document.body.classList.add('dragging'));
  });
  el.addEventListener('dragend', () => { dragging = null; document.body.classList.remove('dragging'); });
}

// How far down the element the pointer is, from 0 to 1.
const depth = (el, e) => { const r = el.getBoundingClientRect(); return (e.clientY - r.top) / r.height; };

function editor(team, m, render) {
  const mine = team.sets.map((s) => s.species);
  const folders = state.folders.filter((f) => f.teamId === team.id);
  const others = state.matchups.filter((o) => o.teamId === team.id && o.id !== m.id && o.plans.some((p) => p.picks.length));
  const similar = !m.plans.some((p) => p.picks.length) && others.find((o) => shared(o.species, m.species) >= 5);

  const plan = (p, i) => {
    const toggle = (species) => {
      if (p.picks.includes(species)) p.picks = p.picks.filter((s) => s !== species);
      else if (p.picks.length < 4) p.picks = [...p.picks, species];
      persist(render);
    };
    return h('div', { class: 'plan' },
      h('header', {}, h('h4', {}, `Plan ${'ABCDE'[i]}`),
        h('button', { class: 'link', onclick: () => { clipboard = [...p.picks]; toast('Plan copied.'); render(); } }, 'Copy'),
        clipboard ? h('button', { class: 'link', onclick: () => { p.picks = clipboard.filter((s) => mine.includes(s)); persist(render); } }, 'Paste') : null,
        m.plans.length > 1 ? h('button', { class: 'link danger', onclick: async () => {
          if (p.note && !await confirmDialog(`This removes Plan ${'ABCDE'[i]} and its note.`, 'Remove')) return;
          m.plans.splice(i, 1);
          persist(render);
        } }, 'Remove') : null),
      h('div', { class: 'slots' }, ['Lead', 'Lead', 'Back', 'Back'].map((label, n) =>
        h('div', { class: 'slot' }, sprite(p.picks[n], 'lg'), h('span', { class: 'muted' }, label)))),
      h('div', { class: 'palette', role: 'group', 'aria-label': 'Your Pok\u00e9mon' }, mine.map((s) =>
        h('button', { class: `chip${p.picks.includes(s) ? ' on' : ''}`, 'aria-pressed': String(p.picks.includes(s)), onclick: () => toggle(s) }, sprite(s)))),
      h('label', { class: 'note' }, `Plan ${'ABCDE'[i]} notes`, h('textarea', { rows: 3, value: p.note || '', onchange: async (e) => { p.note = e.target.value; await save(); } })));
  };

  return h('div', { class: 'editor' },
    similar ? h('div', { class: 'hint' }, `${similar.name} shares ${shared(similar.species, m.species)} Pok\u00e9mon with this team.`,
      h('button', { class: 'quiet', onclick: () => { m.plans = similar.plans.map((p) => ({ picks: [...p.picks], note: p.note || '' })); m.notes ||= similar.notes; persist(render); } }, 'Use its plan')) : null,
    m.plans.map(plan),
    m.plans.length < 5 ? h('button', { class: 'link add-plan', onclick: () => { m.plans.push({ picks: [] }); persist(render); } }, 'Add another plan') : null,
    h('label', { class: 'note general-note' }, 'General notes', h('textarea', { rows: 2, placeholder: 'Anything that applies to every plan', value: m.notes, onchange: async (e) => { m.notes = e.target.value; await save(); } })),
    h('div', { class: 'fields' },
      h('label', {}, 'Name', h('input', { value: m.name, onchange: (e) => { m.name = e.target.value.trim() || m.name; persist(render); } })),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Group'), select([['', 'No group'], ...folders.map((f) => [f.id, folderPath(f)])], m.folderId, (id) => { m.folderId = id; persist(render); }, 'Group'))));
}
// The editor in its side panel. The card stays in the list behind it.
function sheet(team, m, six, render, share) {
  const still = sheetShown === m.id;
  sheetShown = m.id;
  closeSheet = () => {
    document.activeElement?.blur(); // saves a note that is still being typed
    shutSheet();
    render();
  };
  const body = editor(team, m, render);
  body.addEventListener('scroll', () => { sheetTop = body.scrollTop; });
  const panel = h('aside', { class: `sheet${still ? ' still' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': m.name, tabindex: '-1' },
    h('header', { class: 'sheet-head' }, h('h2', {}, m.name),
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: () => closeSheet() }, '\u00d7'),
      h('div', { class: 'sheet-team' }, row(six),
        m.url ? h('a', { class: 'button quiet', href: m.url, target: '_blank', rel: 'noopener' }, 'Open paste') : null)),
    body,
    h('footer', { class: 'sheet-foot' },
      h('button', { class: 'danger outline', onclick: async () => {
        if (!await confirmDialog(`This deletes the matchup ${m.name} and its plans.`)) return;
        state.matchups = state.matchups.filter((x) => x !== m);
        shutSheet();
        persist(render);
      } }, 'Delete matchup'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'quiet', onclick: share }, 'Share plan'),
      h('button', { onclick: () => closeSheet() }, 'Done')));
  // Once it is on the page.
  queueMicrotask(() => { body.scrollTop = sheetTop; if (!still) panel.focus(); });
  return [h('div', { class: 'scrim', onclick: () => closeSheet() }), panel];
}

// Each plan is a row: who leads, who is at the back, and the note. --o is the order on a phone,
// where a plan's picks sit above its note. The general note goes underneath.
function summary(m) {
  const plans = m.plans.map((p, i) => ({ ...p, letter: 'ABCDE'[i] })).filter((p) => p.picks.length || p.note);
  if (!plans.length && !m.notes) return null;
  const at = (order, tag, cls, ...kids) => h(tag, { class: cls, style: `--o:${order}` }, kids);
  const picks = (list) => list.map((s) => sprite(s, 'sm'));
  return h('div', { class: 'lp-plans' },
    plans.length ? [at(0, 'i', 'lp-rule'), ['', 'Lead', 'Back', ''].map((label) => at(0, 'span', label ? 'lp-head' : 'lp-head lp-gap', label))] : null,
    plans.map((p, i) => {
      const n = (i + 1) * 10;
      return [
        i ? at(n, 'i', 'lp-rule') : null,
        at(n + 1, 'b', null, `Plan ${p.letter}`),
        at(n + 1, 'div', 'lp-pair lp-lead', picks(p.picks.slice(0, 2))),
        at(n + 1, 'div', 'lp-pair lp-back', picks(p.picks.slice(2))),
        at(n + 2, 'p', 'lp-note', p.note || ''),
      ];
    }),
    m.notes ? [plans.length ? at(998, 'i', 'lp-rule') : null, at(999, 'p', 'lp-note lp-general', plans.length ? h('b', {}, 'General') : null, m.notes)] : null);
}

// Takes every group away and leaves the teams.
async function removeAllGroups(team, render) {
  if (!await confirmDialog('This removes every group. All your teams are kept.', 'Remove groups')) return;
  snapshot(team);
  state.folders = state.folders.filter((f) => f.teamId !== team.id);
  for (const m of state.matchups) if (m.teamId === team.id) m.folderId = '';
  await persist(render);
}

export function planner({ render }) {
  const team = activeTeam();
  if (!team) return h('p', { class: 'empty-state' }, h('a', { href: '#/' }, 'Add your team'), ' to start planning.');
  const matchups = state.matchups.filter((m) => m.teamId === team.id);
  const folders = state.folders.filter((f) => f.teamId === team.id);

  // A group and its subgroups line up together; teams outside any group line up with each other.
  const rootOf = (id) => {
    let f = folders.find((x) => x.id === id);
    while (f && folders.some((x) => x.id === f.parentId)) f = folders.find((x) => x.id === f.parentId);
    return f?.id || '';
  };
  const order = new Map();
  for (const root of new Set(matchups.map((m) => rootOf(m.folderId)))) {
    const list = matchups.filter((m) => rootOf(m.folderId) === root);
    orderSlots(list, matchups).forEach((o, i) => order.set(list[i].id, o));
  }

  let visible = matchups;

  const mySix = orderSlots([{ species: team.sets.map((s) => s.species), megas: team.sets.filter((x) => megaFor(x.species, x.item, x.moves)).map((x) => x.species) }], matchups.length ? matchups : undefined)[0];

  // Plans go out in the order the planner shows them: each group, its subgroups first, then the rest.
  const inOrder = (list) => {
    const walk = (parent) => folders.filter((f) => (folders.some((x) => x.id === f.parentId) ? f.parentId : '') === parent)
      .flatMap((f) => [...walk(f.id), ...list.filter((m) => m.folderId === f.id).map((m) => [m, f.name])]);
    return [...walk(''), ...list.filter((m) => !folders.some((f) => f.id === m.folderId)).map((m) => [m, folders.length ? 'Unsorted' : ''])];
  };
  const share = (list, title, about) => openShare({
    team, title, about, mine: mySix,
    teams: inOrder(list).map(([matchup, group]) => ({ matchup, group, six: order.get(matchup.id) })),
  });

  const matchRow = (m) => {
    const plans = summary(m);
    const count = m.plans.filter((x) => x.picks.length || x.note).length;
    const edit = () => { openId = m.id; render(); };
    const shut = plans && folded.has(m.id);
    // With a plan, clicking the card folds it away; without one, it opens the editor.
    const press = () => {
      if (!plans) return edit();
      if (String(window.getSelection())) return; // someone is copying a note
      if (folded.has(m.id)) folded.delete(m.id); else folded.add(m.id);
      render();
    };
    const head = h('div', { class: `matchup-head${shut ? ' collapsed' : ''}`, onclick: (e) => { if (!e.target.closest('button.lp-open,button.lp-fold,button.name')) press(); } },
      h('span', { class: 'handle', 'aria-hidden': 'true' }),
      h('div', { class: 'lp-title' },
        plans ? h('button', { class: 'lp-fold', 'aria-expanded': String(!shut), 'aria-label': `${shut ? 'Show' : 'Hide'} plans for ${m.name}`, onclick: press }, shut ? '\u25b8' : '\u25be')
          : h('span', { class: 'lp-blank' }),
        h('button', { class: 'name', onclick: press }, m.name)),
      row(order.get(m.id), 'lg'),
      plans ? h('span', { class: 'lp-count' }, count > 1 ? `${count} plans` : count ? '1 plan' : 'Notes') : null,
      h('button', { class: 'quiet lp-open', onclick: edit }, plans ? 'Edit' : 'Add plan'),
      plans);
    draggable(head, 'team', m.id);
    const card = h('article', { class: 'matchup' }, head);
    dropTarget(card, render,
      (e) => (dragging.type === 'team' && dragging.id !== m.id ? (depth(card, e) < 0.5 ? 'before' : 'after') : null),
      (where) => moveTeam(state.matchups, dragging.id, folders.some((f) => f.id === m.folderId) ? m.folderId : '', m.id, where === 'after'));
    return card;
  };

  const removeGroup = async (f) => {
    if (!await confirmDialog(`This removes the group ${f.name}. Its teams are kept.`, 'Remove')) return;
    matchups.filter((m) => m.folderId === f.id).forEach((m) => { m.folderId = f.parentId; });
    folders.filter((x) => x.parentId === f.id).forEach((x) => { x.parentId = f.parentId; });
    state.folders = state.folders.filter((x) => x !== f);
    persist(render);
  };

  const folder = (f) => {
    const count = visible.filter((m) => inside(m.folderId, f.id)).length;
    if (wanted.length && !count) return null;
    const closed = f.closed && !wanted.length; // a search shows every match
    const toggle = () => { f.closed = !f.closed; persist(render); };
    const head = h('header', { onclick: (e) => { if (!e.target.closest('.dropdown')) toggle(); } },
      h('span', { class: 'handle', 'aria-hidden': 'true' }),
      h('button', { class: 'folder-name', 'aria-expanded': String(!closed), 'aria-label': `${f.name}, ${count} teams` },
        h('span', { class: 'chevron' }, closed ? '\u25b8' : '\u25be'),
        coreOf(f).length ? row(coreOf(f), 'sm') : null,
        coreOf(f).length && f.name === coreOf(f).join(' and ') ? null : h('span', { class: 'lq' }, liquid(f.name)),
        h('span', { class: 'count' }, count)),
      moreMenu(`Options for ${f.name}`, [
        ...(matchups.some((m) => inside(m.folderId, f.id))
          ? [{ label: 'Share group', pick: () => share(matchups.filter((m) => inside(m.folderId, f.id)), f.name, `against ${f.name}`) }] : []),
        { label: 'Edit', pick: () => openGroup(render, f) },
        { label: 'Remove group', danger: true, pick: () => removeGroup(f) },
      ]));
    draggable(head, 'group', f.id);
    dropTarget(head, render,
      (e) => {
        if (dragging.type === 'team') return 'inside';
        if (inside(f.id, dragging.id)) return null;
        const d = depth(head, e);
        return d < 0.3 ? 'before' : d > 0.7 ? 'after' : 'inside';
      },
      (where) => {
        if (dragging.type === 'group') moveGroup(state.folders, dragging.id, f.id, where);
        else moveTeam(state.matchups, dragging.id, f.id);
      });
    return h('section', { class: `folder${closed ? ' closed' : ''}` }, head,
      closed ? null : h('div', { class: 'folder-body' },
        folders.filter((x) => x.parentId === f.id).map(folder),
        visible.filter((m) => m.folderId === f.id).map(matchRow)));
  };

  const unsorted = (loose) => {
    const closed = state.unsortedClosed && !wanted.length;
    const toggle = () => { state.unsortedClosed = !state.unsortedClosed; persist(render); };
    const head = h('header', { onclick: toggle },
      h('button', { class: 'folder-name', 'aria-expanded': String(!closed) },
        h('span', { class: 'chevron' }, closed ? '\u25b8' : '\u25be'), 'Unsorted', h('span', { class: 'count' }, loose.length)));
    dropTarget(head, render, () => (dragging.type === 'team' ? 'inside' : null), () => moveTeam(state.matchups, dragging.id, ''));
    return h('section', { class: `folder${closed ? ' closed' : ''}` }, head,
      closed ? null : h('div', { class: 'folder-body' }, loose.map(matchRow)));
  };
  const out = h('div', { class: 'drop-out' }, 'Drop a group here to move it to the top level');
  dropTarget(out, render, () => (dragging.type === 'group' ? 'inside' : null), () => moveGroup(state.folders, dragging.id));

  const more = [
    { label: 'Group similar teams', pick: () => autoGroup(team, render) },
    ...(folders.length ? [{ label: 'Remove all groups', danger: true, pick: () => removeAllGroups(team, render) }] : []),
    { label: 'Remove teams', danger: true, pick: () => openRemove(team, render) },
  ];

  const species = [...new Set(matchups.flatMap((m) => m.species))].sort();
  for (let i = wanted.length - 1; i >= 0; i--) if (!species.includes(wanted[i])) wanted.splice(i, 1);
  const results = h('div', {});
  function draw() {
    visible = wanted.length ? matchups.filter((m) => hasCore(m.species, wanted)) : matchups;
    const loose = visible.filter((m) => !folders.some((f) => f.id === m.folderId));
    results.replaceChildren(...[
      folders.filter((f) => !folders.some((x) => x.id === f.parentId)).map(folder),
      folders.length ? [loose.length ? unsorted(loose) : null, out] : loose.map(matchRow),
      wanted.length && !visible.length ? h('p', { class: 'empty-state' }, `No team has ${wanted.join(' and ')}.`) : null,
    ].flat(Infinity).filter(Boolean));
  }
  draw();

  const opened = matchups.find((m) => m.id === openId);
  document.documentElement.classList.toggle('sheet-open', !!opened);
  const phone = window.matchMedia('(max-width:720px)').matches;
  // A phone has room for two buttons, so the rest go in the menu.
  const extra = matchups.length ? [
    { label: 'New group', pick: () => openGroup(render) },
    { label: 'Share all', pick: () => share(matchups, 'all plans', 'every matchup') },
  ] : [];

  return h('div', { class: 'lp' },
    pageHeader('Planner', teamPicker(render)),
    h('div', { class: 'your-team', title: team.name }, row(mySix, 'lg')),
    matchups.length ? multiSearch({ options: species, picked: wanted, onchange: draw, label: 'Search by Pok\u00e9mon' }) : null,
    results,
    matchups.length ? null : h('p', { class: 'empty-state' }, 'Add the teams you expect to face.'),
    actionBar(
      h('button', { onclick: () => openAdd(team, render) }, 'Add teams'),
      h('button', { class: 'quiet', onclick: () => openStarters(team, render) }, 'Starter pack'),
      phone ? null : extra.map((x) => h('button', { class: 'quiet', onclick: x.pick }, x.label)),
      state.undo?.teamId === team.id ? h('button', { class: 'quiet', onclick: () => undoGrouping(render) }, 'Undo grouping') : null,
      matchups.length ? moreMenu('More options', phone ? [...extra, ...more] : more) : null),
    opened ? sheet(team, opened, order.get(opened.id), render, () => share([opened], opened.name, `against ${opened.name}`)) : null);
}
