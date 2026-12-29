/* Cinder County fit finder ("Find my size").

   Four ways in, so nobody gets stuck:
     1. Height + weight            (fastest, ~±1 size before shape questions)
     2. Height + build silhouette  (for people who don't know their weight)
     3. Chest measurement          (most precise)
     4. A size they already wear   (with how it usually fits)
   Routes 1 and 2 then ask chest/shoulder shape and stomach shape, like the
   big-brand size advisors, and every route asks how they like the piece to fit.

   How the estimate works
   - Chest circumference is estimated from height and weight with linear
     regressions built from the published summary statistics of the ANSUR II
     anthropometric survey (US Army, 2012; ~4,000 men, ~2,000 women): chest
     tracks weight strongly (r ≈ 0.9) and height weakly. For the same weight a
     taller person has a slightly smaller chest, which the formula reflects.
       men:   chest_cm ≈ 86.7 + 0.553·kg − 0.154·cm
       women: bust_cm  ≈ 77.6 + 0.642·kg − 0.160·cm
   - Shape answers shift that estimate (narrow −3 cm, broad +4 cm; flat
     stomach −1 cm, rounder +3 cm of room needed at the hem).
   - The fit preference moves the target relative to how the piece is cut
     (oversized pieces already have extra room built in).
   - The result is placed on standard unisex body-chest bands (below).
   Everything stays in this browser; the profile is remembered so other
   product pages can show "Your size" straight away. */
