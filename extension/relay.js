// Keeps captured games in the extension until the app has them.
window.addEventListener('message', (event) => {
  if (event.source !== window || event.data?.type !== 'vgc-capture') return;
  const { item } = event.data;
  chrome.storage.local.set({ [`game:${item.key}`]: item });
});
