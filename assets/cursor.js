/* Custom ring cursor.
   The ring sits exactly on the pointer (no trailing), inverts what is under
   it and resizes by context: small at rest, medium over links and buttons,
   large with an icon over media. Pressing the mouse squeezes and fills the
   ring; releasing sends out a single pulse.

   Page changes: every link loads a new page, and a new page does not know
   where the mouse is until it moves. So the last pointer position is saved
   when you click or leave a page, and the next page puts the ring straight
   back there. An inline snippet in each page's <head> hides the native arrow
   before any stylesheet loads, so it never flashes between pages.

   Skipped entirely for touch and coarse pointers and for high-contrast modes.
   With reduced motion the states still change, without the transitions. */
(() => {
  'use strict';

  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const forcedColors = window.matchMedia('(forced-colors: active)');
  if (!finePointer.matches || forcedColors.matches) return;

  const KEY = 'cc-cursor';
  const MAX_AGE = 20000;

  const ICONS = {
    arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
    prev: '<path d="M20 12H4M10 6l-6 6 6 6"/>',
    next: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  };
  const INTERACTIVE =
    'a[href], button, summary, label, select, [role="button"], input[type="submit"], input[type="button"], input[type="checkbox"], input[type="radio"], input[type="range"]';
  const TEXT_FIELD =
    'input:not([type="submit"], [type="button"], [type="checkbox"], [type="radio"], [type="range"]), textarea, [contenteditable="true"], iframe';

  const root = document.documentElement;
  const cursor = document.createElement('div');
  cursor.className = 'cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.innerHTML =
    '<span class="cursor__inner"><span class="cursor__ring"></span><span class="cursor__pulse"></span><span class="cursor__icon"></span></span>';
  const icon = cursor.querySelector('.cursor__icon');
  let last = null;

  /* ---------- Position memory between pages ---------- */
  const save = () => {
    if (!last) return;
    const value = JSON.stringify({ x: Math.round(last.x), y: Math.round(last.y), t: Date.now() });
    try {
      window.sessionStorage.setItem(KEY, value);
      return;
    } catch (error) {
      // Storage blocked: fall back to window.name, which survives navigation in the same tab.
    }
    try {
      if (!window.name || window.name.startsWith(`${KEY}:`)) window.name = `${KEY}:${value}`;
    } catch (error) {
      /* nothing else to try */
    }
  };

  const load = () => {
    let raw = null;
    try {
      raw = window.sessionStorage.getItem(KEY);
    } catch (error) {
      /* storage blocked */
    }
    if (!raw && String(window.name).startsWith(`${KEY}:`)) raw = window.name.slice(KEY.length + 1);
    try {
      const saved = raw ? JSON.parse(raw) : null;
      if (saved && Date.now() - saved.t < MAX_AGE) return saved;
    } catch (error) {
      /* malformed value */
    }
    return null;
  };

  /* ---------- States ---------- */
  const setState = (state, iconName) => {
    if (cursor.dataset.state === state && cursor.dataset.icon === (iconName || '')) return;
    cursor.dataset.state = state;
    cursor.dataset.icon = iconName || '';
    icon.innerHTML =
      state === 'icon' && ICONS[iconName]
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">${ICONS[iconName]}</svg>`
        : '';
  };

  const resolve = (target) => {
    if (!(target instanceof Element)) return setState('default');
    if (target.closest(TEXT_FIELD)) return setState('native');
    const custom = target.closest('[data-cursor]');
    if (custom) return setState('icon', custom.dataset.cursor);
    // Hovering the dimmed backdrop of an open dialog: clicking there closes it.
    if (target instanceof HTMLDialogElement && target.open) return setState('icon', 'close');
    if (target.closest(INTERACTIVE)) return setState('cta');
    return setState('default');
  };

  const place = (x, y) => {
    last = { x, y };
    cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  const show = () => {
    root.classList.add('has-cursor');
    cursor.classList.add('is-visible');
  };

  const move = (event) => {
    place(event.clientX, event.clientY);
    if (!cursor.classList.contains('is-visible')) show();
  };

  const press = (event) => {
    move(event);
    // A click is usually about to load another page: remember where the pointer is.
    save();
    cursor.classList.remove('is-released');
    cursor.classList.add('is-pressed');
  };

  const release = () => {
    if (!cursor.classList.contains('is-pressed')) return;
    cursor.classList.remove('is-pressed');
    // Restart the pulse animation on every release.
    void cursor.offsetWidth;
    cursor.classList.add('is-released');
  };

  /* Modal dialogs render in the browser's top layer, above everything in the
     page. While one is open the cursor is promoted there too, so it stays
     visible over drawers and their backdrop. */
  const promote = () => {
    if (!('showPopover' in cursor)) return root.classList.add('cursor-native');
    try {
      cursor.setAttribute('popover', 'manual');
      if (cursor.matches(':popover-open')) cursor.hidePopover();
      cursor.showPopover();
    } catch (error) {
      root.classList.add('cursor-native');
    }
  };

  const demote = () => {
    if (document.querySelector('dialog[open]')) return;
    root.classList.remove('cursor-native');
    cursor.removeAttribute('popover');
  };

  /* Put the ring back where the pointer was on the previous page, with no fade. */
  const restore = () => {
    const saved = load();
    if (!saved) return;
    const x = Math.min(Math.max(saved.x, 0), window.innerWidth - 1);
    const y = Math.min(Math.max(saved.y, 0), window.innerHeight - 1);
    cursor.classList.add('is-instant');
    place(x, y);
    resolve(document.elementFromPoint(x, y));
    show();
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => cursor.classList.remove('is-instant'))
    );
  };

  const start = () => {
    document.body.appendChild(cursor);
    setState('default');
    restore();
    root.classList.add('cursor-ready');
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerover', (event) => resolve(event.target), { passive: true });
    document.addEventListener('pointerdown', press, { passive: true });
    document.addEventListener('pointerup', release, { passive: true });
    document.addEventListener('pointercancel', release, { passive: true });
    document.addEventListener('dragend', release, { passive: true });
    cursor.addEventListener('animationend', () => cursor.classList.remove('is-released'));
    root.addEventListener('mouseleave', () => cursor.classList.remove('is-visible'));
    root.addEventListener('mouseenter', () => last && cursor.classList.add('is-visible'));
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
    document.addEventListener('dialog:open', promote);
    document.addEventListener('dialog:close', demote);
  };

  const stop = () => {
    root.classList.remove('has-cursor', 'cursor-ready');
    cursor.classList.remove('is-visible');
    cursor.remove();
  };

  finePointer.addEventListener('change', (event) => (event.matches ? document.body.appendChild(cursor) : stop()));
  forcedColors.addEventListener('change', (event) => event.matches && stop());

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
