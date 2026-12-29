// Runs inside the Showdown page. Watches the messages the server sends, keeps each
// battle's log, and when one of your battles ends, hands it on and uploads the replay.
(() => {
  const rooms = new Map(); // roomid -> { lines, sent }
  const uploads = new Set(); // replay ids waiting for their link
  const toID = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const post = (item) => window.postMessage({ type: 'vgc-capture', item }, location.origin);

  function finish(roomid, room) {
    const app = window.app;
    const me = app.user.get('name');
    const played = room.lines.some((l) => {
      const p = l.split('|');
      return p[1] === 'player' && toID(p[3]) === toID(me);
    });
    if (!played) return console.info('[VGC companion] not saved, you were watching');
    const id = roomid.replace(/^battle-/, '').replace(/-[a-z0-9]+pw$/, '');
    post({ key: id, id, log: room.lines.join('\n'), me, time: Date.now() });
    console.info(`[VGC companion] battle saved: ${id}`);
    uploads.add(id);
    app.send('/savereplay', roomid);
    setTimeout(() => uploads.delete(id), 30000);
  }

  function inspect(data) {
    if (!data.startsWith('>battle-')) return;
    const [head, ...lines] = data.split('\n');
    const roomid = head.slice(1);
    if (lines.some((l) => l.startsWith('|init|'))) rooms.set(roomid, { lines: [], sent: false });
    const room = rooms.get(roomid) || rooms.set(roomid, { lines: [], sent: false }).get(roomid);
    room.lines.push(...lines.filter((l) => !l.startsWith('|request|'))); // your private team data stays out
    if (!room.sent && lines.some((l) => l.startsWith('|win|') || l === '|tie' || l.startsWith('|tie|'))) {
      room.sent = true;
      setTimeout(() => finish(roomid, room), 2500); // lets the rating lines arrive
    }
  }

  // Keeps the link if this is one of our own uploads.
  function claim(full) {
    const id = [...uploads].find((x) => full === x || full.startsWith(`${x}-`));
    if (!id) return false; // anything else, including uploads you asked for
    uploads.delete(id);
    post({ key: `${id}:url`, id, url: `https://replay.pokemonshowdown.com/${full}` });
    return true;
  }

  // The server's "your replay has been uploaded" popup.
  function uploaded(data) {
    if (!data.startsWith('|popup|') || !data.includes('replay has been uploaded')) return false;
    const link = data.match(/https:\/\/replay\.pokemonshowdown\.com\/([a-z0-9-]+)/);
    return !!link && claim(link[1]);
  }

  function hook() {
    const app = window.app;
    if (!app?.receive || !app.user) return setTimeout(hook, 300);
    const receive = app.receive;
    app.receive = function (data) {
      try {
        if (typeof data === 'string') {
          if (uploaded(data)) return undefined; // nothing for you to close
          inspect(data);
        }
      } catch (e) { console.warn('[VGC companion]', e); }
      return receive.apply(this, arguments);
    };
    // Some servers have the page do the upload, which ends in this popup instead.
    const addPopup = app.addPopup;
    app.addPopup = function (type, data) {
      if (type && type === window.ReplayUploadedPopup && claim(String(data?.id || ''))) return undefined;
      return addPopup.apply(this, arguments);
    };
    console.info('[VGC companion] capture is on');
  }
  hook();
})();
