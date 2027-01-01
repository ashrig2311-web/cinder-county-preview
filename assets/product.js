/* Product page and quick add: variant changes, media gallery, sticky bar,
   recently viewed. Loaded on product pages, and on demand for quick add. */
(() => {
  'use strict';

  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');

  /* Variant picker: reports the selected option values to its <product-info>. */
  class VariantPicker extends HTMLElement {
    connectedCallback() {
      this.addEventListener('change', (event) => {
        if (!event.target.matches('.variant-picker__input')) return;
        const ids = Array.from(this.querySelectorAll('.variant-picker__input:checked')).map(
          (input) => input.dataset.optionValueId
        );
        this.closest('product-info')?.update(ids, event.target.id);
      });
    }
  }

  /* Product info: asks Shopify to re-render the section for the chosen option
     values and swaps in the parts that depend on the variant. Price, stock
     and availability therefore always come from the server. */
  class ProductInfo extends HTMLElement {
    connectedCallback() {
      this.sectionId = this.dataset.sectionId;
      this.initStickyBar();
    }

    disconnectedCallback() {
      this.stickyObserver?.disconnect();
      this.controller?.abort();
    }

    async update(optionValueIds, focusId) {
      this.controller?.abort();
      this.controller = new AbortController();

      const url = new URL(this.dataset.url, window.location.origin);
      url.searchParams.set('section_id', this.sectionId);
      url.searchParams.set('option_values', optionValueIds.join(','));
      this.setAttribute('aria-busy', 'true');

      try {
        const response = await fetch(url, { signal: this.controller.signal });
        if (!response.ok) throw new Error('variant update failed');
        const fresh = parse(await response.text()).querySelector('product-info');
        if (!fresh) return;

        this.querySelectorAll('[data-refresh]').forEach((current) => {
          const next = fresh.querySelector(`[data-refresh="${current.dataset.refresh}"]`);
          if (!next) return;
          // The gallery is only replaced when the variant has different media.
          if (current.dataset.refreshKey !== undefined) {
            if (current.dataset.refreshKey === next.dataset.refreshKey) return;
            current.dataset.refreshKey = next.dataset.refreshKey;
          }
          current.innerHTML = next.innerHTML;
        });

        if (focusId) document.getElementById(focusId)?.focus();

        const json = fresh.querySelector('[data-selected-variant]');
        const variant = json ? JSON.parse(json.textContent) : null;
        const own = this.querySelector('[data-selected-variant]');
        if (own && json) own.textContent = json.textContent;

        if (variant && this.dataset.updateUrl !== 'false') {
          const pageUrl = new URL(window.location.href);
          pageUrl.searchParams.set('variant', variant.id);
          window.history.replaceState({}, '', pageUrl);
        }
      } catch (error) {
        if (error.name !== 'AbortError') console.error(error);
      } finally {
        this.removeAttribute('aria-busy');
      }
    }

    /* The bar appears once the main buy button has scrolled out of view. */
    initStickyBar() {
      const bar = this.querySelector('[data-sticky-atc]');
      const anchor = this.querySelector('[data-refresh="buy"]');
      if (!bar || !anchor || !('IntersectionObserver' in window)) return;
      this.stickyObserver = new IntersectionObserver(([entry]) => {
        const passed = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        bar.classList.toggle('is-visible', passed);
        bar.inert = !passed;
      });
      bar.inert = true;
      this.stickyObserver.observe(anchor);
    }
  }

  /* Media gallery: a scroll-snapped track with a counter, arrows and thumbnails. */
  class MediaGallery extends HTMLElement {
    connectedCallback() {
      this.track = this.querySelector('[data-gallery-track]');
      if (!this.track) return;
      this.slides = Array.from(this.querySelectorAll('[data-gallery-slide]'));
      this.thumbs = Array.from(this.querySelectorAll('[data-gallery-thumb]'));
      this.counter = this.querySelector('[data-gallery-current]');
      this.index = 0;

      this.addEventListener('click', (event) => {
        const thumb = event.target.closest('[data-gallery-thumb]');
        if (thumb) return this.goTo(this.thumbs.indexOf(thumb));
        if (event.target.closest('[data-gallery-prev]')) return this.goTo(this.index - 1);
        if (event.target.closest('[data-gallery-next]')) return this.goTo(this.index + 1);
      });

      let frame;
      this.track.addEventListener(
        'scroll',
        () => {
          window.cancelAnimationFrame(frame);
          frame = window.requestAnimationFrame(() => this.sync());
        },
        { passive: true }
      );
    }

    goTo(index) {
      const slide = this.slides[Math.max(0, Math.min(index, this.slides.length - 1))];
      if (!slide) return;
      // Scroll the track only, never the page.
      this.track.scrollTo({ left: slide.offsetLeft - this.track.offsetLeft, behavior: 'smooth' });
      this.setActive(this.slides.indexOf(slide));
    }

    sync() {
      if (this.track.scrollWidth <= this.track.clientWidth) return;
      const origin = this.track.getBoundingClientRect().left;
      let closest = 0;
      let distance = Infinity;
      this.slides.forEach((slide, i) => {
        const offset = Math.abs(slide.getBoundingClientRect().left - origin);
        if (offset < distance) {
          distance = offset;
          closest = i;
        }
      });
      this.setActive(closest);
    }

    setActive(index) {
      if (index === this.index) return;
      this.index = index;
      if (this.counter) this.counter.textContent = index + 1;
      this.thumbs.forEach((thumb, i) => {
        if (i === index) thumb.setAttribute('aria-current', 'true');
        else thumb.removeAttribute('aria-current');
      });
      // Pause any video that is no longer in view.
      this.slides.forEach((slide, i) => i !== index && slide.querySelector('video')?.pause());
    }
  }

  /* Recently viewed: ids live in this browser's localStorage only. */
  class RecentlyViewed extends HTMLElement {
    static KEY = 'recently-viewed-products';

    connectedCallback() {
      const currentId = String(this.dataset.productId);
      const limit = Number(this.dataset.limit) || 4;
      let ids = [];
      try {
        ids = JSON.parse(window.localStorage.getItem(RecentlyViewed.KEY) || '[]').map(String);
        const updated = [currentId, ...ids.filter((id) => id !== currentId)].slice(0, 12);
        window.localStorage.setItem(RecentlyViewed.KEY, JSON.stringify(updated));
      } catch (error) {
        return; // Storage unavailable (private mode): the section stays hidden.
      }

      const others = ids.filter((id) => id !== currentId).slice(0, limit);
      if (others.length) this.load(others);
    }

    async load(ids) {
      if (!this.dataset.url) return; // no product lookup on this site yet: stay hidden
      try {
        const url = new URL(this.dataset.url, window.location.origin);
        url.searchParams.set('q', ids.map((id) => `id:${id}`).join(' OR '));
        url.searchParams.set('type', 'product');
        url.searchParams.set('section_id', 'recently-viewed-products');
        const response = await fetch(url);
        if (!response.ok) return;
        const list = parse(await response.text()).querySelector('[data-recently-viewed-list]');
        if (!list || !list.children.length) return;
        // Keep the order in which the visitor viewed the products.
        const items = Array.from(list.children).sort(
          (a, b) => ids.indexOf(a.dataset.productId) - ids.indexOf(b.dataset.productId)
        );
        list.replaceChildren(...items);
        this.querySelector('[data-recently-viewed-results]').replaceChildren(list);
        this.hidden = false;
      } catch (error) {
        // Optional content: stay hidden on failure.
      }
    }
  }

  const define = (name, constructor) => !customElements.get(name) && customElements.define(name, constructor);
  define('variant-picker', VariantPicker);
  define('product-info', ProductInfo);
  define('media-gallery', MediaGallery);
  define('recently-viewed', RecentlyViewed);
})();
