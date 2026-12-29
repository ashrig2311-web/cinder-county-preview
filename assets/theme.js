/* Global behaviour. Vanilla JS, loaded with defer, no dependencies.
   Everything here enhances markup that already works without JavaScript. */
(() => {
  'use strict';

  const theme = window.theme || {};
  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionOff = () => prefersReducedMotion() || document.documentElement.dataset.motion === 'none';
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');

  const announce = (message) => {
    const region = document.getElementById('a11y-status');
    if (!region) return;
    region.textContent = '';
    window.setTimeout(() => (region.textContent = message), 50);
  };

  const debounce = (fn, wait) => {
    let timer;
    return (...args) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn(...args), wait);
    };
  };

  const loadScript = (src) =>
    new Promise((resolve, reject) => {
      if (!src || document.querySelector(`script[src="${src}"]`)) return resolve();
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });

  /* ---------- Dialogs (drawers, modals) ----------
     Native <dialog>.showModal() gives the focus trap, Escape handling and an
     inert background. This only adds open/close transitions and triggers. */
  const Dialogs = {
    open(dialog, opener) {
      if (!dialog || dialog.open) return;
      dialog.opener = opener || document.activeElement;
      dialog.showModal();
      window.requestAnimationFrame(() => dialog.classList.add('is-open'));
      dialog.dispatchEvent(new CustomEvent('dialog:open', { bubbles: true }));
    },
    close(dialog, immediate = false) {
      if (!dialog || !dialog.open) return;
      dialog.classList.remove('is-open');
      const finish = () => {
        if (!dialog.open) return;
        dialog.close();
        dialog.dispatchEvent(new CustomEvent('dialog:close', { bubbles: true }));
        if (dialog.opener && dialog.opener.isConnected) dialog.opener.focus();
      };
      const duration = Math.max(
        ...getComputedStyle(dialog)
          .transitionDuration.split(',')
          .map((value) => parseFloat(value) || 0)
      );
      if (immediate || duration < 0.05) finish();
      else window.setTimeout(finish, duration * 1000);
    },
  };
  theme.dialogs = Dialogs;

  document.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-open-dialog]');
    if (opener) {
      const dialog = document.getElementById(opener.dataset.openDialog);
      if (dialog) {
        event.preventDefault();
        Dialogs.open(dialog, opener);
      }
      return;
    }
    if (event.target.closest('[data-close-dialog]')) {
      Dialogs.close(event.target.closest('dialog'));
      return;
    }
    // A click that lands on the dialog element itself is a click on the backdrop.
    if (event.target instanceof HTMLDialogElement && event.target.open) Dialogs.close(event.target);
  });

  document.addEventListener(
    'cancel',
    (event) => {
      if (!(event.target instanceof HTMLDialogElement)) return;
      event.preventDefault();
      Dialogs.close(event.target);
    },
    true
  );

  /* ---------- Disclosures (country selector, header dropdowns) ---------- */
  const closeDisclosures = (except) => {
    document.querySelectorAll('[data-disclosure][open], [data-dropdown][open]').forEach((details) => {
      if (details !== except && !details.contains(except)) details.removeAttribute('open');
    });
  };

  document.addEventListener('click', (event) => {
    closeDisclosures(event.target.closest('[data-disclosure], [data-dropdown]'));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const details = event.target.closest('[data-disclosure][open], [data-dropdown][open]');
    if (!details) return;
    details.removeAttribute('open');
    details.querySelector('summary').focus();
  });

  document.addEventListener('focusout', (event) => {
    const details = event.target.closest('[data-disclosure][open], [data-dropdown][open]');
    if (details && event.relatedTarget && !details.contains(event.relatedTarget)) details.removeAttribute('open');
  });

  /* ---------- Header ---------- */
  class SiteHeader extends HTMLElement {
    connectedCallback() {
      this.lastY = window.scrollY;
      this.onScroll = this.onScroll.bind(this);
      window.addEventListener('scroll', this.onScroll, { passive: true });
      this.onScroll();

      // Dropdowns also open on hover for mouse users; click and keyboard always work.
      if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        this.querySelectorAll('[data-dropdown]').forEach((dropdown) => {
          const item = dropdown.parentElement;
          item.addEventListener('mouseenter', () => dropdown.setAttribute('open', ''));
          item.addEventListener('mouseleave', () => dropdown.removeAttribute('open'));
        });
      }
    }

    disconnectedCallback() {
      window.removeEventListener('scroll', this.onScroll);
    }

    onScroll() {
      if (this.ticking) return;
      this.ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        this.classList.toggle('is-scrolled', y > 8);
        if (this.dataset.sticky === 'scroll-up') {
          const goingDown = y > this.lastY && y > 240;
          this.classList.toggle('is-hidden', goingDown && !this.contains(document.activeElement));
        }
        this.lastY = y;
        this.ticking = false;
      });
    }
  }

  /* ---------- Announcement bar ---------- */
  class AnnouncementBar extends HTMLElement {
    connectedCallback() {
      this.items = Array.from(this.querySelectorAll('[data-announcement-item]'));
      this.list = this.querySelector('.announcement__list');
      if (this.items.length < 2 || !this.list) return;
      this.index = 0;
      this.list.classList.add('is-enhanced');
      this.show(0);

      this.querySelector('[data-announcement-prev]')?.addEventListener('click', () => this.step(-1, true));
      this.querySelector('[data-announcement-next]')?.addEventListener('click', () => this.step(1, true));
      this.addEventListener('mouseenter', () => this.stop());
      this.addEventListener('mouseleave', () => this.start());
      this.addEventListener('focusin', () => this.stop());
      this.addEventListener('focusout', () => this.start());
      this.start();
    }

    disconnectedCallback() {
      this.stop();
    }

    show(index) {
      this.index = (index + this.items.length) % this.items.length;
      this.items.forEach((item, i) => item.classList.toggle('is-active', i === this.index));
    }

    step(direction, byUser) {
      if (byUser) {
        // Any manual use stops the rotation for the rest of the visit.
        this.stopped = true;
        this.stop();
      }
      this.show(this.index + direction);
    }

    start() {
      if (this.stopped || this.dataset.autorotate !== 'true' || motionOff() || this.timer) return;
      const seconds = Number(this.dataset.interval) || 6;
      this.timer = window.setInterval(() => this.step(1), seconds * 1000);
    }

    stop() {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  /* ---------- Toggle buttons for moving content (ticker, hero video) ---------- */
  const setToggle = (button, paused) => {
    button.setAttribute('aria-pressed', String(paused));
    button.setAttribute('aria-label', paused ? button.dataset.labelPlay : button.dataset.labelPause);
  };

  class TickerStrip extends HTMLElement {
    connectedCallback() {
      const button = this.querySelector('[data-ticker-toggle]');
      button?.addEventListener('click', () => setToggle(button, this.classList.toggle('is-paused')));
    }
  }

  /* Hero footage plays for every visitor, with no controls.
     Layers, bottom to top: the graded still (always visible), then the video,
     faded in only once frames are really playing. Where a browser refuses to
     autoplay video at all (iPhone Low Power Mode, some data savers), an
     animated-image copy of the same loop replaces the still, because images
     keep animating there. Any tap or key press also starts the video. */
  class HeroVideo extends HTMLElement {
    connectedCallback() {
      this.video = this.querySelector('video');
      this.poster = this.querySelector('.hero__poster');
      this.timecode = this.closest('.hero')?.querySelector('[data-timecode]');
      if (!this.video) return;
      this.inView = true;
      this.frames = 0;
      this.setupTitles();

      // Muted has to be set as a property as well, or some browsers block autoplay.
      this.video.muted = true;
      this.video.defaultMuted = true;
      this.video.playsInline = true;

      // Only trust the video once its picture is really moving. Safari can report
      // "playing" while the frame stays frozen (Low Power Mode, background tabs,
      // embedded viewers); until time advances, the poster or flipbook stays on top.
      this.confirmPlaying = () => {
        if (this.classList.contains('is-playing') || this.video.paused) return;
        const t = this.video.currentTime;
        if (this.lastTime != null && t > this.lastTime && t > 0.2) {
          this.classList.add('is-playing');
          this.runClock(true);
          this.dropGestures();
        }
        this.lastTime = t;
      };
      this.video.addEventListener('timeupdate', this.confirmPlaying);
      this.video.addEventListener('pause', () => {
        if (!this.fallbackOn) this.runClock(false);
      });
      ['loadeddata', 'canplay'].forEach((type) => this.video.addEventListener(type, () => this.play()));

      this.retry = () => this.play();
      this.gestures = ['pointerdown', 'touchend', 'click', 'keydown'];
      this.gestures.forEach((type) => document.addEventListener(type, this.retry, { passive: true }));
      this.onVisible = () => document.visibilityState === 'visible' && this.play();
      document.addEventListener('visibilitychange', this.onVisible);
      window.addEventListener('pageshow', this.retry);

      // In-app browsers (Instagram, WhatsApp, iMessage) and iPhone Low Power Mode
      // often leave the video frozen without reporting an error. If nothing is
      // moving after a short wait, the animated loop takes over regardless.
      this.watchdog = window.setTimeout(() => {
        if (!this.classList.contains('is-playing')) this.useFallback();
      }, 1500);

      // Off-screen video pauses and picks up again when scrolled back into view.
      if ('IntersectionObserver' in window) {
        this.observer = new IntersectionObserver(([entry]) => {
          this.inView = entry.isIntersecting;
          if (this.inView) this.play();
          else this.video.pause();
        });
        this.observer.observe(this);
      }
      this.play();
    }

    play() {
      if (!this.inView || !this.video.paused) return;
      const attempt = this.video.play();
      if (!attempt) return;
      attempt.catch((error) => {
        if (error && error.name === 'NotAllowedError') this.useFallback(true);
      });
    }

    /* Flipbook fallback: real frames of the same footage, drawn by script onto a
       canvas with a soft blend between frames. Nothing (autoplay rules, Low
       Power Mode, in-app browsers, "Auto-Play Animated Images" off) can stop
       it, because it is not a video or an animated image. */
    useFallback(blocked) {
      if (this.fallbackOn) return;
      let config = null;
      try {
        config = JSON.parse(this.dataset.flipbook || 'null');
      } catch (error) {
        config = null;
      }
      if (!config) return;
      this.fallbackOn = true;
      // On phones, stop retrying the video on taps: some in-app browsers would open it
      // full screen. On laptops and desktops (Safari's Auto-Play setting, Low Power
      // Mode) keep listening, so the first click anywhere starts the real footage.
      const desktop = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      if (!desktop) this.dropGestures();
      // On phones the browser refused the video outright, so stop downloading it and
      // give the bandwidth to the frames instead.
      if (blocked && !desktop) {
        this.video.querySelectorAll('source').forEach((source) => source.remove());
        this.video.removeAttribute('src');
        this.video.load();
      }
      const portrait = this.clientWidth / Math.max(1, this.clientHeight) < 0.9;
      const set = portrait ? config.port : config.land;
      const total = Math.ceil(config.count / config.perSheet);
      // Start moving as soon as the first sheet is in; the rest join as they load.
      const sheets = Array.from({ length: total }, (_, i) => {
        const sheet = new Image();
        sheet.decoding = 'async';
        if (i === 0) sheet.fetchPriority = 'high';
        sheet.onload = () => {
          sheet.ready = true;
          if (i === 0) this.startFlipbook(config, set, sheets);
        };
        sheet.src = set.src.replace('{n}', i + 1);
        return sheet;
      });
    }

    startFlipbook(config, set, sheets) {
      if (this.classList.contains('is-playing')) return; // the video got going meanwhile
      const canvas = document.createElement('canvas');
      canvas.className = 'hero__flipbook';
      canvas.setAttribute('aria-hidden', 'true');
      this.insertBefore(canvas, this.video);
      const ctx = canvas.getContext('2d');
      if (!ctx) return canvas.remove();

      const fit = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(this.clientWidth * dpr));
        canvas.height = Math.max(1, Math.round(this.clientHeight * dpr));
      };
      fit();
      this.onResize = fit;
      window.addEventListener('resize', fit);

      const drawFrame = (index, x, y, w, h) => {
        const k = index % config.perSheet;
        const sheet = sheets[Math.floor(index / config.perSheet)];
        ctx.drawImage(sheet, (k % set.cols) * set.w, Math.floor(k / set.cols) * set.h, set.w, set.h, x, y, w, h);
      };

      let clock = 0; // seconds of footage shown so far; it waits while frames are still loading
      let last = 0;
      const tick = (now) => {
        this.flipFrame = window.requestAnimationFrame(tick);
        if (this.classList.contains('is-playing')) return this.stopFlipbook(canvas);
        if (!this.inView || now - last < 33) return; // ~30 fps is plenty and kind to batteries
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        const count = config.count;
        const isReady = (n) => sheets[Math.floor(n / config.perSheet)]?.ready;
        // Play straight through the whole film. If the next frames have not arrived
        // yet, hold on the current one instead of jumping back to the start.
        const next = (Math.floor(clock * config.fps) + 1) % count;
        if (isReady(next)) clock = (clock + dt) % (count / config.fps);
        const f = clock * config.fps;
        const i = Math.floor(f) % count;
        const blend = isReady((i + 1) % count) ? f - Math.floor(f) : 0;
        this.flipTime = (f % count) / config.fps;
        // Cover the hero, with the same slow push-in the video has.
        const push = 1.02 + 0.1 * (0.5 - 0.5 * Math.cos((2 * Math.PI * now) / 52000));
        const scale = Math.max(canvas.width / set.w, canvas.height / set.h) * push;
        const w = set.w * scale;
        const h = set.h * scale;
        const x = (canvas.width - w) / 2;
        const y = (canvas.height - h) * 0.56;
        ctx.globalAlpha = 1;
        drawFrame(i, x, y, w, h);
        ctx.globalAlpha = blend;
        drawFrame((i + 1) % count, x, y, w, h);
      };
      this.flipFrame = window.requestAnimationFrame(tick);
      this.classList.add('is-flipping');
      this.runClock(true);
    }

    stopFlipbook(canvas) {
      window.cancelAnimationFrame(this.flipFrame);
      window.removeEventListener('resize', this.onResize);
      // Let the video finish fading in over the last drawn frame, then clean up.
      window.setTimeout(() => {
        canvas.remove();
        this.classList.remove('is-flipping');
      }, 1200);
    }

    /* Titles that change with each shot. Timed to the footage itself (the video's
       clock, or the flipbook's), so they stay on the cut whatever the frame rate. */
    setupTitles() {
      let titles = null;
      try {
        titles = JSON.parse(this.dataset.titles || 'null');
      } catch (error) {
        titles = null;
      }
      const heading = this.closest('.hero')?.querySelector('.hero__heading');
      if (!titles || !titles.length || !heading) return;
      heading.setAttribute('aria-label', heading.textContent.replace(/\s+/g, ' ').trim());
      heading.classList.add('hero__heading--titles');
      heading.innerHTML = '';
      const line = document.createElement('span');
      line.className = 'hero__title';
      line.setAttribute('aria-hidden', 'true');
      heading.appendChild(line);
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const render = (text) => {
        line.innerHTML = '';
        let n = 0;
        text.split('|').forEach((part, row) => {
          if (row) line.appendChild(document.createElement('br'));
          part.split(' ').forEach((word, k) => {
            if (k) line.appendChild(document.createTextNode(' '));
            const w = document.createElement('span');
            w.className = 'hero__word';
            w.style.setProperty('--i', n++);
            w.textContent = word;
            line.appendChild(w);
          });
        });
      };
      let shown = -1;
      let visible = false;
      const tick = () => {
        this.titleFrame = window.requestAnimationFrame(tick);
        let t = 1; // before anything moves, hold the first title
        if (this.classList.contains('is-playing')) t = this.video.currentTime;
        else if (this.classList.contains('is-flipping') && this.flipTime != null) t = this.flipTime;
        let index = titles.length - 1;
        while (index > 0 && t < titles[index][0]) index -= 1;
        const [start, length, text] = titles[index];
        const local = t - start;
        const on = reduce || (local > 0.25 && local < length - 0.45);
        if (index !== shown) {
          shown = index;
          render(text);
          visible = false;
          line.classList.remove('is-in');
        }
        if (on !== visible) {
          visible = on;
          line.classList.toggle('is-in', on);
        }
      };
      this.titleFrame = window.requestAnimationFrame(tick);
    }

    dropGestures() {
      this.gestures?.forEach((type) => document.removeEventListener(type, this.retry));
    }

    /* Film-style timecode (24 fps, reel starts at 01:00:00:00) that runs while the scene moves. */
    runClock(on) {
      if (!this.timecode) return;
      window.clearInterval(this.clock);
      if (!on) return;
      const pad = (n) => String(n).padStart(2, '0');
      this.clock = window.setInterval(() => {
        const f = ++this.frames;
        const sec = Math.floor(f / 24);
        this.timecode.textContent = `01:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}:${pad(f % 24)}`;
      }, 1000 / 24);
    }

    disconnectedCallback() {
      this.observer?.disconnect();
      window.clearInterval(this.clock);
      window.clearTimeout(this.watchdog);
      window.cancelAnimationFrame(this.flipFrame);
      window.cancelAnimationFrame(this.titleFrame);
      window.removeEventListener('resize', this.onResize);
      this.dropGestures();
      document.removeEventListener('visibilitychange', this.onVisible);
      window.removeEventListener('pageshow', this.retry);
    }
  }

  /* ---------- Quantity stepper ---------- */
  class QuantityInput extends HTMLElement {
    connectedCallback() {
      this.input = this.querySelector('input');
      this.addEventListener('click', (event) => {
        const minus = event.target.closest('[data-quantity-minus]');
        const plus = event.target.closest('[data-quantity-plus]');
        if (!minus && !plus) return;
        const min = Number(this.input.min) || 0;
        const next = Math.max(min, (parseInt(this.input.value, 10) || 0) + (plus ? 1 : -1));
        if (next === Number(this.input.value)) return;
        this.input.value = next;
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }

  /* ---------- Cart (drawer and page share this element) ---------- */
  class CartRoot extends HTMLElement {
    connectedCallback() {
      this.sectionId = this.dataset.sectionId;
      this.addEventListener('change', (event) => this.onChange(event));
      this.addEventListener('click', (event) => this.onClick(event));
    }

    get contents() {
      return this.querySelector('[data-cart-contents]');
    }

    onChange(event) {
      const input = event.target.closest('.quantity__input[data-line]');
      if (input) {
        const quantity = Math.max(0, parseInt(input.value, 10) || 0);
        this.changeLine(Number(input.dataset.line), quantity, input);
        return;
      }
      if (event.target.matches('[data-cart-note]')) {
        fetch(theme.routes.cartUpdate, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ note: event.target.value }),
        }).catch(() => {});
      }
    }

    onClick(event) {
      const remove = event.target.closest('[data-cart-remove]');
      if (!remove) return;
      event.preventDefault();
      this.changeLine(Number(remove.dataset.line), 0, remove);
    }

    /* Remember which control had focus so it can be given back after the re-render. */
    focusTarget(source) {
      const item = source.closest('[data-cart-item]');
      if (!item) return null;
      let role = 'input';
      if (source.matches('[data-cart-remove]')) role = 'remove';
      const active = document.activeElement;
      if (active?.matches?.('[data-quantity-minus]')) role = 'minus';
      if (active?.matches?.('[data-quantity-plus]')) role = 'plus';
      return { key: item.dataset.key, role };
    }

    restoreFocus(target) {
      const selectors = {
        input: '.quantity__input',
        minus: '[data-quantity-minus]',
        plus: '[data-quantity-plus]',
        remove: '[data-cart-remove]',
      };
      const item = target && this.querySelector(`[data-cart-item][data-key="${CSS.escape(target.key)}"]`);
      const control = item?.querySelector(selectors[target.role]);
      (control || this.contents?.querySelector('[tabindex="-1"]'))?.focus();
    }

    async changeLine(line, quantity, source) {
      const list = this.querySelector('.cart-items');
      const item = source.closest('[data-cart-item]');
      const errorBox = item?.querySelector('[data-line-error]');
      const focus = this.focusTarget(source);
      list?.classList.add('is-loading');
      if (errorBox) errorBox.hidden = true;

      try {
        const response = await fetch(theme.routes.cartChange, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ line, quantity, sections: [this.sectionId], sections_url: window.location.pathname }),
        });
        const data = await response.json();
        if (!response.ok || data.status) throw new Error(data.description || data.message || theme.strings.cartError);
        this.render(data.sections?.[this.sectionId]);
        this.restoreFocus(focus);
        this.setStatus(quantity === 0 ? theme.strings.itemRemoved : theme.strings.cartUpdated);
      } catch (error) {
        list?.classList.remove('is-loading');
        const input = item?.querySelector('.quantity__input');
        if (input) input.value = input.defaultValue;
        if (errorBox) {
          errorBox.textContent = error.message || theme.strings.cartError;
          errorBox.hidden = false;
        }
      }
    }

    render(html) {
      if (!html) return;
      const next = parse(html).querySelector('[data-cart-contents]');
      const current = this.contents;
      if (!next || !current) return;
      current.innerHTML = next.innerHTML;
      current.dataset.itemCount = next.dataset.itemCount;
      current.dataset.cartLabel = next.dataset.cartLabel;
      CartRoot.updateHeader(next.dataset.itemCount, next.dataset.cartLabel);
    }

    setStatus(message) {
      const status = this.querySelector('[data-cart-status]');
      if (status) status.textContent = message;
    }

    static updateHeader(count, label) {
      document.querySelectorAll('[data-cart-count]').forEach((bubble) => {
        bubble.textContent = count;
        bubble.hidden = Number(count) === 0;
      });
      document.querySelectorAll('[data-cart-toggle]').forEach((toggle) => toggle.setAttribute('aria-label', label));
    }
  }

  // The header cart link opens the drawer when there is one, and stays a normal link otherwise.
  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-cart-toggle]');
    const drawer = document.getElementById('cart-drawer');
    if (!toggle || !drawer) return;
    event.preventDefault();
    Dialogs.open(drawer, toggle);
  });

  /* ---------- Add to cart ---------- */
  class ProductForm extends HTMLElement {
    connectedCallback() {
      this.form = this.querySelector('form');
      this.form?.addEventListener('submit', (event) => this.onSubmit(event));
    }

    async onSubmit(event) {
      const cart = document.querySelector('cart-root');
      // No cart element on the page: let the form post normally and land on the cart page.
      if (!cart) return;
      event.preventDefault();

      const button = event.submitter || this.form.querySelector('[type="submit"]');
      const errorBox = this.querySelector('[data-form-error]');
      if (button?.classList.contains('is-loading')) return;
      button?.classList.add('is-loading');
      button?.setAttribute('aria-busy', 'true');
      if (errorBox) errorBox.hidden = true;

      const body = new FormData(this.form);
      body.append('sections', cart.sectionId);
      body.append('sections_url', window.location.pathname);

      try {
        const response = await fetch(theme.routes.cartAdd, {
          method: 'POST',
          headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body,
        });
        const data = await response.json();
        if (!response.ok || data.status) throw new Error(data.description || data.message || theme.strings.cartError);

        cart.render(data.sections?.[cart.sectionId]);
        cart.setStatus(theme.strings.itemAdded);
        announce(theme.strings.itemAdded);

        const drawer = document.getElementById('cart-drawer');
        const quickAdd = this.closest('dialog');
        const opener = quickAdd?.opener || button;
        if (quickAdd) Dialogs.close(quickAdd, true);
        if (drawer) Dialogs.open(drawer, opener);
      } catch (error) {
        const message = error.message || theme.strings.cartError;
        if (errorBox) {
          errorBox.textContent = message;
          errorBox.hidden = false;
        } else {
          announce(message);
        }
      } finally {
        button?.classList.remove('is-loading');
        button?.removeAttribute('aria-busy');
      }
    }
  }

  /* ---------- Quick add ---------- */
  document.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-quick-add]');
    const dialog = document.getElementById('quick-add');
    if (!trigger || !dialog) return;
    event.preventDefault();
    if (trigger.classList.contains('is-loading')) return;
    trigger.classList.add('is-loading');

    try {
      const url = new URL(trigger.dataset.quickAdd, window.location.origin);
      url.searchParams.set('section_id', 'quick-add');
      const [response] = await Promise.all([fetch(url), loadScript(theme.assets?.product)]);
      if (!response.ok) throw new Error('quick add unavailable');
      const product = parse(await response.text()).querySelector('product-info');
      const target = dialog.querySelector('[data-quick-add-content]');
      target.replaceChildren(product);
      Dialogs.open(dialog, trigger);
      target.querySelector('[data-quick-add-title]')?.focus();
    } catch (error) {
      // Fall back to the product page if the compact form cannot be loaded.
      window.location.href = trigger.dataset.quickAdd;
    } finally {
      trigger.classList.remove('is-loading');
    }
  });

  /* ---------- Predictive search ---------- */
  class PredictiveSearch extends HTMLElement {
    connectedCallback() {
      this.input = this.querySelector('[data-predictive-input]');
      this.results = this.querySelector('[data-predictive-results]');
      this.status = this.querySelector('[data-predictive-status]');
      if (!this.input || !this.results || !theme.settings?.predictiveSearch) return;

      this.input.addEventListener('input', debounce(() => this.search(), 250));
      this.addEventListener('keydown', (event) => this.onKeydown(event));
    }

    async search() {
      const terms = this.input.value.trim();
      this.controller?.abort();
      if (!terms) {
        this.results.replaceChildren();
        if (this.status) this.status.textContent = '';
        return;
      }

      this.controller = new AbortController();
      const params = new URLSearchParams({
        q: terms,
        'resources[type]': 'product,collection,page,article,query',
        'resources[limit]': '6',
        section_id: 'predictive-search',
      });

      try {
        const response = await fetch(`${theme.routes.predictiveSearch}?${params}`, { signal: this.controller.signal });
        if (!response.ok) throw new Error('predictive search unavailable');
        const content = parse(await response.text()).querySelector('[data-predictive-content]');
        if (!content) return;
        this.results.replaceChildren(content);
        if (this.status) this.status.textContent = content.dataset.resultLabel || '';
      } catch (error) {
        // Aborted or unsupported: the plain search form still works.
        if (error.name !== 'AbortError') this.results.replaceChildren();
      }
    }

    onKeydown(event) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = Array.from(this.results.querySelectorAll('[data-predictive-item]'));
      if (!items.length) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') (items[index + 1] || items[0]).focus();
      else if (index <= 0) this.input.focus();
      else items[index - 1].focus();
    }
  }

  /* ---------- Product recommendations (related and complementary) ---------- */
  class ProductRecommendations extends HTMLElement {
    connectedCallback() {
      if (this.loaded || !this.dataset.url) return;
      // Fetched once the browser is idle, so it never competes with the product page itself.
      const start = () => this.isConnected && this.load();
      if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 });
      else window.setTimeout(start, 300);
    }

    async load() {
      this.loaded = true;
      try {
        const response = await fetch(this.dataset.url);
        if (!response.ok) return;
        const fresh = parse(await response.text()).getElementById(this.id);
        if (fresh && fresh.innerHTML.trim()) this.innerHTML = fresh.innerHTML;
      } catch (error) {
        // Recommendations are optional; the page is complete without them.
      }
    }
  }

  /* ---------- Share ---------- */
  class ShareButton extends HTMLElement {
    connectedCallback() {
      this.querySelector('[data-share-trigger]')?.addEventListener('click', async () => {
        const url = this.dataset.url || window.location.href;
        const status = this.querySelector('[data-share-status]');
        try {
          if (navigator.share) {
            await navigator.share({ title: this.dataset.title, url });
          } else {
            await navigator.clipboard.writeText(url);
            if (status) status.textContent = theme.strings.linkCopied;
          }
        } catch (error) {
          // Share sheet dismissed: nothing to report.
        }
      });
    }
  }

  /* ---------- Page-level enhancements ---------- */
  const initReveal = () => {
    const root = document.documentElement;
    const items = document.querySelectorAll('[data-reveal]');
    if (!items.length || motionOff() || !('IntersectionObserver' in window)) return;

    // Anything already on screen is shown immediately, so nothing flashes.
    items.forEach((item) => {
      if (item.getBoundingClientRect().top < window.innerHeight) item.classList.add('is-visible');
    });
    root.classList.add('reveal-ready');

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -8% 0px' }
    );
    items.forEach((item) => !item.classList.contains('is-visible') && observer.observe(item));
  };

  const wrapTables = () => {
    document.querySelectorAll('.rte table').forEach((table) => {
      if (table.parentElement.classList.contains('table-scroll')) return;
      const wrapper = document.createElement('div');
      wrapper.className = 'table-scroll';
      wrapper.tabIndex = 0;
      table.before(wrapper);
      wrapper.appendChild(table);
    });
  };

  const init = () => {
    initReveal();
    wrapTables();
    // After a form post Shopify reloads the page: move focus to the result message.
    document.querySelector('[data-form-message]')?.focus();
  };

  const define = (name, constructor) => !customElements.get(name) && customElements.define(name, constructor);
  define('site-header', SiteHeader);
  define('announcement-bar', AnnouncementBar);
  define('ticker-strip', TickerStrip);
  define('hero-video', HeroVideo);
  define('quantity-input', QuantityInput);
  define('cart-root', CartRoot);
  define('product-form', ProductForm);
  define('predictive-search', PredictiveSearch);
  define('product-recommendations', ProductRecommendations);
  define('share-button', ShareButton);

  theme.announce = announce;
  theme.parse = parse;
  theme.motionOff = motionOff;
  window.theme = theme;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // Theme editor: re-run page-level enhancements when a section is re-rendered.
  document.addEventListener('shopify:section:load', () => {
    document.querySelectorAll('[data-reveal]').forEach((item) => item.classList.add('is-visible'));
    wrapTables();
  });
  document.addEventListener('shopify:block:select', (event) => {
    const bar = event.target.closest('announcement-bar');
    if (bar?.items) bar.step(bar.items.indexOf(event.target) - bar.index, true);
  });
})();
