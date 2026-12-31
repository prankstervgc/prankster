import { h, toast, liquid } from './ui.js';
import { setDex, DATA_URL } from './dex.js';
import { open, state, getMeta, putMeta } from './store.js';
import { sync, listenForExtension } from './showdown.js';
import { home } from './views/home.js';
import { replays } from './views/replays.js';
import { statsView } from './views/stats.js';
import { planner } from './views/planner.js';
import { settings } from './views/settings.js';

const app = document.getElementById('app');
const routes = { '': home, replays, stats: statsView, planner, settings };

for (const a of document.querySelectorAll('.top nav a')) {
  a.classList.add('lq');
  a.replaceChildren(...liquid(a.textContent.trim()));
}

function render() {
  const [, name = ''] = location.hash.split('/');
  for (const a of document.querySelectorAll('.top nav a')) {
    a.classList.toggle('on', a.getAttribute('href') === `#/${name}`);
  }
  const y = window.scrollY;
  app.replaceChildren((routes[name] || home)({ render }));
  window.scrollTo(0, y);
}

// Species data is refreshed when online and kept for when it is not.
async function loadDex() {
  const cached = await getMeta('dex');
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error();
    const data = await res.json();
    setDex(data);
    await putMeta('dex', data);
  } catch {
    if (!cached) throw new Error('Could not load Pok\u00e9mon data. Check your connection and reload.');
    setDex(cached);
  }
}

// Picks up new public games while the app is open. The extension does not rely on this.
let busy = false;
async function check() {
  if (busy || document.hidden || !state.usernames.length) return;
  busy = true;
  try {
    const n = await sync(1);
    if (n) {
      toast(n === 1 ? 'New game added.' : `${n} new games added.`);
      if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) render();
    }
  } catch { /* offline: try again later */ }
  busy = false;
}

try {
  await open();
  navigator.storage?.persist?.(); // asks the browser not to clear saved games to free up space
  await loadDex();
  window.addEventListener('hashchange', () => { document.querySelectorAll('dialog').forEach((d) => d.remove()); window.scrollTo(0, 0); render(); });
  render();
  listenForExtension(render);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  setInterval(check, 30000);
  check();
} catch (error) {
  app.replaceChildren(h('p', { class: 'empty-state' }, error.message));
}
