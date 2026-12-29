/* Cinder County signature reveal.

   Product pages: a CC branding iron burns onto the main photo, the photo
   "develops" like an old film print (warm sepia and soft to full colour), and
   a drop tag types itself out. Each chapter adds its own touch:
     Open Range      dust drifts across and settles
     After Dark      the product name flickers on like a neon motel sign
     County Service  a red INSPECTED ticket stamps onto the corner
   Collection grids: cards develop one after another as they scroll into view.

   The main effect is done in about a second and never blocks clicks. It plays
   once per page load, not on colour or size changes, and is skipped entirely
   for anyone who has reduced motion turned on. Styles live in base.css. */
(() => {
  'use strict';

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const CAT = window.CC_CATALOG;
  const root = document.documentElement;
  root.classList.add('ccr-on'); // normally already set by the snippet at the top of the page
  root.classList.add('ccr-js'); // the script is here: it develops the cards (the CSS fallback stands down)

  const fileOf = (href) => String(href || '').split('#')[0].split('?')[0].split('/').pop();
  const products = CAT ? CAT.products : [];
  const byUrl = new Map(products.map((p, i) => [p.url, { p, i }]));

  // Numbers printed on the garments where they exist; otherwise the catalog position.
  const PRINTED = { 'county-line-service-tee': 'CC-001', 'county-supply-department-crewneck': 'CC-026' };
  const CHAPTER = { 'county-line': 'Open Range', 'after-dark': 'After Dark', 'county-service': 'County Service' };

  const IRON = `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" stroke-width="6"/>
    <circle cx="60" cy="60" r="41" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 4"/>
    <text x="60" y="71" text-anchor="middle" fill="currentColor" font-family="Barlow Condensed, sans-serif" font-weight="600" font-size="40" letter-spacing="1">CC</text>
    <rect x="34" y="80" width="52" height="5" rx="1" fill="currentColor"/>
  </svg>`;

  /* ---------- Product page ---------- */
  const revealProduct = () => {
    const info = [...document.querySelectorAll('product-info')].find((el) => !el.closest('dialog'));
    if (!info) return;
    const entry = byUrl.get(fileOf(info.dataset.url));
    const slide = info.querySelector('[data-refresh="gallery"] .gallery__slide');
    const image = slide?.querySelector('.gallery__image');
    if (!entry || !slide || !image) return root.classList.add('ccr-done');
    const { p, i } = entry;
    const chapter = CHAPTER[p.drop] || 'Drop 001';
    const code = PRINTED[p.handle] || `CC-${String(i + 1).padStart(3, '0')}`;

    slide.classList.add('ccr-host'); // the photo itself develops in CSS from first paint
    const fx = document.createElement('div');
    fx.className = `ccr ccr--${p.drop || 'default'}`;
    fx.setAttribute('aria-hidden', 'true');
    fx.innerHTML = `<span class="ccr__grain"></span><span class="ccr__iron">${IRON}</span><span class="ccr__tag"></span>`;
    slide.appendChild(fx);

    // Drop tag, typed out like a label maker.
    const tag = fx.querySelector('.ccr__tag');
    const text = `DROP 001 · ${chapter.toUpperCase()} · NO. ${code}`;
    let n = 0;
    window.setTimeout(function type() {
      tag.textContent = text.slice(0, ++n);
      if (n < text.length) window.setTimeout(type, 26);
    }, 420);

    // Chapter twist.
    if (p.drop === 'county-line') {
      const dust = document.createElement('span');
      dust.className = 'ccr__dust';
      for (let k = 0; k < 28; k++) {
        const mote = document.createElement('i');
        mote.style.setProperty('--x', `${Math.random() * 100}%`);
        mote.style.setProperty('--y', `${Math.random() * 100}%`);
        mote.style.setProperty('--dx', `${30 + Math.random() * 90}px`);
        mote.style.setProperty('--dy', `${10 + Math.random() * 40}px`);
        mote.style.setProperty('--s', `${1.5 + Math.random() * 3.5}px`);
        mote.style.setProperty('--d', `${Math.random() * 500}ms`);
        dust.appendChild(mote);
      }
      fx.appendChild(dust);
    } else if (p.drop === 'after-dark') {
      info.querySelector('.product__title')?.classList.add('ccr-neon');
    } else if (p.drop === 'county-service') {
      fx.insertAdjacentHTML('beforeend', '<span class="ccr__stamp">Inspected<small>County Service Dept.</small></span>');
      window.setTimeout(() => slide.classList.add('ccr-thud'), 560);
    }

    // Tidy up once everything has played; nothing is left on the photo.
    window.setTimeout(() => {
      fx.remove();
      root.classList.add('ccr-done'); // colour changes after this swap photos without replaying
      slide.classList.remove('ccr-host', 'ccr-thud');
      info.querySelector('.ccr-neon')?.classList.remove('ccr-neon');
    }, 3600);
  };

  /* ---------- Cards develop as they scroll into view ---------- */
  const seen = new WeakSet();
  let queue = [];
  let flushing = false;
  const flush = () => {
    flushing = false;
    queue.forEach((card, k) => {
      card.style.setProperty('--ccr-delay', `${k * 90}ms`);
      card.classList.add('is-developed');
    });
    queue = [];
  };
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          queue.push(e.target);
        });
        if (queue.length && !flushing) {
          flushing = true;
          window.requestAnimationFrame(flush);
        }
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.15 })
    : null;

  const watchCards = (scope) => {
    scope.querySelectorAll?.('article.product-card').forEach((card) => {
      if (seen.has(card)) return;
      seen.add(card);
      if (!io) return;
      card.classList.add('ccr-card');
      io.observe(card);
    });
  };

  const start = () => {
    revealProduct();
    watchCards(document);
    // Cards are re-drawn by filters, sorting, "Load more" and the cart: catch new ones.
    new MutationObserver((records) => {
      records.forEach((r) => r.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return;
        if (node.matches('article.product-card')) watchCards(node.parentElement || document);
        else watchCards(node);
      }));
    }).observe(document.body, { childList: true, subtree: true });
  };

  // Run after the preview engine has drawn the cards (it starts on DOMContentLoaded).
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
