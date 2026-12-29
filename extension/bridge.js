// Runs on the app's page and passes waiting games to it.
let ready = false;

async function send() {
  if (!ready) return;
  const all = await chrome.storage.local.get(null);
  const items = Object.entries(all)
    .filter(([k]) => k.startsWith('game:'))
    .map(([, v]) => v)
    .sort((a, b) => a.key.localeCompare(b.key)); // a game sorts before its link
  window.postMessage({ type: 'vgc-games', items }, location.origin);
}

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  // Only the companion app sends this, so other local pages never receive games.
  if (event.data?.type === 'vgc-ready' && document.querySelector('meta[name=application-name]')?.content === 'vgc-companion') { ready = true; send(); }
  if (event.data?.type === 'vgc-ack') chrome.storage.local.remove(event.data.keys.map((k) => `game:${k}`));
});

// The app asks for a match page; only the extension can fetch it.
window.addEventListener('message', async (event) => {
  if (event.source !== window || event.data?.type !== 'vgc-page' || !ready) return;
  const { url } = event.data;
  window.postMessage({ type: 'vgc-page-started', url }, location.origin);
  let answer;
  try { answer = await chrome.runtime.sendMessage({ type: 'page', url }); } catch { /* reloaded since this page opened */ }
  window.postMessage({ type: 'vgc-page-result', url, html: answer?.html || '', error: answer?.error || '', stale: !answer }, location.origin);
});

chrome.storage.onChanged.addListener((changes) => {
  if (Object.values(changes).some((c) => c.newValue)) send();
});
