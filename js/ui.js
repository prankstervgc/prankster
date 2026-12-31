// Small DOM helpers. Text from pastes and logs is only ever set as text, never as HTML.
import { spriteUrls } from './dex.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'href' && /^\s*javascript:/i.test(v)) continue; // a saved link must never run code
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="26" fill="none" stroke="#999" stroke-width="4" stroke-dasharray="8 8"/></svg>');

export function sprite(species, size = 'md') {
  if (!species) return h('span', { class: `mon ${size} empty` });
  const urls = spriteUrls(species);
  const img = h('img', { class: `mon ${size}`, draggable: 'false', alt: species, title: species, src: urls.shift() || PLACEHOLDER });
  img.addEventListener('error', () => { if (img.src !== PLACEHOLDER) img.src = urls.shift() || PLACEHOLDER; });
  return img;
}

// A label with the hover effect: the text, and a panel holding it letter by letter.
export function liquid(text, ...shown) {
  const face = h('span', { class: 'lq-face', 'data-text': shown.length ? null : text }, shown.length ? shown : text);
  const over = h('span', { class: 'lq-over', 'aria-hidden': 'true' }, [...text].map((char, i) => h('span', { style: `--i:${i}` }, char === ' ' ? '\u00a0' : char)));
  return [face, over];
}

export const row = (species, size) => h('span', { class: 'team' }, species.map((s) => sprite(s, size)));

export const percent = (wins, games) => (games ? `${Math.round((wins / games) * 100)}%` : 'No games');

// Every page starts the same way. Pass at most one primary button.
export const pageHeader = (title, ...actions) =>
  h('header', { class: 'page' }, h('h1', {}, title), h('div', { class: 'actions' }, actions));

// Page actions that stay in reach while scrolling.
export const actionBar = (...actions) => h('div', { class: 'action-bar', role: 'toolbar', 'aria-label': 'Page actions' }, actions);

export function confirmDialog(message, options = {}) {
  const { title = 'Are you sure?', action = 'Delete', cancel = 'Cancel', danger = true, extra = null } =
    typeof options === 'string' ? { action: options } : options;
  return new Promise((done) => {
    let answer = false;
    const box = h('dialog', { class: 'modal' },
      h('h2', {}, title), h('p', {}, message), extra,
      h('div', { class: 'actions end' },
        h('button', { class: 'quiet', onclick: () => box.close() }, cancel),
        h('button', { class: danger ? 'danger' : '', onclick: () => { answer = true; box.close(); } }, action)));
    box.addEventListener('close', () => { box.remove(); done(answer); });
    onDismiss(box, () => box.close());
    document.body.append(box);
    box.showModal();
  });
}

// Messages stack, newest at the bottom, so none covers another.
export function toast(message) {
  let stack = document.querySelector('.toasts');
  if (!stack) document.body.append(stack = h('div', { class: 'toasts', role: 'status', popover: 'manual' }));
  const el = h('div', { class: 'toast' }, message);
  stack.append(el);
  // Showing it again lifts the stack above any side panel or popup opened since.
  if (stack.matches(':popover-open')) stack.hidePopover();
  stack.showPopover();
  setTimeout(() => { el.remove(); if (!stack.childElementCount) stack.remove(); }, 3000 + message.length * 60); // longer messages stay longer
}

// Runs an async action from a button or form, showing any error.
export const attempt = (fn) => async (event) => {
  event?.preventDefault();
  const button = event?.submitter || event?.currentTarget;
  if (button?.tagName === 'BUTTON') button.disabled = true;
  try { await fn(event); } catch (error) { toast(error.message); }
  if (button?.tagName === 'BUTTON') button.disabled = false;
};

// A button that opens a list, used for dropdowns and "more" menus.
function popup(trigger, items, role) {
  const wrap = h('div', { class: 'dropdown' }, trigger);
  let list = null;
  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  const close = (refocus) => {
    list?.remove();
    list = null;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    if (refocus) trigger.focus();
  };
  const open = () => {
    list = h('div', { class: 'menu', role }, items.map((item) => h('button', {
      type: 'button', class: `item${item.danger ? ' danger' : ''}`,
      role: role === 'menu' ? 'menuitem' : 'option', 'aria-selected': item.selected ? 'true' : null,
      // Stopped here, or a header around the menu would see the click and open or close itself.
      onclick: (e) => { e.stopPropagation(); close(true); item.pick(); },
    }, item.label)));
    wrap.append(list);
    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    const box = list.getBoundingClientRect();
    if (box.right > window.innerWidth - 8) list.classList.add('flip');
    if (box.bottom > window.innerHeight - 8) list.classList.add('up');
    (list.querySelector('[aria-selected=true]') || list.firstChild)?.focus();
  };
  trigger.setAttribute('aria-haspopup', role);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', () => (list ? close() : open()));
  wrap.addEventListener('keydown', (e) => {
    if (!list) {
      if (e.key === 'ArrowDown') { e.preventDefault(); open(); }
      return;
    }
    const all = [...list.children];
    const at = all.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close();
    else if (e.key === 'ArrowDown') { e.preventDefault(); all[(at + 1) % all.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); all[(at - 1 + all.length) % all.length].focus(); }
  });
  return wrap;
}