(() => {
  'use strict';

  const CAT = window.CC_CATALOG;
  if (!CAT) return;

  /* ---------- Size system ---------- */
  // Standard unisex body chest bands, cm (in: 35–37, 37–40, 40–42.5, 42.5–45.5, 45.5–49).
  const BANDS = [
    { size: 'S', min: 88, max: 94 },
    { size: 'M', min: 94, max: 101 },
    { size: 'L', min: 101, max: 108 },
    { size: 'XL', min: 108, max: 116 },
    { size: 'XXL', min: 116, max: 124 },
  ];
  // Finished garment chest, measured flat across (cm), by cut.
  const GARMENT = {
    'T-Shirt': { chest: [56, 58.5, 61, 63.5, 66], length: [71, 73, 75, 77, 79] },
    'Long Sleeve': { chest: [55, 57.5, 60, 62.5, 65], length: [70, 72, 74, 76, 78] },
    Hoodie: { chest: [60, 62.5, 65, 67.5, 70], length: [69, 71, 73, 75, 77] },
    Crewneck: { chest: [57, 59.5, 62, 64.5, 67], length: [67, 69, 71, 73, 75] },
    Outerwear: { chest: [57, 59.5, 62, 64.5, 67], length: [70, 72, 74, 76, 78] },
  };
  // Fit preference shifts (cm of body chest) by how the piece is cut.
  const PREFS = {
    Oversized: [
      { id: 'closer', label: 'Closer, more regular', note: 'Less drop at the shoulder, cleaner through the body.', shift: -7 },
      { id: 'design', label: 'Oversized, as designed', note: 'The intended look: dropped shoulder, boxy and roomy.', shift: 0, def: true },
      { id: 'roomy', label: 'Extra roomy', note: 'Bigger and longer than intended. Good for layering.', shift: 7 },
    ],
    Relaxed: [
      { id: 'closer', label: 'Closer', note: 'Neater through the chest and waist.', shift: -5 },
      { id: 'design', label: 'Relaxed, as designed', note: 'Easy through the body without a big drop.', shift: 0, def: true },
      { id: 'roomy', label: 'Roomy', note: 'Extra room to layer underneath.', shift: 6 },
    ],
    Regular: [
      { id: 'closer', label: 'Slim', note: 'Close to the body.', shift: -4 },
      { id: 'design', label: 'Regular', note: 'Standard room through the body.', shift: 0, def: true },
      { id: 'roomy', label: 'Room to layer', note: 'Fits over a hoodie or heavy knit.', shift: 5 },
    ],
  };
  const CHEST_SHAPE = { narrow: -3, average: 0, broad: 4 };
  const STOMACH = { flat: -1, average: 0, round: 3 };
  // Build silhouettes for people who don't know their weight: typical BMI for each.
  const BUILDS = [
    { id: 'slim', label: 'Slim', bmi: 20 },
    { id: 'average', label: 'Average', bmi: 23.5 },
    { id: 'solid', label: 'Solid', bmi: 26.5 },
    { id: 'heavier', label: 'Heavier', bmi: 30.5 },
  ];
  const USUAL_FEEL = { tight: 4, right: 0, loose: -4 };

  const STORE = 'cc-fit-profile';
  const load = () => {
    try {
      return JSON.parse(window.localStorage.getItem(STORE) || 'null');
    } catch (error) {
      return null;
    }
  };
  const save = (profile) => {
    try {
      window.localStorage.setItem(STORE, JSON.stringify(profile));
    } catch (error) {
      /* not remembered: fine */
    }
  };
  const forget = () => {
    try {
      window.localStorage.removeItem(STORE);
    } catch (error) {
      /* nothing stored */
    }
  };

  const cmToIn = (cm) => cm / 2.54;
  const fmtLen = (cm, units) => (units === 'imperial' ? `${cmToIn(cm).toFixed(1)}"` : `${Math.round(cm)} cm`);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const fitOf = (p) => {
    const named = p.fit && p.fit[0];
    if (named === 'Oversized' || named === 'Relaxed') return named;
    if (p.type === 'Outerwear') return 'Regular';
    if (p.type === 'Hoodie' || p.type === 'T-Shirt') return 'Oversized';
    return 'Relaxed';
  };

  /* ---------- The estimate ---------- */
  const estimateChest = (profile) => {
    if (profile.method === 'measure') return profile.chestCm;
    if (profile.method === 'usual') {
      const band = BANDS.find((b) => b.size === profile.usualSize) || BANDS[1];
      return (band.min + band.max) / 2 + USUAL_FEEL[profile.usualFeel || 'right'];
    }
    const h = profile.heightCm;
    const w = profile.method === 'build' ? (BUILDS.find((b) => b.id === profile.build)?.bmi || 23.5) * (h / 100) ** 2 : profile.weightKg;
    const base = profile.body === 'women' ? 77.6 + 0.642 * w - 0.16 * h : 86.7 + 0.553 * w - 0.154 * h;
    return base + (CHEST_SHAPE[profile.chestShape] || 0);
  };

  const recommend = (profile, product) => {
    const fit = fitOf(product);
    const prefs = PREFS[fit];
    const pref = prefs.find((x) => x.id === profile.pref) || prefs.find((x) => x.def);
    const chest = estimateChest(profile);
    const room = profile.method === 'measure' || profile.method === 'usual' ? 0 : STOMACH[profile.stomach] || 0;
    const shoulders = profile.method === 'measure' && profile.chestShape === 'broad' ? 1.5 : 0;
    const target = chest + room + shoulders + pref.shift;
    const sizes = product.sizes.length ? product.sizes : BANDS.map((b) => b.size);
    const bands = BANDS.filter((b) => sizes.includes(b.size));
    let i = bands.findIndex((b) => target < b.max);
    if (i === -1) i = bands.length - 1;
    const band = bands[i];
    const span = band.max - band.min;
    const pos = Math.min(1, Math.max(0, (target - band.min) / span)); // where in the size you sit
    let alt = null;
    let between = false;
    if (pos > 0.78 && bands[i + 1]) {
      alt = bands[i + 1].size;
      between = true;
    } else if (pos < 0.22 && bands[i - 1]) {
      alt = bands[i - 1].size;
      between = true;
    }
    const edge = target > BANDS[BANDS.length - 1].max ? 'above' : target < BANDS[0].min ? 'below' : null;
    return { size: band.size, alt, between, pos, index: i, bands, chest, target, fit, pref, edge };
  };

  /* ---------- UI ---------- */
  const shapeIcon = (kind, variant) => {
    // Simple front-view torsos; only the outline changes.
    const torso = {
      narrow: 'M20 14 Q32 10 44 14 L42 52 Q32 55 22 52 Z',
      average: 'M15 14 Q32 9 49 14 L44 52 Q32 55 20 52 Z',
      broad: 'M9 14 Q32 7 55 14 L45 52 Q32 55 19 52 Z',
      flat: 'M17 12 Q32 8 47 12 L44 32 Q43 44 44 54 L20 54 Q21 44 20 32 Z',
      round: 'M17 12 Q32 8 47 12 L46 28 Q54 40 46 54 L18 54 Q10 40 18 28 Z',
      avgStomach: 'M17 12 Q32 8 47 12 L45 30 Q48 42 45 54 L19 54 Q16 42 19 30 Z',
    };
    const builds = {
      slim: 'M24 12 Q32 9 40 12 L39 54 L25 54 Z',
      average: 'M19 12 Q32 8 45 12 L43 54 L21 54 Z',
      solid: 'M13 12 Q32 6 51 12 L46 54 L18 54 Z',
      heavier: 'M15 12 Q32 7 49 12 L50 30 Q56 42 48 54 L16 54 Q8 42 14 30 Z',
    };
    const d = kind === 'build' ? builds[variant] : torso[variant === 'average' && kind === 'stomach' ? 'avgStomach' : variant];
    return `<svg class="ff-shape" viewBox="0 0 64 60" aria-hidden="true"><circle cx="32" cy="5" r="4.2" fill="currentColor" opacity=".55"/><path d="${d}" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  };

  const choice = (name, value, label, sub, checked, art = '') =>
    `<label class="ff-choice"><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}><span class="ff-choice__card">${art}<span class="ff-choice__label">${esc(label)}</span>${sub ? `<span class="ff-choice__sub">${esc(sub)}</span>` : ''}</span></label>`;

  const closeIcon =
    '<svg class="icon icon--close" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false"><path d="M5 5l14 14M19 5L5 19"/></svg>';

  const setup = (info) => {
    const p = CAT.products.find((x) => x.url === String(info.dataset.url || '').split('/').pop());
    if (!p || !p.sizes.length || info.dataset.fitFinder) return;
    info.dataset.fitFinder = 'on';
    const sizeGroup = [...info.querySelectorAll('variant-picker fieldset')].find(
      (g) => g.querySelector('.variant-picker__name')?.textContent.trim().toLowerCase() === 'size'
    );
    if (!sizeGroup) return;
    const fit = fitOf(p);
    const id = `fit-finder-${p.handle}-${Math.random().toString(36).slice(2, 7)}`;

    // Entry point: a clear call to action above the size buttons, plus "Your size" once known.
    const entry = document.createElement('div');
    entry.className = 'ff-entry';
    entry.innerHTML = `<button type="button" class="ff-entry__button" data-open-dialog="${id}" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 8h18v8H3z"/><path d="M7 8v3M11 8v4M15 8v3M19 8v4"/></svg>
      <span class="ff-entry__text"><strong>Find my size</strong><span data-ff-entry-sub>Answer a few quick questions, takes 30 seconds</span></span>
      <span class="ff-entry__size" data-ff-entry-size hidden></span></button>`;
    sizeGroup.querySelector('.variant-picker__options')?.before(entry);

    const dialog = document.createElement('dialog');
    dialog.id = id;
    dialog.className = 'drawer drawer--right fit-finder color-scheme-1';
    dialog.setAttribute('aria-labelledby', `${id}-title`);
    dialog.innerHTML = `<div class="drawer__inner">
      <header class="drawer__header"><h2 id="${id}-title" class="drawer__title h4">Find my size</h2><button type="button" class="icon-button" data-close-dialog aria-label="Close">${closeIcon}</button></header>
      <div class="ff-progress" aria-hidden="true"><span data-ff-bar></span></div>
      <form class="drawer__body ff-body" novalidate data-ff-form></form>
      <footer class="drawer__footer ff-footer" data-ff-footer></footer>
    </div>`;
    document.body.appendChild(dialog);
    const form = dialog.querySelector('[data-ff-form]');
    const footer = dialog.querySelector('[data-ff-footer]');
    const bar = dialog.querySelector('[data-ff-bar]');

    let profile = Object.assign(
      { units: 'imperial', body: 'men', method: null, chestShape: 'average', stomach: 'average', pref: null },
      load() || {}
    );
    let step = profile.method && load() ? 'result' : 'start';

    const flows = {
      quick: ['start', 'hw', 'shape', 'pref', 'result'],
      build: ['start', 'build', 'shape', 'pref', 'result'],
      measure: ['start', 'measure', 'pref', 'result'],
      usual: ['start', 'usual', 'pref', 'result'],
    };
    const flow = () => flows[profile.method] || ['start'];

    const unitsToggle = () => `<div class="ff-units" role="group" aria-label="Units">
      <button type="button" data-ff-units="imperial" aria-pressed="${profile.units === 'imperial'}">ft / in · lb</button>
      <button type="button" data-ff-units="metric" aria-pressed="${profile.units === 'metric'}">cm · kg</button></div>`;

    const bodyToggle = () => `<div class="ff-field"><span class="ff-label">Size me from</span><div class="ff-units" role="group" aria-label="Body measurements">
      <button type="button" data-ff-body="men" aria-pressed="${profile.body !== 'women'}">Men's proportions</button>
      <button type="button" data-ff-body="women" aria-pressed="${profile.body === 'women'}">Women's proportions</button></div>
      <p class="ff-hint">Our sizes are unisex. This just tunes the estimate to your build.</p></div>`;

    const heightInputs = () => {
      if (profile.units === 'metric') {
        return `<div class="ff-field"><label class="ff-label" for="${id}-cm">Height</label><div class="ff-input"><input class="field__input" id="${id}-cm" name="heightCm" type="number" inputmode="numeric" min="140" max="215" placeholder="178" value="${profile.heightCm ? Math.round(profile.heightCm) : ''}"><span>cm</span></div></div>`;
      }
      const total = profile.heightCm ? Math.round(cmToIn(profile.heightCm)) : null;
      return `<div class="ff-field"><span class="ff-label">Height</span><div class="ff-row">
        <div class="ff-input"><input class="field__input" aria-label="Feet" name="ft" type="number" inputmode="numeric" min="4" max="7" placeholder="5" value="${total ? Math.floor(total / 12) : ''}"><span>ft</span></div>
        <div class="ff-input"><input class="field__input" aria-label="Inches" name="in" type="number" inputmode="numeric" min="0" max="11" placeholder="10" value="${total ? total % 12 : ''}"><span>in</span></div></div></div>`;
    };

    const views = {
      start: () => `<p class="ff-lede">We'll match you to a size for the <strong>${esc(p.title)}</strong>, cut <strong>${fit.toLowerCase()}</strong>. Pick whatever you know:</p>
        <div class="ff-methods">
          ${choice('method', 'quick', 'My height and weight', 'Fastest. About 30 seconds.', profile.method === 'quick' || !profile.method)}
          ${choice('method', 'build', "I don't know my weight", 'Use your height and pick a body type.', profile.method === 'build')}
          ${choice('method', 'measure', 'My chest measurement', 'The most precise. Grab a tape measure.', profile.method === 'measure')}
          ${choice('method', 'usual', 'A size I already wear', 'Tell us your usual size in other brands.', profile.method === 'usual')}
        </div>`,
      hw: () => `${unitsToggle()}${heightInputs()}
        <div class="ff-field"><label class="ff-label" for="${id}-w">Weight</label><div class="ff-input"><input class="field__input" id="${id}-w" name="weight" type="number" inputmode="numeric" min="${profile.units === 'metric' ? 40 : 90}" max="${profile.units === 'metric' ? 180 : 400}" placeholder="${profile.units === 'metric' ? 75 : 165}" value="${profile.weightKg ? Math.round(profile.units === 'metric' ? profile.weightKg : profile.weightKg * 2.20462) : ''}"><span>${profile.units === 'metric' ? 'kg' : 'lb'}</span></div></div>
        ${bodyToggle()}`,
      build: () => `${unitsToggle()}${heightInputs()}
        <fieldset class="ff-field"><legend class="ff-label">Which is closest to your build?</legend><div class="ff-grid ff-grid--4">
        ${BUILDS.map((b) => choice('build', b.id, b.label, '', (profile.build || 'average') === b.id, shapeIcon('build', b.id))).join('')}</div></fieldset>
        ${bodyToggle()}`,
      shape: () => `<fieldset class="ff-field"><legend class="ff-label">Your chest and shoulders</legend><div class="ff-grid">
        ${choice('chestShape', 'narrow', 'Narrower', 'Slim frame', profile.chestShape === 'narrow', shapeIcon('chest', 'narrow'))}
        ${choice('chestShape', 'average', 'Average', 'Most people', profile.chestShape === 'average', shapeIcon('chest', 'average'))}
        ${choice('chestShape', 'broad', 'Broader', 'Athletic or wide', profile.chestShape === 'broad', shapeIcon('chest', 'broad'))}</div></fieldset>
        <fieldset class="ff-field"><legend class="ff-label">Your stomach</legend><div class="ff-grid">
        ${choice('stomach', 'flat', 'Flatter', '', profile.stomach === 'flat', shapeIcon('stomach', 'flat'))}
        ${choice('stomach', 'average', 'Average', '', profile.stomach === 'average', shapeIcon('stomach', 'average'))}
        ${choice('stomach', 'round', 'Rounder', '', profile.stomach === 'round', shapeIcon('stomach', 'round'))}</div></fieldset>
        <p class="ff-hint">Not sure? Leave it on Average. It only nudges the result.</p>`,
      measure: () => `${unitsToggle()}
        <div class="ff-how"><svg viewBox="0 0 80 70" aria-hidden="true"><path d="M18 12 Q40 4 62 12 L56 64 L24 64 Z" fill="currentColor" opacity=".12" stroke="currentColor" stroke-width="1.2"/><ellipse cx="40" cy="26" rx="25" ry="5" fill="none" stroke="#994A35" stroke-width="2" stroke-dasharray="3 2"/></svg>
        <p><strong>How to measure:</strong> wear a T-shirt, stand relaxed and breathe out normally. Wrap the tape around the fullest part of your chest, under the armpits and across the shoulder blades. Keep it level and snug, not tight.</p></div>
        <div class="ff-field"><label class="ff-label" for="${id}-chest">Chest</label><div class="ff-input"><input class="field__input" id="${id}-chest" name="chest" type="number" inputmode="decimal" step="0.5" min="${profile.units === 'metric' ? 70 : 28}" max="${profile.units === 'metric' ? 150 : 60}" placeholder="${profile.units === 'metric' ? 100 : 39}" value="${profile.chestCm ? (profile.units === 'metric' ? Math.round(profile.chestCm) : cmToIn(profile.chestCm).toFixed(1).replace('.0', '')) : ''}"><span>${profile.units === 'metric' ? 'cm' : 'in'}</span></div></div>
        <fieldset class="ff-field"><legend class="ff-label">Shoulders</legend><div class="ff-grid">
        ${choice('chestShape', 'narrow', 'Narrower', '', profile.chestShape === 'narrow', shapeIcon('chest', 'narrow'))}
        ${choice('chestShape', 'average', 'Average', '', profile.chestShape === 'average', shapeIcon('chest', 'average'))}
        ${choice('chestShape', 'broad', 'Broader', '', profile.chestShape === 'broad', shapeIcon('chest', 'broad'))}</div></fieldset>`,
      usual: () => `<fieldset class="ff-field"><legend class="ff-label">Your usual T-shirt or hoodie size in most brands</legend><div class="ff-sizes">
        ${['S', 'M', 'L', 'XL', 'XXL'].map((s) => choice('usualSize', s, s, '', (profile.usualSize || 'M') === s)).join('')}</div></fieldset>
        <fieldset class="ff-field"><legend class="ff-label">In that size, regular-fit tops usually feel…</legend><div class="ff-grid">
        ${choice('usualFeel', 'tight', 'A bit tight', '', profile.usualFeel === 'tight')}
        ${choice('usualFeel', 'right', 'Just right', '', !profile.usualFeel || profile.usualFeel === 'right')}
        ${choice('usualFeel', 'loose', 'A bit loose', '', profile.usualFeel === 'loose')}</div></fieldset>
        ${bodyToggle()}
        <p class="ff-hint">Shop women's sizes? Most people go one size down in our unisex sizing: women's M → S, L → M, XL → L.</p>`,
      pref: () => `<fieldset class="ff-field"><legend class="ff-label">How do you like the ${esc(p.type === 'T-Shirt' ? 'tee' : p.type.toLowerCase())} to fit?</legend>
        <p class="ff-hint">This piece is cut <strong>${fit.toLowerCase()}</strong>. ${esc(p.fit?.[1] || '')}</p><div class="ff-methods">
        ${PREFS[fit].map((x) => choice('pref', x.id, x.label, x.note, (profile.pref || PREFS[fit].find((y) => y.def).id) === x.id)).join('')}</div></fieldset>`,
      result: () => {
        const r = recommend(profile, p);
        const units = profile.units;
        const g = GARMENT[p.type] || GARMENT['T-Shirt'];
        const gi = BANDS.findIndex((b) => b.size === r.size);
        const marker = ((r.index + r.pos) / r.bands.length) * 100;
        const how = {
          quick: 'your height, weight and shape',
          build: 'your height and build',
          measure: 'your chest measurement',
          usual: 'the size you usually wear',
        }[profile.method];
        let verdict;
        if (r.edge === 'above') verdict = `You're at the top of our range. ${r.size} is our biggest size, so it will fit closer than intended.`;
        else if (r.edge === 'below') verdict = `You're below our smallest size. ${r.size} will fit roomier than intended.`;
        else if (r.between) {
          verdict =
            BANDS.findIndex((b) => b.size === r.alt) > gi
              ? `You're at the top of ${r.size}. Take <strong>${r.size}</strong> for the fit you chose, or <strong>${r.alt}</strong> if you like more room.`
              : `You're at the bottom of ${r.size}. Take <strong>${r.size}</strong> for the fit you chose, or <strong>${r.alt}</strong> if you like it closer.`;
        } else verdict = `${r.size} sits right in the middle of your range: the ${r.pref.label.toLowerCase()} fit.`;
        return `<div class="ff-result">
          <p class="eyebrow">Your size for the ${esc(p.title)}</p>
          <p class="ff-result__size">${r.size}</p>
          <p class="ff-result__confidence">${r.between || r.edge ? 'Between sizes' : 'Strong match'}</p>
          <div class="ff-scale" aria-hidden="true">${r.bands.map((b) => `<span class="${b.size === r.size ? 'is-pick' : ''}">${b.size}</span>`).join('')}<i style="left:${marker.toFixed(1)}%"></i></div>
          <p class="ff-result__verdict">${verdict}</p>
          <dl class="ff-facts">
            <div><dt>Based on</dt><dd>${how}</dd></div>
            <div><dt>${profile.method === 'measure' ? 'Your chest' : 'Estimated chest'}</dt><dd>${fmtLen(r.chest, units)}${profile.method === 'measure' ? '' : ' approx.'}</dd></div>
            <div><dt>${r.size}: garment chest</dt><dd>${fmtLen(g.chest[gi] * 2, units)} around (${fmtLen(g.chest[gi], units)} flat)</dd></div>
            <div><dt>${r.size}: body length</dt><dd>${fmtLen(g.length[gi], units)}</dd></div>
            <div><dt>Fit</dt><dd>${esc(r.pref.label)}</dd></div>
          </dl>
          ${profile.method === 'measure' ? '' : `<p class="ff-hint">Want it exact? <button type="button" class="link-button" data-ff-goto="measure">Use a chest measurement</button></p>`}
        </div>`;
      },
    };

    const readStep = () => {
      const data = new FormData(form);
      const num = (k) => {
        const v = parseFloat(data.get(k));
        return Number.isFinite(v) ? v : null;
      };
      ['method', 'build', 'chestShape', 'stomach', 'usualSize', 'usualFeel', 'pref'].forEach((k) => {
        if (data.has(k)) profile[k] = data.get(k);
      });
      if (step === 'hw' || step === 'build') {
        if (profile.units === 'metric') profile.heightCm = num('heightCm');
        else profile.heightCm = num('ft') === null ? null : ((num('ft') || 0) * 12 + (num('in') || 0)) * 2.54;
      }
      if (step === 'hw') {
        const w = num('weight');
        profile.weightKg = w === null ? null : profile.units === 'metric' ? w : w / 2.20462;
      }
      if (step === 'measure') {
        const c = num('chest');
        profile.chestCm = c === null ? null : profile.units === 'metric' ? c : c * 2.54;
      }
    };

    const validate = () => {
      if ((step === 'hw' || step === 'build') && !(profile.heightCm >= 140 && profile.heightCm <= 215)) return 'Enter a height between 4\'7" and 7\'1" (140–215 cm).';
      if (step === 'hw' && !(profile.weightKg >= 40 && profile.weightKg <= 180)) return 'Enter a weight between 90 and 400 lb (40–180 kg).';
      if (step === 'measure' && !(profile.chestCm >= 70 && profile.chestCm <= 150)) return 'Enter a chest measurement between 28" and 59" (70–150 cm).';
      return '';
    };

    const render = () => {
      const steps = flow();
      const at = Math.max(0, steps.indexOf(step));
      bar.style.width = `${step === 'start' ? 8 : ((at + 1) / steps.length) * 100}%`;
      form.innerHTML = views[step]() + '<p class="form-message form-message--error ff-error" role="alert" data-ff-error hidden></p>';
      if (step === 'result') {
        const r = recommend(profile, p);
        footer.innerHTML = `<button type="button" class="button button--primary button--full" data-ff-pick="${r.size}">Select size ${r.size}</button>
          ${r.alt ? `<button type="button" class="button button--outline button--full" data-ff-pick="${r.alt}">Select ${r.alt} instead</button>` : ''}
          <div class="ff-footer__links"><button type="button" class="link-button" data-ff-restart>Start over</button><button type="button" class="link-button" data-open-dialog="size-guide-template--product__main">Size chart</button></div>`;
      } else {
        footer.innerHTML = `<div class="ff-footer__nav">${at > 0 ? '<button type="button" class="button button--outline" data-ff-back>Back</button>' : ''}<button type="button" class="button button--primary" data-ff-next>${steps[at + 1] === 'result' ? 'See my size' : 'Continue'}</button></div>`;
      }
      dialog.querySelector('h2')?.focus?.();
    };

    const go = (next) => {
      step = next;
      render();
      form.scrollTop = 0;
    };

    const showEntry = () => {
      const known = load();
      const out = entry.querySelector('[data-ff-entry-size]');
      const sub = entry.querySelector('[data-ff-entry-sub]');
      if (known && known.method) {
        const r = recommend(Object.assign({}, known), p);
        out.textContent = r.size;
        out.hidden = false;
        sub.textContent = `Your size for this ${fit.toLowerCase()} fit${r.alt ? ` (or ${r.alt})` : ''}. Tap to adjust.`;
      } else {
        out.hidden = true;
        sub.textContent = 'Answer a few quick questions, takes 30 seconds';
      }
    };

    const pick = (size) => {
      const input = [...sizeGroup.querySelectorAll('.variant-picker__input')].find((x) => x.value === size);
      if (input && !input.checked) {
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
      window.theme?.dialogs?.close(dialog);
      window.theme?.announce?.(`Size ${size} selected`);
    };

    dialog.addEventListener('click', (event) => {
      const t = event.target;
      const units = t.closest('[data-ff-units]');
      const body = t.closest('[data-ff-body]');
      if (units || body) {
        readStep();
        if (units) profile.units = units.dataset.ffUnits;
        if (body) profile.body = body.dataset.ffBody;
        return render();
      }
      if (t.closest('[data-ff-next]')) {
        readStep();
        const error = validate();
        if (error) {
          const box = form.querySelector('[data-ff-error]');
          box.textContent = error;
          box.hidden = false;
          return;
        }
        if (step === 'start' && !profile.method) profile.method = 'quick';
        const steps = flow();
        const next = steps[steps.indexOf(step) + 1] || 'result';
        if (next === 'result') {
          save(profile);
          showEntry();
        }
        return go(next);
      }
      if (t.closest('[data-ff-back]')) {
        readStep();
        const steps = flow();
        return go(steps[Math.max(0, steps.indexOf(step) - 1)]);
      }
      if (t.closest('[data-ff-restart]')) {
        forget();
        profile = { units: profile.units, body: profile.body, method: null, chestShape: 'average', stomach: 'average', pref: null };
        showEntry();
        return go('start');
      }
      const gotoBtn = t.closest('[data-ff-goto]');
      if (gotoBtn) {
        profile.method = gotoBtn.dataset.ffGoto;
        return go(gotoBtn.dataset.ffGoto);
      }
      const pickBtn = t.closest('[data-ff-pick]');
      if (pickBtn) pick(pickBtn.dataset.ffPick);
    });

    // Choosing a method card moves straight on: one tap, like the big-brand advisors.
    // A tap (not "change"), so the pre-selected first option works too.
    form.addEventListener('click', (event) => {
      if (step === 'start' && event.target.matches?.('input[name="method"]')) {
        profile.method = event.target.value;
        go(flow()[1]);
      }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      dialog.querySelector('[data-ff-next]')?.click();
    });
    dialog.addEventListener('dialog:open', () => {
      profile = Object.assign(profile, load() || {});
      step = load() ? 'result' : 'start';
      render();
    });

    showEntry();
    render();
  };

  const start = () => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'assets/fit-finder.css';
    document.head.appendChild(css);
    document.querySelectorAll('product-info').forEach(setup);
    // Quick add loads a product into a dialog.
    document.addEventListener('dialog:open', (event) => event.target.querySelectorAll?.('product-info').forEach(setup));
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
