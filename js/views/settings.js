import { extensionSeen, sync } from '../showdown.js';
import { h, row, attempt, toast, pageHeader } from '../ui.js';
import { state, save, backup, restore } from '../store.js';
import { changeTeam, deleteTeam, deleteUnsaved, unsavedGames } from '../teams.js';
import { toID } from '../dex.js';

function download() {
  const url = URL.createObjectURL(new Blob([backup()], { type: 'application/json' }));
  h('a', { href: url, download: `vgc-backup-${new Date().toISOString().slice(0, 10)}.json` }).click();
  URL.revokeObjectURL(url);
}

// How to add the extension. The download only exists on the published website.
export function installSteps() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  return h('div', {},
    local ? null : h('p', {}, h('a', { class: 'button quiet', href: 'prankster-extension.zip', download: '' }, 'Download extension')),
    h('ol', { class: 'muted' },
      h('li', {}, local ? 'In Chrome, open chrome://extensions and turn on Developer mode.' : 'Unzip the download and keep the folder. In Chrome, open chrome://extensions and turn on Developer mode.'),
      h('li', {}, local ? 'Click Load unpacked and choose the extension folder.' : 'Click Load unpacked and choose the unzipped folder.'),
      h('li', {}, 'Reload this page and any open Showdown tab.')));
}

export function settings({ render }) {
  const entry = h('input', { 'aria-label': 'Showdown username', placeholder: 'Showdown username', required: true });
  const addName = attempt(async () => {
    const name = entry.value.trim();
    if (!name) return;
    if (state.usernames.some((n) => toID(n) === toID(name))) throw new Error('You have already added that name.');
    state.usernames.push(name);
    await save();
    toast(`Saved ${name}.`);
    render();
    if (await sync(3).catch(() => 0)) { toast('Imported recent public replays.'); render(); }
  });
  const removeName = async (name) => {
    state.usernames = state.usernames.filter((n) => n !== name);
    await save();
    toast(`Removed ${name}. Games already saved are kept.`);
    render();
  };

  const unsaved = unsavedGames().length;

  return h('div', { class: 'narrow' },
    pageHeader('Settings'),
    h('section', { class: 'card' }, h('h2', {}, 'Showdown usernames'),
      state.usernames.length ? h('ul', { class: 'names' }, state.usernames.map((name) => h('li', {}, name,
        h('button', { class: 'icon', 'aria-label': `Remove ${name}`, onclick: () => removeName(name) }, '\u00d7')))) : null,
      h('form', { class: 'inline', onsubmit: addName }, entry, h('button', {}, state.usernames.length ? 'Add another' : 'Save'))),
    h('section', { class: 'card' }, h('h2', {}, 'Teams'),
      state.teams.length ? state.teams.map((team) => h('div', { class: 'team-line' },
        h('input', { value: team.name, 'aria-label': 'Team name', onchange: async (e) => { team.name = e.target.value.trim() || team.name; await save(); } }),
        row(team.sets.map((s) => s.species)),
        h('span', { class: 'actions' },
          h('button', { class: 'link', onclick: () => changeTeam(team, render) }, 'Change team'),
          h('button', { class: 'link danger', onclick: () => deleteTeam(team, render) }, 'Delete')))) : h('p', { class: 'muted' }, 'No teams yet.')),
    unsaved ? h('section', { class: 'card' }, h('h2', {}, 'Games without a team'),
      h('p', { class: 'muted' }, `${unsaved} saved ${unsaved === 1 ? 'game was' : 'games were'} not played with one of your teams.`),
      h('button', { class: 'danger outline', onclick: () => deleteUnsaved(render) }, 'Delete these games')) : null,
    h('section', { class: 'card' }, h('h2', {}, 'Extension'),
      h('p', { class: 'muted' }, extensionSeen ? 'Connected. Battles you finish are sent here.'
        : 'Not detected in this browser. It saves your battles, including private ones, as you finish them.'),
      extensionSeen ? null : installSteps()),
    h('section', { class: 'card' }, h('h2', {}, 'Backup'),
      h('p', { class: 'muted' }, 'Your data lives only in this browser.'),
      h('div', { class: 'actions' }, h('button', { class: 'quiet', onclick: download }, 'Download backup'),
        h('label', { class: 'button quiet' }, 'Restore from file',
          h('input', { type: 'file', accept: '.json', hidden: true, onchange: attempt(async (e) => { await restore(await e.target.files[0].text()); toast('Restored.'); render(); }) })))));
}
