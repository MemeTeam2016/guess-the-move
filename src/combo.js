// A drop-down where you must pick one of the options, but can type to search the list.
// Typing only filters the list: what you type is never taken as a value. Leaving the box
// without picking puts the current choice back.

export const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Every typed word must appear somewhere in the label (any order, accents ignored). */
export function matches(label, query) {
  const words = fold(query).split(/[\s,:]+/).filter(Boolean);
  if (!words.length) return true;
  const l = fold(label);
  return words.every((w) => l.includes(w));
}

let uid = 0;

/**
 * @param host element to build the combobox in
 * @param opts { labelledBy, placeholder, getOptions: () => [{ value, label, count, cls }], onChange(value) }
 *   The first option should be the "any" choice. value is a string.
 */
export function createCombo(host, opts) {
  const id = `combo-${++uid}`;
  const input = document.createElement('input');
  input.type = 'text';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.className = 'combo-input';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', `${id}-list`);
  input.setAttribute('aria-autocomplete', 'list');
  if (opts.labelledBy) input.setAttribute('aria-labelledby', opts.labelledBy);
  const caret = document.createElement('button');
  caret.type = 'button';
  caret.className = 'combo-caret';
  caret.tabIndex = -1;
  caret.setAttribute('aria-hidden', 'true');
  caret.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
  const list = document.createElement('ul');
  list.id = `${id}-list`;
  list.className = 'combo-list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  host.append(input, caret, list);

  let value = '';
  let shown = []; // options currently in the list
  let active = -1;
  const MAX = 400; // rows drawn at once; typing narrows it down

  const current = () => opts.getOptions().find((o) => o.value === value) || opts.getOptions()[0];
  const resetText = () => { input.value = current() ? current().label : ''; };

  function render(query) {
    const all = opts.getOptions();
    const found = all.filter((o, i) => i === 0 || o.value === value || matches(o.label, query));
    shown = found.slice(0, MAX);
    list.textContent = '';
    shown.forEach((o, i) => {
      const li = document.createElement('li');
      li.id = `${id}-o${i}`;
      li.setAttribute('role', 'option');
      li.className = 'combo-opt' + (o.cls ? ' ' + o.cls : '');
      if (o.value === value) li.setAttribute('aria-selected', 'true');
      const t = document.createElement('span');
      t.className = 'combo-label';
      t.textContent = o.label;
      li.append(t);
      if (o.count != null) {
        const c = document.createElement('span');
        c.className = 'combo-count';
        c.textContent = o.count.toLocaleString();
        li.append(c);
      }
      li.addEventListener('pointerdown', (e) => { e.preventDefault(); choose(o.value); });
      list.append(li);
    });
    if (found.length > MAX) {
      const li = document.createElement('li');
      li.className = 'combo-more';
      li.textContent = `${(found.length - MAX).toLocaleString()} more: type to narrow the list`;
      list.append(li);
    }
    if (shown.length === 1 && query.trim()) {
      const li = document.createElement('li');
      li.className = 'combo-more';
      li.textContent = 'No matches';
      list.append(li);
    }
    // keep the highlight on the first real match while typing
    // highlight the best match: a label that starts with what was typed, else the first match
    const q = fold(query.trim());
    let best = shown.findIndex((o) => q && fold(o.label).startsWith(q));
    if (best < 0) best = q ? shown.findIndex((o) => matches(o.label, query)) : shown.findIndex((o) => o.value === value);
    setActive(best);
  }

  function setActive(i) {
    active = i;
    [...list.querySelectorAll('.combo-opt')].forEach((li, j) => li.classList.toggle('active', j === i));
    const li = list.querySelector('.combo-opt.active');
    if (li) {
      input.setAttribute('aria-activedescendant', li.id);
      scrollWithin(list, li);
    } else input.removeAttribute('aria-activedescendant');
  }

  function open() {
    if (!list.hidden) return;
    list.hidden = false;
    host.classList.add('open');
    input.setAttribute('aria-expanded', 'true');
    render('');
  }
  function close() {
    list.hidden = true;
    host.classList.remove('open');
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    resetText();
  }
  function choose(v) {
    const changed = v !== value;
    value = v;
    close();
    input.blur();
    if (changed) opts.onChange(value);
  }

  input.addEventListener('focus', () => { open(); input.select(); });
  input.addEventListener('pointerdown', () => { if (list.hidden && document.activeElement === input) open(); });
  input.addEventListener('input', () => { if (list.hidden) open(); render(input.value); });
  input.addEventListener('blur', close);
  caret.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (list.hidden) { input.focus(); } else { close(); input.blur(); }
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) { open(); return; }
      const n = shown.length;
      if (!n) return;
      setActive(e.key === 'ArrowDown' ? Math.min(n - 1, active + 1) : Math.max(0, active - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!list.hidden && active >= 0 && shown[active]) choose(shown[active].value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
      input.blur();
    } else if (e.key === 'Tab') {
      close(); // tabbing away keeps the old choice
    }
  });

  resetText();
  return {
    get value() { return value; },
    set(v) { value = v; resetText(); },
    refresh() { if (list.hidden) resetText(); else render(input.value === current()?.label ? '' : input.value); },
    input,
  };
}

/** Scroll el into view inside box only. scrollIntoView would also scroll the page, which on a
 *  phone jumps the screen away from the board after every move. */
export function scrollWithin(box, el) {
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  if (r.top < b.top) box.scrollTop -= b.top - r.top;
  else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
}
