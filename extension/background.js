// Fetches a match page for the app, which a website is not allowed to do by itself.
const ALLOWED = /^https:\/\/(www\.)?worldcupvgc\.com\/matches\/[a-z0-9-]+\/?$/i;

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.type !== 'page' || !ALLOWED.test(message.url)) return false;
  fetch(message.url)
    .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`the site answered ${res.status}`))))
    .then((html) => reply({ html }), (error) => reply({ error: error.message }));
  return true; // the answer comes later
});