export function select(options, value, onchange, label) {
  const current = options.find(([v]) => v === (value ?? '')) || options[0];
  const trigger = h('button', { type: 'button', class: 'trigger', 'aria-label': `${label}: ${current?.[1]}` }, current?.[1]);
  return popup(trigger, options.map(([v, text]) => ({ label: text, selected: v === current?.[0], pick: () => onchange(v) })), 'listbox');
}

export const moreMenu = (label, items) =>
  popup(h('button', { type: 'button', class: 'dots', 'aria-label': label }, '\u22ef'), items, 'menu');

// Calls dismiss when the backdrop is clicked or Escape is pressed.
function onDismiss(dialog, dismiss) {
  const outside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  let pressed = false;
  dialog.addEventListener('pointerdown', (e) => { pressed = outside(e); });
  dialog.addEventListener('click', (e) => { if (pressed && outside(e)) dismiss(); pressed = false; });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); dismiss(); });
}

// A side panel. Returns its close function. One opened from another panel sits over it,
// with a back arrow in place of the cross, and closing it shows the first one again.
export function drawer({ title, body, footer, dismiss }) {
  const over = document.querySelector('.sheet, dialog.drawer');
  const panel = h('dialog', { class: `drawer${over ? ' over' : ''}`, tabindex: '-1' });
  if (over) panel.style.width = `${over.getBoundingClientRect().width}px`;
  const close = () => { panel.close(); panel.remove(); };
  const leave = () => { close(); dismiss?.(); };
  panel.append(
    h('header', {},
      over ? h('button', { type: 'button', class: 'icon back', 'aria-label': 'Back', onclick: leave }, '\u2190') : null,
      h('h2', {}, title),
      over ? null : h('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: leave }, '\u00d7')),
    h('div', { class: 'drawer-body' }, body),
    h('footer', {}, footer(close)));
  onDismiss(panel, leave);
  document.body.append(panel);
  panel.showModal();
  (panel.querySelector('textarea,input:not([type=checkbox])') || panel).focus();
  return close;
}

// Type a few letters, pick from the list, and the choice stays as a removable tag.
export function multiSearch({ options, picked, onchange, label }) {
  let found = [], active = 0;
  const input = h('input', { type: 'text', role: 'combobox', 'aria-label': label, 'aria-expanded': 'false', autocomplete: 'off', placeholder: label });
  const list = h('div', { class: 'menu', role: 'listbox' });
  const tags = h('span', { class: 'tags' });
  const drawTags = () => tags.replaceChildren(...picked.map((s) => h('span', { class: 'tag' }, sprite(s, 'sm'), s,
    h('button', { type: 'button', class: 'icon', 'aria-label': `Remove ${s}`, onclick: () => choose(s) }, '\u00d7'))));
  const hide = () => { list.remove(); input.setAttribute('aria-expanded', 'false'); };
  const show = () => {
    const q = input.value.trim().toLowerCase();
    found = q.length < 2 ? [] : options.filter((s) => !picked.includes(s) && s.toLowerCase().includes(q))
      .sort((a, b) => b.toLowerCase().startsWith(q) - a.toLowerCase().startsWith(q) || a.localeCompare(b)).slice(0, 8);
    active = Math.min(active, Math.max(found.length - 1, 0));
    if (q.length < 2) return hide();
    list.replaceChildren(...(found.length ? found.map((s, i) => h('button', {
      type: 'button', class: `item${i === active ? ' active' : ''}`, role: 'option', 'aria-selected': String(i === active),
      onmousedown: (e) => e.preventDefault(), onclick: () => choose(s),
    }, sprite(s, 'sm'), s)) : [h('span', { class: 'muted none' }, 'No match')]));
    wrap.append(list);
    input.setAttribute('aria-expanded', 'true');
  };
  const choose = (s) => {
    const i = picked.indexOf(s);
    if (i < 0) picked.push(s); else picked.splice(i, 1);
    input.value = '';
    hide();
    drawTags();
    onchange();
  };
  input.addEventListener('input', () => { active = 0; show(); });
  input.addEventListener('blur', hide);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!found.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
      show();
    } else if (e.key === 'Enter') { e.preventDefault(); if (found[active]) choose(found[active]); }
    else if (e.key === 'Escape') { input.value = ''; hide(); }
    else if (e.key === 'Backspace' && !input.value && picked.length) choose(picked.at(-1));
  });
  const wrap = h('div', { class: 'search dropdown' }, tags, input);
  drawTags();
  return wrap;
}
