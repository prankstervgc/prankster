// Draws a shared game plan. A plain script, so it also works inside a downloaded file.
// Everything in the data may come from a stranger's link: it is only ever shown as text,
// apart from sprite and replay addresses, which are checked.
(() => {
  const app = document.getElementById('app');
  const SPRITE = /^(img\/sprites\/Menu_Champs_[A-Za-z0-9%_().'-]+\.png|data:image\/png;base64,[A-Za-z0-9+/=]+)$/;
  const REPLAY = /^https:\/\/replay\.pokemonshowdown\.com\/[a-z0-9-]+$/;

  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids.flat().filter(Boolean));
    return node;
  };

  async function unpack(text) {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(stream).text());
  }

  function draw(data) {
    const src = (s) => (SPRITE.test(data.img?.[s] || '') ? data.img[s] : '');
    const mon = (s) => (src(s) ? el('img', { src: src(s), alt: s, title: s }) : el('span', { className: 'name-only', textContent: s }));
    const pair = (label, two) => el('div', {}, el('small', { textContent: label }),
      el('div', { className: 'pair' }, [0, 1].map((i) => (two[i] ? el('span', {}, mon(two[i])) : el('span', { className: 'open-slot', title: 'Open slot' })))));
    const side = (who, [leads, brought]) => {
      const back = brought.filter((s) => !leads.includes(s));
      return el('div', { className: 'side' }, el('small', { textContent: who }), leads.map(mon), back.length ? el('em', { textContent: '+' }) : null, back.map(mon));
    };
    // Plans shared before the match note had its own field carry "date, against name. note" in one line.
    const heading = (r) => {
      if (r.opponent !== undefined) return r;
      const [, date = '', opponent = '', note = ''] = /^([^,]*), against (.*?)(?:\. ([\s\S]*))?$/.exec(r.when || '') || [];
      return { ...r, date, opponent, note };
    };
    const match = (r) => {
      const tone = r.result.startsWith('Won') ? ' won' : r.result.startsWith('Lost') ? ' lost' : '';
      return el('div', { className: 'match' },
        el('div', { className: 'mhead' }, el('span', { className: `score${tone}`, textContent: r.result }),
          r.opponent ? el('strong', { textContent: `vs ${r.opponent}` }) : null, el('time', { textContent: r.date })),
        r.note ? el('div', { className: 'takeaway' }, el('h4', { textContent: 'Match notes' }), el('p', { textContent: r.note })) : null,
        el('div', { className: 'games' }, r.games.map((g) => el('div', { className: 'game' },
          el('strong', { textContent: `Game ${g.number}, ${g.outcome}` }),
          el('div', {}, side('You', g.me), side('Them', g.them)),
          REPLAY.test(g.url) ? el('a', { href: g.url, target: '_blank', rel: 'noopener noreferrer', textContent: 'Watch replay' }) : null,
          g.note ? el('p', { textContent: g.note }) : null))));
    };
    const replays = (list) => el('div', { className: 'replays' }, el('h3', { textContent: 'Replays' }), list.map((r) => match(heading(r))));

    const card = (team) => {
      const noted = team.plans.some((p) => p.note);
      const empty = !team.plans.length && !team.note && !team.replays?.length;
      const node = el('details', {},
        el('summary', {}, el('strong', { textContent: team.name }), el('span', { className: 'six' }, team.six.map(mon)), el('span', { className: 'chev' })),
        el('div', { className: 'body' },
          team.plans.length ? el('div', { className: `plans${noted ? ' noted' : ''}` }, team.plans.map((p) => el('div', { className: 'plan' },
            el('b', { textContent: `Plan ${p.letter}` }),
            el('div', { className: 'picks' }, pair('Lead', p.picks.slice(0, 2)), el('i'), pair('Back', p.picks.slice(2, 4))),
            p.note ? el('p', { className: 'pnote', textContent: p.note }) : null))) : null,
          team.note ? el('div', { className: 'general' }, noted ? el('b', { textContent: 'General' }) : null, el('p', { textContent: team.note })) : null,
          team.replays?.length ? replays(team.replays) : null,
          empty ? el('span', { className: 'empty', textContent: 'No plan yet.' }) : null));
      node.dataset.text = `${team.name} ${team.six.join(' ')}`.toLowerCase();
      return node;
    };

    const sections = [...new Set(data.teams.map((t) => t.group))].map((group) => {
      const teams = data.teams.filter((t) => t.group === group);
      return el('section', {}, group && data.teams.length > 1 ? el('h2', {}, group, el('span', { textContent: String(teams.length) })) : null, teams.map(card));
    });
    const none = el('p', { className: 'empty', textContent: 'No plans match that.', hidden: true });
    const search = el('input', { type: 'search', placeholder: 'Search a Pok\u00e9mon or team name', ariaLabel: 'Search a Pok\u00e9mon or team name', autocomplete: 'off' });
    search.addEventListener('input', () => {
      const words = search.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
      let any = false;
      for (const section of sections) {
        let here = false;
        for (const node of section.querySelectorAll('details')) {
          node.hidden = !words.every((w) => node.dataset.text.includes(w));
          here ||= !node.hidden;
        }
        section.hidden = !here;
        any ||= here;
      }
      none.hidden = any;
    });

    document.title = data.heading;
    app.replaceChildren(
      el('h1', { textContent: data.heading }), el('p', { className: 'sub', textContent: data.sub }),
      el('div', { className: 'six mine' }, data.mine.map(mon)),
      data.teams.length > 5 ? el('div', { className: 'search' }, search) : '',
      ...sections, none,
      el('footer', {}, 'Made with ', el('a', { href: 'https://prankstervgc.github.io/prankster/', textContent: 'prankster' })));
    const first = app.querySelector('details');
    if (first) first.open = true;
  }

  // Short links name a saved copy (?s=). Older, long links carry the plans themselves (#d=).
  async function packed() {
    const id = new URLSearchParams(location.search).get('s');
    if (!id) return new URLSearchParams(location.hash.slice(1)).get('d');
    const res = await fetch('https://bnztnasoqnswzhoiwhay.supabase.co/rest/v1/rpc/get_share', {
      method: 'POST',
      headers: { apikey: 'sb_publishable_rMDRBseyXbp1cgMx790NRw_z4BkHtNv', 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_id: id }),
    });
    return res.json();
  }

  async function show() {
    try {
      const data = window.SHARE || await unpack(await packed());
      if (data.v !== 1) throw new Error('unknown');
      draw(data);
    } catch {
      app.replaceChildren(el('h1', { textContent: 'This link does not work' }),
        el('p', { className: 'sub', textContent: 'Part of it may be missing. Ask for it again, or for the file.' }));
    }
  }
  window.addEventListener('hashchange', show);
  show();
})();
