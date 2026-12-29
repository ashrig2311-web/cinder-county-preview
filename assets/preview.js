/* Cinder County static preview engine.

   The preview has no Shopify server behind it, so every request the theme
   makes for a cart, a variant or the next page of a collection used to come
   back as the same static page (endless repeated "Load more" products) or as
   an error page (raw "Unexpected token '<'..." text after Add to cart).

   This file stands in for the server, using assets/catalog.js as the single
   source of truth:
   - cart: /cart/add.js, /cart/change.js, /cart/update.js and /cart.js are
     answered in the browser (kept in localStorage), with the same section
     HTML the theme expects, so the drawer, cart page and header count work;
   - variants: colour/size changes update price, stock, buttons and photos
     in place instead of asking the server for a re-render;
   - collections: filters, sort and "Load more" run on the catalog;
   - product cards anywhere on the page are refreshed from the catalog
     (sold-out state, badges, colour counts, prices).

   It is only for the preview: on a real Shopify store, theme.js talks to
   Shopify and this file is not included. */
(() => {
  'use strict';

  const CAT = window.CC_CATALOG;
  if (!CAT) return;

  /* ---------- Lookups and formatting ---------- */
  const products = CAT.products;
  const byUrl = new Map(products.map((p) => [p.url, p]));
  const variants = new Map();
  products.forEach((p) => p.variants.forEach((v) => variants.set(String(v.id), { product: p, variant: v })));

  const money = (cents) =>
    (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
  const esc = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fileOf = (href) => String(href || '').split('#')[0].split('?')[0].split('/').pop();
  const productFromHref = (href) => byUrl.get(fileOf(href)) || null;
  const colorOf = (p, name) => p.colors.find((c) => c.name === name) || p.colors[0];
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  const ICON = {
    plus: '<path d="M12 4v16M4 12h16"/>',
    minus: '<path d="M4 12h16"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
  };
  const icon = (name, size = 16) =>
    `<svg class="icon icon--${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false">${ICON[name]}</svg>`;

  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

  /* ---------- Product cards ---------- */
  const cardHTML = (p, { sizes = '(min-width: 990px) 25vw, 50vw', heading = 'h3', eager = false } = {}) => {
    const shots = p.colors[0].images;
    const [a, b] = shots;
    const badges = p.badges.map(([kind, label]) => `<li class="badge badge--${kind}">${esc(label)}</li>`).join('');
    const quick = p.soldOut
      ? ''
      : `<div class="product-card__quick"><button type="button" class="quick-add" data-quick-add="${p.url}" aria-haspopup="dialog" aria-label="Choose options for ${esc(p.title)}">${icon('plus', 14)}<span>Choose options</span></button></div>`;
    const meta = p.colors.length > 1 ? `<p class="product-card__meta">${p.colors.length} colors</p>` : '';
    return `<article class="product-card${p.soldOut ? ' product-card--sold-out' : ''}" data-handle="${p.handle}">
  <div class="product-card__media"><img src="${a.src}"${a.s ? ` srcset="${a.s} 720w, ${a.src} ${a.w}w"` : ''} alt="${esc(a.alt)}" width="1200" height="1500" sizes="${sizes}" loading="${eager ? 'eager' : 'lazy'}" class="product-card__image">${
    b ? `<img src="${b.src}"${b.s ? ` srcset="${b.s} 720w, ${b.src} ${b.w}w"` : ''} alt="" width="1200" height="1500" sizes="${sizes}" loading="lazy" class="product-card__image product-card__image--hover">` : ''
  }<ul class="badges product-card__badges" role="list">${badges}</ul>${quick}</div>
  <div class="product-card__info">
    <${heading} class="product-card__title"><a href="${p.url}" class="product-card__link">${esc(p.title)}</a></${heading}>${meta}<div class="price product-card__price"><span class="price__current">${money(p.price)}</span></div>
  </div>
</article>`;
  };

  // Static cards anywhere on the page get the catalog's current state.
  const refreshCards = (root = document) => {
    root.querySelectorAll('article.product-card').forEach((article) => {
      const p = productFromHref(article.querySelector('.product-card__link')?.getAttribute('href'));
      if (!p) return;
      const heading = article.querySelector('.product-card__title')?.tagName.toLowerCase() || 'h3';
      const sizes = article.querySelector('.product-card__image')?.getAttribute('sizes') || undefined;
      const wrap = document.createElement('div');
      wrap.innerHTML = cardHTML(p, { heading, sizes });
      article.replaceWith(wrap.firstElementChild);
    });
  };

  /* ---------- Variants (colour / size) ---------- */
  const optionName = (group) => group.querySelector('.variant-picker__name')?.textContent.trim().toLowerCase();

  const currentVariant = (info) => {
    const p = productFromHref(info.dataset.url);
    if (!p) return null;
    const picked = {};
    info.querySelectorAll('variant-picker fieldset.variant-picker__group').forEach((group) => {
      const checked = group.querySelector('.variant-picker__input:checked');
      if (checked) picked[optionName(group)] = checked.value;
    });
    const color = picked.color || p.colors[0].name;
    const size = p.sizes.length ? picked.size || p.sizes[0] : null;
    const variant = p.variants.find((v) => v.color === color && v.size === size) || p.variants[0];
    return { p, variant };
  };

  const galleryFor = (info, p, colorName) => {
    const old = info.querySelector('[data-refresh="gallery"] media-gallery');
    if (!old) return;
    const shots = colorOf(p, colorName).images;
    const fresh = old.cloneNode(true);
    const track = fresh.querySelector('[data-gallery-track]');
    if (!track) return;
    track.innerHTML = shots
      .map(
        (shot, i) =>
          `<li class="gallery__slide" data-gallery-slide data-media-id="${p.id}${i}"><img src="${shot.src}" alt="${esc(shot.alt)}" width="1200" height="1500" sizes="(min-width: 990px) 30vw, 100vw" loading="${i ? 'lazy' : 'eager'}" class="gallery__image"></li>`
      )
      .join('');
    const counter = fresh.querySelector('.gallery__counter');
    if (counter) counter.innerHTML = `<span data-gallery-current>1</span> / ${shots.length}`;
    fresh.querySelectorAll('.gallery__thumbs').forEach((thumbs) => thumbs.remove());
    old.replaceWith(fresh); // a new element, so the gallery re-initialises itself
  };

  const applyVariant = (info, colorChanged = false) => {
    const state = currentVariant(info);
    if (!state) return;
    const { p, variant } = state;

    info.querySelectorAll('variant-picker fieldset.variant-picker__group').forEach((group) => {
      const name = optionName(group);
      const checked = group.querySelector('.variant-picker__input:checked');
      const label = group.querySelector('.variant-picker__selected');
      if (checked && label) label.textContent = checked.value;
      group.querySelectorAll('.variant-picker__input').forEach((input) => {
        const available =
          name === 'size'
            ? p.variants.some((v) => v.size === input.value && v.color === variant.color && v.available)
            : p.variants.some((v) => v.color === input.value && v.available);
        input.toggleAttribute('data-unavailable', !available);
      });
    });

    info.querySelectorAll('input[name="id"]').forEach((input) => (input.value = variant.id));
    info
      .querySelectorAll('[data-refresh="price"] .price__current, [data-refresh="sticky-price"] .price__current, .button__meta')
      .forEach((el) => (el.textContent = money(p.price)));

    const label = variant.available ? 'Add to cart' : 'Sold out';
    info.querySelectorAll('[data-add-to-cart]').forEach((button) => {
      button.disabled = !variant.available;
      const text = button.querySelector('span:not(.button__meta)');
      if (text) text.textContent = label;
    });
    info.querySelectorAll('[data-refresh="sticky-button"] .button').forEach((button) => {
      button.disabled = !variant.available;
      button.textContent = label;
    });
    info.querySelectorAll('[data-form-error]').forEach((box) => (box.hidden = true));

    const selected = info.querySelector('[data-selected-variant]');
    if (selected) {
      selected.textContent = JSON.stringify({
        id: variant.id,
        title: [variant.color, variant.size].filter(Boolean).join(' / '),
        price: p.price,
        available: variant.available,
      });
    }
    if (colorChanged) galleryFor(info, p, variant.color);
  };

  // Answer option changes here instead of asking the (missing) server for a re-render.
  document.addEventListener(
    'change',
    (event) => {
      const input = event.target.closest?.('.variant-picker__input');
      const info = input?.closest('product-info');
      if (!info || !productFromHref(info.dataset.url)) return;
      event.stopPropagation();
      applyVariant(info, optionName(input.closest('fieldset')) === 'color');
    },
    true
  );

  /* ---------- Cart ---------- */
  const STORE = 'cc-preview-cart';
  let lines = null;

  const readCart = () => {
    if (lines) return lines;
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORE);
    } catch (error) {
      try {
        raw = window.sessionStorage.getItem(STORE);
      } catch (inner) {
        raw = null;
      }
    }
    try {
      lines = (JSON.parse(raw || '[]') || []).filter((line) => variants.has(String(line.id)) && line.quantity > 0);
    } catch (error) {
      lines = [];
    }
    return lines;
  };

  const writeCart = () => {
    const raw = JSON.stringify(lines);
    try {
      window.localStorage.setItem(STORE, raw);
    } catch (error) {
      try {
        window.sessionStorage.setItem(STORE, raw);
      } catch (inner) {
        /* memory only */
      }
    }
  };

  const cartItems = () =>
    readCart().map((line, index) => {
      const { product: p, variant: v } = variants.get(String(line.id));
      return { line: index + 1, key: String(line.id), quantity: line.quantity, p, v, total: p.price * line.quantity };
    });

  const cartState = () => {
    const items = cartItems();
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = items.reduce((sum, item) => sum + item.total, 0);
    return { items, count, subtotal, label: `Cart, ${plural(count, 'item')}` };
  };

  const lineHTML = (item) => {
    const shot = colorOf(item.p, item.v.color).images[0];
    const options = [
      item.p.colors.length > 1 || item.p.colors[0].name !== 'Default' ? ['Color', item.v.color] : null,
      item.v.size ? ['Size', item.v.size] : null,
    ]
      .filter(Boolean)
      .map(([k, v]) => `<div class="cart-item__option"><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
      .join('');
    const t = esc(item.p.title);
    return `<li class="cart-item" data-cart-item data-key="${item.key}">
  <a href="${item.p.url}" class="cart-item__media" tabindex="-1" aria-hidden="true"><img src="${shot.src}" alt="" width="1200" height="1500" loading="lazy" class="cart-item__image"></a>
  <div class="cart-item__details">
    <div class="cart-item__heading"><a href="${item.p.url}" class="cart-item__title">${t}</a><span class="cart-item__price">${money(item.total)}</span></div>
    ${options ? `<dl class="cart-item__options">${options}</dl>` : ''}
    <div class="cart-item__actions">
      <quantity-input class="quantity">
        <button type="button" class="quantity__button" data-quantity-minus aria-label="Decrease quantity for ${t}">${icon('minus', 14)}</button>
        <input class="quantity__input" type="number" inputmode="numeric" min="0" value="${item.quantity}" data-line="${item.line}" aria-label="Quantity for ${t}">
        <button type="button" class="quantity__button" data-quantity-plus aria-label="Increase quantity for ${t}">${icon('plus', 14)}</button>
      </quantity-input>
      <button type="button" class="link-button" data-cart-remove data-line="${item.line}">Remove</button>
    </div>
    <p class="form-message form-message--error cart-item__error" role="alert" data-line-error hidden></p>
  </div>
</li>`;
  };

  const FREE_SHIPPING = 7500; // free US shipping threshold, in cents

  // Totals print like an old gas-station receipt from the Last Fuel Stop.
  const totalsHTML = (state) => {
    const free = state.subtotal >= FREE_SHIPPING;
    const items = `${state.count} item${state.count === 1 ? '' : 's'}`;
    return `<div class="cart-totals">
  <div class="cc-receipt-wrap"><div class="cc-receipt">
    <p class="cc-receipt__head"><b>Last Fuel Stop</b><span>Cinder County Supply &middot; Drop 001</span></p>
    <div class="cart-totals__row cc-receipt__row cc-receipt__row--items"><span>${items}</span><i aria-hidden="true"></i><span>${money(state.subtotal)}</span></div>
    <div class="cart-totals__row cc-receipt__row"><span>Shipping (US)</span><i aria-hidden="true"></i><span>${free ? 'FREE' : 'At checkout'}</span></div>
    <div class="cart-totals__row cart-totals__row--subtotal cc-receipt__row"><span>Subtotal</span><i aria-hidden="true"></i><span>${money(state.subtotal)}</span></div>
    <p class="cc-receipt__foot"><span>Thank you &middot; Drive safe</span><span class="cc-receipt__code" aria-hidden="true"></span></p>
  </div></div>
  <p class="cart-totals__note">${free ? 'Free US shipping applied. Taxes calculated at checkout.' : 'Shipping and taxes calculated at checkout.'}</p>
  <button type="button" class="button button--primary button--full" data-cc-checkout>Check out</button>
  <p class="form-message" role="status" data-cc-checkout-note hidden>Preview only: checkout opens on Shopify once the store is live.</p>
</div>`;
  };

  // Empty-cart markup and headers are kept from the page so the theme's own design is reused.
  const pristine = new Map();
  const remember = (root) => {
    const contents = root.querySelector('[data-cart-contents]');
    if (contents && !pristine.has(root)) {
      pristine.set(root, {
        empty: contents.innerHTML,
        header: contents.querySelector('.drawer__header, .page-heading')?.outerHTML || '',
      });
    }
    return contents;
  };

  /* ---------- Free-shipping road: a pickup drives toward the $75 sign ---------- */
  let roadFrom = null; // where the truck was before this render (0..1); null = first render, no drive
  const TRUCK = `<svg viewBox="0 0 66 34" width="66" height="34" aria-hidden="true" focusable="false">
    <path class="cc-road__body" d="M4 15h26v-5h12.5l7.5 8.5H60a3 3 0 0 1 3 3V26a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 26V16a1 1 0 0 1 1-1z"/>
    <path class="cc-road__glass" d="M33.5 12.5h7.8l5.6 6.5H33.5z"/>
    <rect class="cc-road__tail" x="3" y="17" width="2.6" height="3.4" rx=".6"/>
    <rect class="cc-road__lamp" x="60.4" y="20.5" width="2.6" height="2.4" rx=".6"/>
    <g class="cc-road__wheel" style="transform-origin: 15px 27.5px"><circle cx="15" cy="27.5" r="5.5"/><path d="M15 23v9M10.5 27.5h9"/></g>
    <g class="cc-road__wheel" style="transform-origin: 51px 27.5px"><circle cx="51" cy="27.5" r="5.5"/><path d="M51 23v9M46.5 27.5h9"/></g>
  </svg>`;

  const roadHTML = (state) => {
    const p = Math.min(1, state.subtotal / FREE_SHIPPING);
    const left = Math.max(0, FREE_SHIPPING - state.subtotal);
    const done = p >= 1;
    const start = roadFrom === null ? p : roadFrom;
    const msg = done
      ? '<strong>Free shipping unlocked.</strong> The road&rsquo;s clear.'
      : `<strong>${money(left)}</strong> to go for free shipping`;
    return `<div class="cc-road${done ? ' is-unlocked' : ''}" data-cc-road data-p="${p.toFixed(4)}" style="--p: ${start.toFixed(4)}">
  <p class="cc-road__msg">${msg}</p>
  <div class="cc-road__track" aria-hidden="true">
    <span class="cc-road__line"></span>
    <span class="cc-road__truck"><span class="cc-road__dust"></span>${TRUCK}</span>
    <span class="cc-road__sign"><b>${done ? 'Free' : '$75'}</b><small>shipping</small></span>
  </div>
</div>`;
  };

  // Each road is drawn where the truck was and carries its new spot in data-p. The theme swaps the
  // drawer's HTML in a moment after we render, so drive whichever road actually lands in the page.
  const drive = (road) => {
    const target = road.dataset.p;
    if (parseFloat(road.style.getPropertyValue('--p')) === parseFloat(target)) return;
    window.requestAnimationFrame(() => {
      if (!road.isConnected) return;
      void road.offsetWidth; // lock in the old position so the move animates
      road.classList.add('is-driving');
      road.style.setProperty('--p', target);
      window.setTimeout(() => road.classList.remove('is-driving'), 2100);
    });
  };
  const driveTrucks = () => document.querySelectorAll('[data-cc-road]').forEach(drive);
  new MutationObserver((records) => {
    records.forEach((r) => r.addedNodes.forEach((node) => {
      if (node.nodeType !== 1) return;
      if (node.matches('[data-cc-road]')) drive(node);
      else node.querySelectorAll('[data-cc-road]').forEach(drive);
    }));
  }).observe(document.documentElement, { childList: true, subtree: true });

  const sectionHTML = (root, state) => {
    const saved = pristine.get(root) || { empty: '', header: '' };
    const isDrawer = root.querySelector('dialog') !== null || root.dataset.sectionId === 'cart-drawer';
    if (!state.items.length) return saved.empty;
    const list = `<ul class="cart-items${isDrawer ? '' : ' cart-items--page'}" role="list">${state.items.map(lineHTML).join('')}</ul>`;
    if (isDrawer) {
      return `${saved.header}<div class="drawer__body">${roadHTML(state)}${list}</div><footer class="drawer__footer">${totalsHTML(state)}</footer>`;
    }
    return `${saved.header}${roadHTML(state)}<div class="cart__layout"><div>${list}</div><aside class="cart__summary">${totalsHTML(state)}</aside></div>`;
  };

  const renderCart = () => {
    const state = cartState();
    document.querySelectorAll('cart-root').forEach((root) => {
      const contents = remember(root);
      if (!contents) return;
      contents.innerHTML = sectionHTML(root, state);
      contents.dataset.itemCount = state.count;
      contents.dataset.cartLabel = state.label;
      refreshCards(contents);
    });
    document.querySelectorAll('[data-cart-count]').forEach((bubble) => {
      bubble.textContent = state.count;
      bubble.hidden = state.count === 0;
    });
    document.querySelectorAll('[data-cart-toggle]').forEach((toggle) => toggle.setAttribute('aria-label', state.label));
    // Next render starts the truck from here; drive it if it moved.
    const moved = roadFrom !== null;
    roadFrom = Math.min(1, state.subtotal / FREE_SHIPPING);
    if (moved) driveTrucks();
    return state;
  };

  // What the theme expects back: { sections: { [id]: html containing [data-cart-contents] } }.
  const sectionsFor = (ids) => {
    const state = renderCart();
    const out = {};
    String(ids || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .forEach((id) => {
        const root = document.querySelector(`cart-root[data-section-id="${CSS.escape(id)}"]`);
        if (!root) return;
        const contents = root.querySelector('[data-cart-contents]');
        out[id] = `<div><div data-cart-contents data-item-count="${state.count}" data-cart-label="${esc(state.label)}">${contents ? contents.innerHTML : ''}</div></div>`;
      });
    return out;
  };

  const cartJSON = () => {
    const state = cartState();
    return {
      item_count: state.count,
      total_price: state.subtotal,
      items: state.items.map((item) => ({
        id: item.v.id,
        key: item.key,
        quantity: item.quantity,
        title: item.p.title,
        price: item.p.price,
        line_price: item.total,
        url: item.p.url,
      })),
    };
  };

  const readBody = async (body) => {
    if (!body) return {};
    if (body instanceof FormData) return Object.fromEntries(body.entries());
    if (typeof body === 'string') {
      try {
        return JSON.parse(body);
      } catch (error) {
        return Object.fromEntries(new URLSearchParams(body));
      }
    }
    return {};
  };

  const cartAdd = async (body) => {
    const data = await readBody(body);
    const found = variants.get(String(data.id));
    if (!found) return json({ status: 404, message: 'Not found', description: 'Please choose a size and colour.' }, 404);
    if (!found.variant.available) {
      return json({ status: 422, message: 'Sold out', description: `${found.product.title} is sold out right now.` }, 422);
    }
    const quantity = Math.max(1, parseInt(data.quantity, 10) || 1);
    const cart = readCart();
    const line = cart.find((l) => String(l.id) === String(found.variant.id));
    if (line) line.quantity += quantity;
    else cart.push({ id: found.variant.id, quantity });
    writeCart();
    return json({ ...cartJSON(), sections: sectionsFor(data.sections) });
  };

  const cartChange = async (body) => {
    const data = await readBody(body);
    const cart = readCart();
    const index = (parseInt(data.line, 10) || 0) - 1;
    if (index < 0 || index >= cart.length) return json({ status: 422, message: 'Error', description: 'That item is no longer in your cart.' }, 422);
    const quantity = Math.max(0, parseInt(data.quantity, 10) || 0);
    if (quantity === 0) cart.splice(index, 1);
    else cart[index].quantity = quantity;
    writeCart();
    return json({ ...cartJSON(), sections: sectionsFor(Array.isArray(data.sections) ? data.sections.join(',') : data.sections) });
  };

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    let path = '';
    try {
      path = new URL(typeof input === 'string' ? input : input.url, window.location.href).pathname;
    } catch (error) {
      return nativeFetch(input, init);
    }
    if (/\/cart\/add(\.js)?$/.test(path)) return cartAdd(init.body);
    if (/\/cart\/change(\.js)?$/.test(path)) return cartChange(init.body);
    if (/\/cart\/update(\.js)?$/.test(path)) return Promise.resolve(json(cartJSON()));
    if (/\/cart\.js$/.test(path)) return Promise.resolve(json(cartJSON()));
    return nativeFetch(input, init);
  };

  document.addEventListener('click', (event) => {
    const checkout = event.target.closest('[data-cc-checkout]');
    if (!checkout) return;
    const note = checkout.parentElement.querySelector('[data-cc-checkout-note]');
    if (note) note.hidden = false;
  });

  /* ---------- Collections: filters, sort, load more ---------- */
  const initCollection = () => {
    const handle = (fileOf(window.location.pathname).match(/^collections-(.+)\.html$/) || [])[1];
    const collection = handle && CAT.collections[handle];
    const facets = document.querySelector('facet-filters');
    const form = facets?.querySelector('form');
    const grid = document.querySelector('[data-product-grid]');
    if (!collection || !form || !grid) return;

    const items = collection.products.map((h) => products.find((p) => p.handle === h)).filter(Boolean);
    const pageSize = CAT.pageSize || 8;
    const dialog = form.querySelector('dialog');
    const body = dialog?.querySelector('.drawer__body');
    const viewButton = dialog?.querySelector('.facets-drawer__footer [type="submit"]');
    const count = form.querySelector('.facets__count');
    const sortSelect = form.querySelector('[data-sort-select]');
    const sid = facets.dataset.sectionId || 'facets';
    const maxPrice = Math.ceil(Math.max(...items.map((p) => p.price), 0) / 100);
    let shown = pageSize;

    const allColors = [];
    items.forEach((p) => p.colors.forEach((c) => !allColors.some((x) => x.name === c.name) && allColors.push(c)));
    const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
    const allSizes = [...new Set(items.flatMap((p) => p.sizes))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const allTypes = [...new Set(items.map((p) => p.type))].sort();

    const GROUPS = {
      availability: { label: 'Availability', name: 'filter.v.availability', test: (p, v) => (v === '1' ? !p.soldOut : p.soldOut) },
      color: { label: 'Color', name: 'filter.v.option.color', test: (p, v) => p.colors.some((c) => c.name === v) },
      size: { label: 'Size', name: 'filter.v.option.size', test: (p, v) => p.variants.some((x) => x.size === v && x.available) },
      type: { label: 'Product type', name: 'filter.p.product_type', test: (p, v) => p.type === v },
    };

    const readState = (source) => {
      const get = (name) => (source instanceof FormData ? source.getAll(name) : source.getAll(name));
      const st = {};
      Object.entries(GROUPS).forEach(([key, g]) => (st[key] = get(g.name).filter(Boolean)));
      const num = (v) => (v === null || v === '' ? null : Math.max(0, parseFloat(v)));
      st.gte = num(source.get('filter.v.price.gte'));
      st.lte = num(source.get('filter.v.price.lte'));
      st.sort = source.get('sort_by') || 'manual';
      return st;
    };

    const matches = (p, st, skip) =>
      Object.entries(GROUPS).every(([key, g]) => key === skip || !st[key].length || st[key].some((v) => g.test(p, v))) &&
      (skip === 'price' || st.gte === null || p.price >= st.gte * 100) &&
      (skip === 'price' || st.lte === null || p.price <= st.lte * 100);

    const sorters = {
      manual: () => 0,
      'best-selling': (a, b) => a.rank - b.rank,
      'title-ascending': (a, b) => a.title.localeCompare(b.title),
      'title-descending': (a, b) => b.title.localeCompare(a.title),
      'price-ascending': (a, b) => a.price - b.price,
      'price-descending': (a, b) => b.price - a.price,
      'created-descending': (a, b) => b.created - a.created,
      'created-ascending': (a, b) => a.created - b.created,
    };

    const results = (st) => {
      const list = items.filter((p) => matches(p, st));
      return st.sort === 'manual' ? list : [...list].sort(sorters[st.sort] || sorters.manual);
    };

    /* Filter drawer, rebuilt from the catalog with live counts. */
    const optionHTML = (key, value, label, n, checked, swatch) => {
      const id = `cc-${sid}-${key}-${value}`.replace(/[^a-zA-Z0-9_-]/g, '-');
      const disabled = n === 0 && !checked;
      return `<li><input type="checkbox" class="facet-option__input visually-hidden" id="${id}" name="${GROUPS[key].name}" value="${esc(value)}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>
<label class="facet-option" for="${id}">${swatch ? `<span class="swatch" style="--swatch: ${swatch};"></span>` : '<span class="facet-option__box" aria-hidden="true"></span>'}<span class="facet-option__label">${esc(label)}</span><span class="facet-option__count" aria-hidden="true">${n}</span></label></li>`;
    };

    const groupHTML = (key, values, st, listClass = '') => {
      const g = GROUPS[key];
      const lis = values
        .map(({ value, label, swatch }) => {
          const n = items.filter((p) => matches(p, st, key) && g.test(p, value)).length;
          return optionHTML(key, value, label, n, st[key].includes(value), swatch);
        })
        .join('');
      const open = key !== 'type' || st[key].length ? ' open' : '';
      return `<details class="accordion facets__group"${open}><summary class="accordion__summary"><span>${g.label}</span>${icon('plus', 16)}</summary><div class="accordion__content"><ul class="facets__values${listClass}" role="list">${lis}</ul></div></details>`;
    };

    const priceHTML = (st) => `<details class="accordion facets__group" open><summary class="accordion__summary"><span>Price</span>${icon('plus', 16)}</summary><div class="accordion__content">
<p class="facets__hint">The highest price is ${money(maxPrice * 100)}</p><div class="facets__price">
<div class="field"><label class="field__label" for="cc-${sid}-gte">From ($)</label><input class="field__input" type="number" inputmode="decimal" id="cc-${sid}-gte" name="filter.v.price.gte" min="0" max="${maxPrice}" placeholder="0" value="${st.gte ?? ''}"></div>
<div class="field"><label class="field__label" for="cc-${sid}-lte">To ($)</label><input class="field__input" type="number" inputmode="decimal" id="cc-${sid}-lte" name="filter.v.price.lte" min="0" max="${maxPrice}" placeholder="${maxPrice}" value="${st.lte ?? ''}"></div>
</div></div></details>`;

    const drawFacets = (st) => {
      if (!body) return;
      const open = new Set([...body.querySelectorAll('details')].filter((d) => d.open).map((d) => d.querySelector('summary')?.textContent.trim()));
      const groups = [
        groupHTML('availability', [{ value: '1', label: 'In stock' }, { value: '0', label: 'Out of stock' }], st),
        priceHTML(st),
        groupHTML('color', allColors.map((c) => ({ value: c.name, label: c.name, swatch: c.hex })), st, ' facets__values--swatches'),
        allSizes.length ? groupHTML('size', allSizes.map((s) => ({ value: s, label: s })), st, ' facets__values--buttons') : '',
        allTypes.length > 1 ? groupHTML('type', allTypes.map((t) => ({ value: t, label: t })), st) : '',
      ];
      body.innerHTML = groups.join('');
      // Keep whichever groups the shopper had open.
      if (open.size) body.querySelectorAll('details').forEach((d) => (d.open = open.has(d.querySelector('summary')?.textContent.trim()) || d.open));
    };

    const chipsHTML = (st) => {
      const chips = [];
      Object.entries(GROUPS).forEach(([key, g]) =>
        st[key].forEach((v) => {
          const label = key === 'availability' ? (v === '1' ? 'In stock' : 'Out of stock') : v;
          chips.push(`<button type="button" class="chip" data-cc-remove="${esc(g.name)}" data-cc-value="${esc(v)}">${esc(label)} ${icon('close', 12)}<span class="visually-hidden">Remove filter</span></button>`);
        })
      );
      if (st.gte !== null || st.lte !== null) {
        chips.push(`<button type="button" class="chip" data-cc-remove="price">${money((st.gte || 0) * 100)} – ${money((st.lte ?? maxPrice) * 100)} ${icon('close', 12)}<span class="visually-hidden">Remove filter</span></button>`);
      }
      if (!chips.length) return '';
      return chips.join('') + '<button type="button" class="link-button" data-cc-clear>Clear all</button>';
    };

    let active = form.querySelector('.facets__active');
    if (!active) {
      active = document.createElement('div');
      active.className = 'facets__active';
      form.querySelector('.facets__toolbar')?.after(active);
    }

    let loadMore = document.querySelector('[data-cc-load-more-wrap]');
    if (!loadMore) {
      loadMore = document.createElement('div');
      loadMore.className = 'load-more';
      loadMore.setAttribute('data-cc-load-more-wrap', '');
      grid.after(loadMore);
    }

    const draw = (st, { append = false } = {}) => {
      const list = results(st);
      const visible = list.slice(0, shown);
      if (append) {
        const before = grid.children.length;
        const add = visible.slice(before);
        grid.insertAdjacentHTML('beforeend', add.map((p) => `<li class="product-grid__item">${cardHTML(p)}</li>`).join(''));
        grid.children[before]?.querySelector('a')?.focus({ preventScroll: true });
      } else {
        grid.innerHTML = visible.length
          ? visible.map((p, i) => `<li class="product-grid__item">${cardHTML(p, { eager: i < 4 })}</li>`).join('')
          : '';
      }
      const total = list.length;
      if (count) count.textContent = plural(total, 'product');
      if (viewButton) viewButton.textContent = `View ${plural(total, 'product')}`;
      active.innerHTML = chipsHTML(st);
      active.hidden = !active.innerHTML;
      loadMore.innerHTML = total
        ? `<p class="load-more__status">Showing ${visible.length} of ${total}</p>${
            visible.length < total ? '<button type="button" class="button button--outline" data-cc-load-more>Load more</button>' : ''
          }`
        : '<p class="load-more__status">No products match these filters.</p><button type="button" class="button button--outline" data-cc-clear>Clear filters</button>';
      if (sortSelect) sortSelect.value = st.sort;
      return total;
    };

    const syncUrl = (st) => {
      const params = new URLSearchParams();
      Object.values(GROUPS).forEach((g) => st[Object.keys(GROUPS).find((k) => GROUPS[k] === g)].forEach((v) => params.append(g.name, v)));
      if (st.gte !== null) params.set('filter.v.price.gte', st.gte);
      if (st.lte !== null) params.set('filter.v.price.lte', st.lte);
      if (st.sort !== 'manual') params.set('sort_by', st.sort);
      const query = params.toString();
      try {
        window.history.replaceState({}, '', query ? `?${query}` : window.location.pathname);
      } catch (error) {
        /* sandboxed history: ignore */
      }
    };

    let state = readState(new URLSearchParams(window.location.search));

    const apply = (next, { closeDrawer = false } = {}) => {
      state = next;
      shown = pageSize;
      drawFacets(state);
      const total = draw(state);
      syncUrl(state);
      window.theme?.announce?.(plural(total, 'product'));
      if (closeDrawer && dialog?.open) window.theme?.dialogs?.close(dialog);
    };

    const fromForm = () => {
      const data = new FormData(form);
      if (sortSelect) data.set('sort_by', sortSelect.value);
      return readState(data);
    };

    // These run before the theme's own handlers, which would ask the missing server.
    document.addEventListener(
      'submit',
      (event) => {
        if (event.target !== form) return;
        event.preventDefault();
        event.stopPropagation();
        apply(fromForm(), { closeDrawer: true });
      },
      true
    );

    document.addEventListener(
      'change',
      (event) => {
        if (!form.contains(event.target)) return;
        event.stopPropagation();
        if (event.target === sortSelect) return apply({ ...state, sort: sortSelect.value });
        // Inside the drawer: preview the count live; apply on "View N products".
        const preview = fromForm();
        const total = results(preview).length;
        if (viewButton) viewButton.textContent = `View ${plural(total, 'product')}`;
        drawFacets(preview);
      },
      true
    );

    document.addEventListener(
      'click',
      (event) => {
        const clear = event.target.closest('[data-cc-clear], .facets-drawer__footer [data-facet-link]');
        const remove = event.target.closest('[data-cc-remove]');
        const more = event.target.closest('[data-cc-load-more], [data-load-more]');
        if (!clear && !remove && !more) return;
        event.preventDefault();
        event.stopPropagation();
        if (more) {
          shown += pageSize;
          draw(state, { append: true });
          window.theme?.announce?.(loadMore.querySelector('.load-more__status')?.textContent || '');
          return;
        }
        if (clear) {
          apply({ availability: [], color: [], size: [], type: [], gte: null, lte: null, sort: state.sort }, { closeDrawer: true });
          return;
        }
        const name = remove.dataset.ccRemove;
        const value = remove.dataset.ccValue;
        const next = { ...state };
        if (name === 'price') {
          next.gte = null;
          next.lte = null;
        } else {
          const key = Object.keys(GROUPS).find((k) => GROUPS[k].name === name);
          next[key] = state[key].filter((v) => v !== value);
        }
        apply(next);
      },
      true
    );

    // Stale pagination link from the static page.
    document.querySelectorAll('[data-load-more-wrap]').forEach((el) => el.remove());
    apply(state);
  };

  /* ---------- Start ---------- */
  const start = () => {
    refreshCards();
    document.querySelectorAll('product-info').forEach((info) => applyVariant(info));
    document.querySelectorAll('cart-root').forEach(remember);
    renderCart();
    initCollection();
    // Quick add loads a product into a dialog: bring it up to date when it opens.
    document.addEventListener('dialog:open', (event) => {
      event.target.querySelectorAll?.('product-info').forEach((info) => applyVariant(info));
    });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
