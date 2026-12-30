// The panel for sending plans to someone.
import { h, toast, attempt, drawer } from '../ui.js';
import { state, save } from '../store.js';
import { sameTeam } from '../model.js';
import { allViews } from './replays.js';
import { payload, link, file, watchable, describe } from '../share.js';

const count = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

// teams: [{ matchup, group, six }]. One team lets you choose its replays one by one.
export function openShare({ team, title, about, mine, teams }) {
  const views = allViews().filter((v) => v.team?.id === team.id);
  const found = teams.map(({ matchup }) => watchable(views.filter((v) => sameTeam(v.opp.preview, matchup.species))));
  const reviewed = (set) => set.games.some((g) => g.game.reviewed);
  const single = teams.length === 1;
  const chosen = new Set(single ? found[0].filter(reviewed) : []);
  let notes = true;
  let allReviewed = false;

  const name = h('input', { value: state.shareName, placeholder: 'Optional', maxlength: 40, autocomplete: 'off' });
  const preview = h('span', { class: 'muted' });
  const showName = () => { preview.textContent = name.value.trim() ? `Shown as "${name.value.trim()}'s game plan${single ? '' : 's'}"` : `Shown as "${team.name}"`; };
  name.addEventListener('input', showName);
  showName();

  const tick = (checked, onchange, heading, sub) => h('label', { class: 'pick' },
    h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) }),
    h('span', {}, h('strong', {}, heading), h('span', { class: 'muted' }, sub)));

  const replayChoices = () => {
    if (!single) {
      const n = new Set(found.flat().filter(reviewed).map((s) => s.id)).size;
      return n ? [tick(false, (on) => { allReviewed = on; }, 'Include reviewed replays', n === 1 ? '1 match' : `${n} matches`)] : [];
    }
    return found[0].length ? [h('h3', {}, 'Replays against this team'), ...found[0].map((set) => {
      const d = describe(set);
      const noted = set.games.filter((g) => g.game.note).length;
      return tick(chosen.has(set), (on) => { if (on) chosen.add(set); else chosen.delete(set); }, `${d.result} against ${d.opponent}`,
        [d.when, count(set.games.filter((g) => g.game.url).length, 'game'), noted ? `${noted} with notes` : ''].filter(Boolean).join(', '));
    })] : [h('p', { class: 'muted fine' }, 'No replays against this team yet.')];
  };

  const output = h('div', {});
  const build = async () => {
    state.shareName = name.value.trim();
    await save();
    return payload({
      owner: state.shareName, teamName: team.name, about, mine, notes, setNotes: state.setNotes,
      teams: teams.map((t, i) => ({ ...t, sets: single ? found[0].filter((s) => chosen.has(s)) : allReviewed ? found[i].filter(reviewed) : [] })),
    });
  };

  const copy = attempt(async () => {
    const url = await link(await build());
    const long = url.length > 2000 ? ' It is long, so some chat apps such as Discord may refuse it. The file works there.' : '';
    try {
      await navigator.clipboard.writeText(url);
      output.replaceChildren(h('p', { class: 'muted fine' }, `Link copied.${long}`));
      toast('Link copied.');
    } catch {
      const box = h('textarea', { class: 'share-link', readonly: true, 'aria-label': 'Link' }, url);
      output.replaceChildren(h('p', { class: 'muted fine' }, `Copy this link.${long}`), box);
      box.select();
    }
  });

  const download = attempt(async () => {
    const data = await build();
    const url = URL.createObjectURL(new Blob([await file(data)], { type: 'text/html' }));
    const slug = `${data.heading} ${title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    h('a', { href: url, download: `${slug || 'game-plans'}.html` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  drawer({
    title: `Share ${title}`,
    body: h('div', { class: 'share-options' },
      h('label', { class: 'share-name' }, 'Your name', name, preview),
      h('div', { class: 'pick-list' }, tick(true, (on) => { notes = on; }, 'Include notes', 'Plan, general and replay notes')),
      replayChoices(),
      h('p', { class: 'muted fine' }, 'Anyone with the link or file can read it, and watch any replay you attach, private ones too.'),
      output),
    footer: () => [
      h('button', { class: 'quiet', onclick: download }, 'Download file'),
      h('button', { onclick: copy }, 'Copy link'),
    ],
  });
}
