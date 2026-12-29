/* Lookbook: full-screen image viewer in a native <dialog>. */
(() => {
  'use strict';

  class LookbookGallery extends HTMLElement {
    connectedCallback() {
      this.dialog = this.querySelector('[data-lightbox]');
      this.triggers = Array.from(this.querySelectorAll('[data-lightbox-open]'));
      if (!this.dialog || !this.triggers.length) return;
      this.stage = this.dialog.querySelector('[data-lightbox-stage]');
      this.caption = this.dialog.querySelector('[data-lightbox-caption]');
      this.count = this.dialog.querySelector('[data-lightbox-count]');

      this.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-lightbox-open]');
        if (trigger) {
          this.show(this.triggers.indexOf(trigger));
          window.theme.dialogs.open(this.dialog, trigger);
        } else if (event.target.closest('[data-lightbox-prev]')) this.show(this.index - 1);
        else if (event.target.closest('[data-lightbox-next]')) this.show(this.index + 1);
      });

      this.dialog.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') this.show(this.index - 1);
        if (event.key === 'ArrowRight') this.show(this.index + 1);
      });
    }

    show(index) {
      const total = this.triggers.length;
      this.index = (index + total) % total;
      const data = this.triggers[this.index].dataset;
      const image = new Image();
      image.src = data.src;
      image.width = Number(data.width);
      image.height = Number(data.height);
      image.alt = data.alt || '';
      this.stage.replaceChildren(image);
      this.caption.textContent = data.caption || '';
      this.count.textContent = `${this.index + 1} / ${total}`;
    }
  }

  if (!customElements.get('lookbook-gallery')) customElements.define('lookbook-gallery', LookbookGallery);
})();
