/* Cinder County: fit reviews, "notify me" + drop waitlist, next-drop countdown.

   1. Fit feedback in reviews. Every review records Fit (runs small / true to
      size / runs large), the reviewer's height and the size they bought. The
      aggregate sits right under the size buttons ("Most people say: True to
      size") and at the top of the reviews, so nobody has to average reviews in
      their head (Baymard's finding).
   2. Sold-out pieces swap the dead button for "Notify me when it's back"
      (email or text, with the size), and the home page takes waitlist sign-ups
      for the next drop.
   3. An honest countdown to the next drop (date set in catalog.js → nextDrop)
      with the pieces that sold out last time underneath.

   Preview only: the store has no real reviews yet, so sample reviews are
   generated and clearly tagged "Sample review". New reviews and sign-ups are
   kept in this browser. On Shopify a reviews app with a fit question (e.g.
   Judge.me, Okendo, Yotpo) and your email/SMS tool (e.g. Klaviyo) take over. */
(() => {
  'use strict';

  const CAT = window.CC_CATALOG;
  if (!CAT) return;
  const fileOf = (href) => String(href || '').split('#')[0].split('?')[0].split('/').pop();
  const byUrl = new Map(CAT.products.map((p) => [p.url, p]));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const store = {
    get(key, fallback) {
      try {
        return JSON.parse(window.localStorage.getItem(key) || 'null') ?? fallback;
      } catch (error) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (error) {
        /* kept for this page view only */
      }
    },
  };

  const closeIcon = '<svg class="icon icon--close" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  const star = (filled) => `<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M10 1.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L10 15l-5.2 2.7 1-5.9L1.5 7.7l5.9-.8z" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.2"/></svg>`;
  const stars = (n) => `<span class="rv-stars" aria-label="${n} out of 5 stars">${[1, 2, 3, 4, 5].map((i) => star(i <= Math.round(n))).join('')}</span>`;

  /* ---------- Contact sign-ups (notify me + waitlist) ---------- */
  const SIGNUPS = 'cc-preview-signups';
  const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
  const validPhone = (v) => v.replace(/\D/g, '').length >= 10;

  const contactForm = ({ id, label, cta, sizes = [], selected = '', context }) => `
<form class="cx" data-cx="${esc(context)}" novalidate>
  <div class="cx__switch" role="group" aria-label="How should we reach you?">
    <button type="button" data-cx-mode="email" aria-pressed="true">Email</button>
    <button type="button" data-cx-mode="sms" aria-pressed="false">Text me</button>
  </div>
  <div class="cx__row">
    ${sizes.length ? `<label class="visually-hidden" for="${id}-size">Size</label><div class="select cx__size"><select class="select__input" id="${id}-size" name="size">${sizes.map((s) => `<option${s === selected ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>` : ''}
    <label class="visually-hidden" for="${id}-contact">${esc(label)}</label>
    <input class="field__input cx__input" id="${id}-contact" name="contact" type="email" inputmode="email" autocomplete="email" placeholder="Email address">
    <button type="submit" class="button button--primary cx__submit">${esc(cta)}</button>
  </div>
  <p class="form-message form-message--error cx__error" role="alert" hidden></p>
  <p class="cx__note">We'll only message you about this. Unsubscribe anytime.</p>
</form>`;

  document.addEventListener('click', (event) => {
    const mode = event.target.closest('[data-cx-mode]');
    if (!mode) return;
    const form = mode.closest('form');
    form.querySelectorAll('[data-cx-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b === mode)));
    const input = form.querySelector('.cx__input');
    const sms = mode.dataset.cxMode === 'sms';
    input.type = sms ? 'tel' : 'email';
    input.inputMode = sms ? 'tel' : 'email';
    input.autocomplete = sms ? 'tel' : 'email';
    input.placeholder = sms ? 'Mobile number' : 'Email address';
    input.value = '';
    input.focus();
  });

  document.addEventListener('submit', (event) => {
    const form = event.target.closest('form[data-cx]');
    if (!form) return;
    event.preventDefault();
    event.stopPropagation();
    const sms = form.querySelector('[data-cx-mode="sms"]').getAttribute('aria-pressed') === 'true';
    const input = form.querySelector('.cx__input');
    const error = form.querySelector('.cx__error');
    const value = input.value.trim();
    if (sms ? !validPhone(value) : !validEmail(value)) {
      error.textContent = sms ? 'Enter a mobile number with area code.' : 'Enter a valid email address.';
      error.hidden = false;
      input.focus();
      return;
    }
    const size = form.querySelector('[name="size"]')?.value || '';
    const list = store.get(SIGNUPS, []);
    list.push({ context: form.dataset.cx, size, channel: sms ? 'sms' : 'email', at: new Date().toISOString() });
    store.set(SIGNUPS, list);
    const where = sms ? 'by text' : 'by email';
    const what = form.dataset.cx.startsWith('drop:') ? "You're on the list. You'll hear first, an hour before everyone else." : `You're on the list${size ? ` for size ${esc(size)}` : ''}. We'll tell you ${where} the moment it's back.`;
    form.outerHTML = `<div class="cx cx--done" role="status"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><p>${what}<span class="cx__note">Preview only: on Shopify this goes to your email/SMS list.</span></p></div>`;
    window.theme?.announce?.("You're on the list");
  }, true);

  /* ---------- 2. Notify me on sold-out pieces ---------- */
  const setupNotify = (info) => {
    const p = byUrl.get(fileOf(info.dataset.url));
    if (!p || !p.soldOut || info.querySelector('.notify')) return;
    const buy = info.querySelector('[data-refresh="buy"]') || info.querySelector('product-form');
    if (!buy) return;
    const checkedSize = [...info.querySelectorAll('variant-picker fieldset')]
      .find((g) => g.querySelector('.variant-picker__name')?.textContent.trim().toLowerCase() === 'size')
      ?.querySelector('.variant-picker__input:checked')?.value;
    const box = document.createElement('div');
    box.className = 'notify';
    box.innerHTML = `<p class="notify__title"><strong>Sold out.</strong> Get first dibs when it's back.</p>
      ${contactForm({ id: `notify-${p.handle}-${Math.random().toString(36).slice(2, 6)}`, label: 'Email or mobile number', cta: 'Notify me', sizes: p.sizes, selected: checkedSize || p.sizes[1] || p.sizes[0], context: `restock:${p.handle}` })}`;
    buy.after(box);
    // Badges: a sold-out piece isn't "New"; say Sold out instead.
    const badges = info.querySelector('.product__badges .badges');
    if (badges) {
      badges.querySelectorAll('.badge--new').forEach((b) => b.remove());
      if (!badges.querySelector('.badge--sold-out')) badges.insertAdjacentHTML('afterbegin', '<li class="badge badge--sold-out">Sold out</li>');
    }
    info.querySelectorAll('[data-add-to-cart]').forEach((b) => b.setAttribute('aria-describedby', ''));
    info.classList.add('is-sold-out');
  };

  /* ---------- 1. Reviews with fit feedback ---------- */
  const FIT_SCORE = { small: -1, true: 0, large: 1 };
  const FIT_LABEL = { small: 'Runs small', true: 'True to size', large: 'Runs large' };
  const REVIEWS = (handle) => `cc-preview-reviews:${handle}`;

  // Deterministic sample reviews (clearly tagged) so the preview shows the system working.
  const seeded = (seed) => {
    let h = 2166136261;
    for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  };
  const NAMES = ['Jake R.', 'Marcus T.', 'Eli W.', 'Dani S.', 'Cole B.', 'Ruben M.', 'Tyler H.', 'Ava P.', 'Nate G.', 'Luis C.', 'Sam K.', 'Wes D.', 'Jordan F.', 'Mia L.'];
  const NOTES = {
    true: ['Fits exactly how the size finder said.', 'Took my usual size, perfect fit.', 'True to size, the oversized cut is spot on.', 'Usual size and it drapes right.'],
    large: ['Roomy. Size down if you want it closer.', 'Runs a little big, which I like for the look.', 'Bigger than my other tees, sized down next time.'],
    small: ['Slightly snug across the shoulders, size up if broad.', 'A touch shorter than I expected, size up for length.'],
  };
  const PRAISE = {
    'T-Shirt': ['Heavy fabric, the print is crisp.', 'Back graphic looks even better in person.', 'Thick cotton, no see-through.'],
    'Long Sleeve': ['Sleeve prints are clean, wash held up.', 'Great weight for fall.'],
    Hoodie: ['Seriously heavy fleece, warm.', 'Hood holds its shape. Print is sharp.'],
    Crewneck: ['Soft inside, embroidery is clean.', 'Colour is even better in person.'],
    Outerwear: ['Solid hardware, well made.', 'Sturdy canvas that will break in nicely.'],
  };
  const sampleReviews = (p) => {
    const rnd = seeded(p.handle);
    const n = 6 + Math.floor(rnd() * 9);
    const fitBias = p.type === 'Outerwear' ? [0.18, 0.67, 0.15] : [0.08, 0.72, 0.2]; // small, true, large
    return Array.from({ length: n }, (_, i) => {
      const r = rnd();
      const fit = r < fitBias[0] ? 'small' : r < fitBias[0] + fitBias[1] ? 'true' : 'large';
      const inches = 67 + Math.floor(rnd() * 9); // 5'7"–6'3"
      const sizeIdx = Math.max(0, Math.min(p.sizes.length - 1, Math.round((inches - 67) / 3 + (rnd() - 0.5) + (fit === 'large' ? -0.4 : fit === 'small' ? 0.4 : 0))));
      const praise = PRAISE[p.type] || PRAISE['T-Shirt'];
      return {
        name: NAMES[Math.floor(rnd() * NAMES.length)],
        rating: rnd() < 0.78 ? 5 : 4,
        fit,
        height: `${Math.floor(inches / 12)}'${inches % 12}"`,
        size: p.sizes[sizeIdx] || p.sizes[0],
        text: `${NOTES[fit][Math.floor(rnd() * NOTES[fit].length)]} ${praise[Math.floor(rnd() * praise.length)]}`,
        sample: true,
        ago: `${2 + Math.floor(rnd() * 10) + i * 3} days ago`,
      };
    });
  };

  const allReviews = (p) => [...store.get(REVIEWS(p.handle), []), ...sampleReviews(p)];

  const summarize = (list) => {
    const counts = { small: 0, true: 0, large: 0 };
    list.forEach((r) => counts[r.fit]++);
    const n = list.length || 1;
    const avg = list.reduce((s, r) => s + FIT_SCORE[r.fit], 0) / n;
    const verdict = avg <= -0.3 ? 'small' : avg >= 0.3 ? 'large' : 'true';
    const rating = list.reduce((s, r) => s + r.rating, 0) / n;
    return { counts, n: list.length, avg, verdict, rating, pct: Math.round((counts[verdict] / n) * 100) };
  };

  const fitMeter = (sum, compact) => `
<div class="fitm${compact ? ' fitm--compact' : ''}">
  <p class="fitm__headline">Most people say: <strong>${FIT_LABEL[sum.verdict]}</strong>${compact ? ` <a href="#reviews" class="fitm__link">${sum.n} reviews</a>` : ''}</p>
  <div class="fitm__scale" aria-hidden="true"><span>Runs small</span><span>True to size</span><span>Runs large</span><i style="left:${(50 + sum.avg * 50).toFixed(1)}%"></i></div>
  ${compact ? '' : `<ul class="fitm__bars" role="list">${['small', 'true', 'large'].map((k) => `<li><span>${FIT_LABEL[k]}</span><span class="fitm__bar"><b style="width:${sum.n ? Math.round((sum.counts[k] / sum.n) * 100) : 0}%"></b></span><span>${sum.n ? Math.round((sum.counts[k] / sum.n) * 100) : 0}%</span></li>`).join('')}</ul>`}
</div>`;

  const reviewHTML = (r) => `
<li class="rv">
  <div class="rv__top">${stars(r.rating)}<span class="rv__fit rv__fit--${r.fit}">${FIT_LABEL[r.fit]}</span>${r.sample ? '<span class="rv__sample">Sample review</span>' : ''}</div>
  <p class="rv__text">${esc(r.text)}</p>
  <p class="rv__meta"><strong>${esc(r.name)}</strong> · ${esc(r.height)} · bought ${esc(r.size)} · ${esc(r.ago || 'just now')}</p>
</li>`;

  const setupReviews = (info) => {
    const p = byUrl.get(fileOf(info.dataset.url));
    if (!p || !p.sizes.length || info.closest('dialog') || document.getElementById('reviews')) return;
    const section = document.createElement('section');
    section.id = 'reviews';
    section.className = 'section section--default reviews color-scheme-1';
    section.setAttribute('aria-labelledby', 'reviews-title');
    const anchor = info.closest('.shopify-section') || info;
    anchor.after(section);

    const sizeGroup = [...info.querySelectorAll('variant-picker fieldset')].find(
      (g) => g.querySelector('.variant-picker__name')?.textContent.trim().toLowerCase() === 'size'
    );
    const slot = document.createElement('div');
    slot.className = 'fitm-slot';
    sizeGroup?.querySelector('.variant-picker__options')?.after(slot);

    const formId = `review-${p.handle}`;
    const dialog = document.createElement('dialog');
    dialog.id = formId;
    dialog.className = 'drawer drawer--right review-drawer color-scheme-1';
    dialog.setAttribute('aria-labelledby', `${formId}-title`);
    dialog.innerHTML = `<div class="drawer__inner">
      <header class="drawer__header"><h2 id="${formId}-title" class="drawer__title h4">Review the ${esc(p.title)}</h2><button type="button" class="icon-button" data-close-dialog aria-label="Close">${closeIcon}</button></header>
      <form class="drawer__body rv-form" novalidate>
        <fieldset class="rv-form__group"><legend class="ff-label">Rating</legend><div class="rv-form__stars">${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="${formId}-r${n}" name="rating" value="${n}"${n === 5 ? ' checked' : ''}><label for="${formId}-r${n}" title="${n} stars">${star(true)}</label>`).join('')}</div></fieldset>
        <fieldset class="rv-form__group"><legend class="ff-label">How did it fit?</legend><div class="rv-form__fit">
          ${['small', 'true', 'large'].map((k) => `<label class="ff-choice"><input type="radio" name="fit" value="${k}"${k === 'true' ? ' checked' : ''}><span class="ff-choice__card"><span class="ff-choice__label">${FIT_LABEL[k]}</span></span></label>`).join('')}</div></fieldset>
        <div class="rv-form__row">
          <div class="field"><label class="field__label" for="${formId}-size">Size bought</label><div class="select"><select class="select__input" id="${formId}-size" name="size">${p.sizes.map((s) => `<option${s === 'M' ? ' selected' : ''}>${s}</option>`).join('')}</select></div></div>
          <div class="field"><label class="field__label" for="${formId}-height">Your height</label><div class="select"><select class="select__input" id="${formId}-height" name="height">${Array.from({ length: 21 }, (_, i) => 62 + i).map((h) => `<option${h === 70 ? ' selected' : ''}>${Math.floor(h / 12)}'${h % 12}"</option>`).join('')}</select></div></div>
        </div>
        <div class="field"><label class="field__label" for="${formId}-name">Name</label><input class="field__input" id="${formId}-name" name="name" autocomplete="given-name" placeholder="First name and last initial"></div>
        <div class="field"><label class="field__label" for="${formId}-text">Your review</label><textarea class="field__input" id="${formId}-text" name="text" rows="4" placeholder="How's the fabric, the print, the fit?"></textarea></div>
        <p class="form-message form-message--error" role="alert" data-rv-error hidden></p>
      </form>
      <footer class="drawer__footer"><button type="button" class="button button--primary button--full" data-rv-submit>Post review</button></footer>
    </div>`;
    document.body.appendChild(dialog);

    const render = () => {
      const list = allReviews(p);
      const sum = summarize(list);
      slot.innerHTML = fitMeter(sum, true);
      section.innerHTML = `<div class="container reviews__grid">
        <div class="reviews__summary">
          <p class="eyebrow">Reviews</p>
          <h2 id="reviews-title" class="h1">${sum.rating.toFixed(1)} ${stars(sum.rating)}</h2>
          <p class="reviews__count">${sum.n} reviews</p>
          ${fitMeter(sum, false)}
          <p class="reviews__tip">Reviewers' heights and sizes are listed so you can compare. Not sure? <button type="button" class="link-button" data-rv-finder>Find my size</button></p>
          <button type="button" class="button button--outline button--full" data-open-dialog="${formId}">Write a review</button>
          <p class="reviews__note">Preview: reviews tagged "Sample review" show how this works and are replaced by real customer reviews on Shopify.</p>
        </div>
        <ul class="reviews__list" role="list">${list.map(reviewHTML).join('')}</ul>
      </div>`;
    };

    dialog.addEventListener('click', (event) => {
      if (!event.target.closest('[data-rv-submit]')) return;
      const form = dialog.querySelector('form');
      const data = new FormData(form);
      const text = String(data.get('text') || '').trim();
      const name = String(data.get('name') || '').trim();
      const error = dialog.querySelector('[data-rv-error]');
      if (text.length < 10 || !name) {
        error.textContent = !name ? 'Add your name (first name and last initial is fine).' : 'Write at least a sentence about it.';
        error.hidden = false;
        return;
      }
      const mine = store.get(REVIEWS(p.handle), []);
      mine.unshift({ name, rating: Number(data.get('rating')), fit: data.get('fit'), height: data.get('height'), size: data.get('size'), text, ago: 'just now' });
      store.set(REVIEWS(p.handle), mine);
      form.reset();
      error.hidden = true;
      render();
      window.theme?.dialogs?.close(dialog);
      window.theme?.announce?.('Thanks, your review is posted');
    });

    section.addEventListener('click', (event) => {
      if (!event.target.closest('[data-rv-finder]')) return;
      info.querySelector('.ff-entry__button')?.click();
    });
    render();
  };

  /* ---------- 3. Countdown to the next drop ---------- */
  const setupCountdown = () => {
    const drop = CAT.nextDrop;
    const hero = document.getElementById('shopify-section-template--index__hero');
    if (!drop || !hero) return;
    const at = new Date(drop.date);
    const lastSoldOut = CAT.products.filter((p) => p.soldOut && p.collections.includes('all'));
    const section = document.createElement('div');
    section.className = 'shopify-section section-countdown';
    section.innerHTML = `<section class="section section--default countdown color-scheme-3 grain" aria-labelledby="countdown-title">
      <div class="container countdown__grid">
        <div class="countdown__intro">
          <p class="eyebrow">Next drop</p>
          <h2 id="countdown-title" class="display display--large">${esc(drop.number)}</h2>
          <p class="countdown__name">${esc(drop.name)}</p>
          <p class="countdown__teaser">${esc(drop.teaser)}</p>
        </div>
        <div class="countdown__right">
          <div class="countdown__clock" role="timer" aria-live="off" data-countdown>
            ${['Days', 'Hours', 'Min', 'Sec'].map((u) => `<div><span data-unit="${u}">00</span><small>${u}</small></div>`).join('')}
          </div>
          <p class="countdown__date">${at.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}</p>
          <div class="countdown__signup"><p class="countdown__signup-title">Get on the list. Early access, one hour before everyone.</p>
            ${contactForm({ id: 'drop-waitlist', label: 'Email or mobile number', cta: 'Join the list', context: `drop:${drop.number}` })}</div>
        </div>
      </div>
      ${lastSoldOut.length ? `<div class="container countdown__sold"><p class="eyebrow">Sold out last drop</p><ul class="countdown__sold-list" role="list">${lastSoldOut
        .map((p) => `<li><a href="${p.url}"><img src="${p.colors[0].images[0].src}" alt="" width="1200" height="1500" loading="lazy"><span>${esc(p.title)}</span><b>Sold out</b></a></li>`)
        .join('')}</ul></div>` : ''}
    </section>`;
    // After all of Drop 001 (features and the edit grid), so the drop comes first, then the sign-up.
    const after = document.getElementById('shopify-section-template--index__featured-products') || document.getElementById('shopify-section-template--index__values') || hero;
    after.after(section);

    const units = Object.fromEntries([...section.querySelectorAll('[data-unit]')].map((el) => [el.dataset.unit, el]));
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const ms = at - Date.now();
      if (ms <= 0) {
        section.querySelector('[data-countdown]').outerHTML = `<p class="countdown__live">${esc(drop.number)} is live.</p>`;
        return;
      }
      const s = Math.floor(ms / 1000);
      units.Days.textContent = pad(Math.floor(s / 86400));
      units.Hours.textContent = pad(Math.floor((s % 86400) / 3600));
      units.Min.textContent = pad(Math.floor((s % 3600) / 60));
      units.Sec.textContent = pad(s % 60);
      window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    tick();

    // Also in the announcement bar, on every visit to the home page.
    const list = document.querySelector('.announcement__list');
    if (list && !list.querySelector('[data-drop-item]')) {
      const days = Math.max(0, Math.ceil((at - Date.now()) / 86400000));
      const li = document.createElement('li');
      li.className = 'announcement__item';
      li.setAttribute('data-announcement-item', '');
      li.setAttribute('data-drop-item', '');
      li.innerHTML = `<a href="#countdown-title" class="announcement__link">${esc(drop.number)} lands in ${days} days. Join the list</a>`;
      list.appendChild(li);
    }
  };

  const start = () => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'assets/engage.css';
    document.head.appendChild(css);
    document.querySelectorAll('product-info').forEach((info) => {
      setupNotify(info);
      // Reviews stay off until real customer reviews exist (a Shopify reviews app takes over).
    });
    document.addEventListener('dialog:open', (event) => event.target.querySelectorAll?.('product-info').forEach(setupNotify));
    setupCountdown();
  };

  // Loaded at the end of <body>: the page is parsed, and running now (before the
  // theme's deferred script) lets the countdown join the announcement rotation.
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
