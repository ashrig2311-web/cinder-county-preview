/* Collection and search: filter, sort and "load more" without a full page
   load. Without this file the same form and links work as normal navigation. */
(() => {
  'use strict';

  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  const announce = (message) => window.theme?.announce?.(message);

  class FacetFilters extends HTMLElement {
    connectedCallback() {
      this.sectionId = this.dataset.sectionId;
      this.form = this.querySelector('form');
      if (!this.form) return;

      // Filters apply on "View results" (an explicit action); sorting applies at once.
      this.form.addEventListener('submit', (event) => {
        event.preventDefault();
        this.navigate(this.urlFromForm());
      });
      this.form.addEventListener('change', (event) => {
        if (event.target.matches('[data-sort-select]')) this.navigate(this.urlFromForm());
      });

      if (!FacetFilters.popstateBound) {
        FacetFilters.popstateBound = true;
        window.addEventListener('popstate', () => {
          document.querySelector('facet-filters')?.navigate(window.location.href, false);
        });
      }
    }

    urlFromForm() {
      const params = new URLSearchParams();
      new FormData(this.form).forEach((value, key) => {
        if (value !== '') params.append(key, value);
      });
      const url = new URL(this.form.action, window.location.origin);
      url.search = params.toString();
      return url.toString();
    }

    async navigate(href, push = true) {
      const container = this.closest('[data-results]');
      if (!container) return (window.location.href = href);
      const url = new URL(href, window.location.origin);
      const fetchUrl = new URL(url);
      fetchUrl.searchParams.set('section_id', this.sectionId);

      container.classList.add('is-loading');
      FacetFilters.controller?.abort();
      FacetFilters.controller = new AbortController();

      try {
        const response = await fetch(fetchUrl, { signal: FacetFilters.controller.signal });
        if (!response.ok) throw new Error('filter request failed');
        const fresh = parse(await response.text()).querySelector('[data-results]');
        if (!fresh) throw new Error('missing results');
        container.innerHTML = fresh.innerHTML;
        if (push) window.history.pushState({}, '', url);

        const count = container.querySelector('.facets__count');
        if (count) announce(count.textContent.trim());
        container.querySelector('.facets__open, [data-sort-select]')?.focus({ preventScroll: true });
      } catch (error) {
        if (error.name !== 'AbortError') window.location.href = href;
      } finally {
        container.classList.remove('is-loading');
      }
    }
  }

  // Filter chips, "clear all" and "load more" are delegated so they survive re-renders.
  document.addEventListener('click', async (event) => {
    const facetLink = event.target.closest('[data-facet-link]');
    if (facetLink) {
      const facets = document.querySelector('facet-filters');
      if (!facets) return;
      event.preventDefault();
      facets.navigate(facetLink.href);
      return;
    }

    const more = event.target.closest('[data-load-more]');
    if (!more) return;
    const container = more.closest('[data-results]');
    const grid = container?.querySelector('[data-product-grid]');
    const sectionId = container?.querySelector('facet-filters')?.dataset.sectionId;
    if (!grid || !sectionId) return;
    event.preventDefault();
    if (more.classList.contains('is-loading')) return;
    more.classList.add('is-loading');
    more.setAttribute('aria-busy', 'true');

    try {
      const url = new URL(more.href);
      url.searchParams.set('section_id', sectionId);
      const response = await fetch(url);
      if (!response.ok) throw new Error('load more failed');
      const fresh = parse(await response.text());
      const items = Array.from(fresh.querySelectorAll('[data-product-grid] > *'));
      const firstNew = items[0];
      grid.append(...items);

      const wrap = container.querySelector('[data-load-more-wrap]');
      const freshWrap = fresh.querySelector('[data-load-more-wrap]');
      if (wrap && freshWrap) wrap.replaceWith(freshWrap);
      else wrap?.remove();

      // Move focus to the first new product so keyboard users continue from there.
      firstNew?.querySelector('a')?.focus({ preventScroll: true });
      const status = container.querySelector('.load-more__status');
      if (status) announce(status.textContent.trim());
    } catch (error) {
      window.location.href = more.href;
    }
  });

  if (!customElements.get('facet-filters')) customElements.define('facet-filters', FacetFilters);
})();
