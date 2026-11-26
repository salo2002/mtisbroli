(() => {
  'use strict';

  // ---- UI text (content itself lives in /content/*.json) ----
  const T = {
    ka: {
      name: 'მთის ბროლი', nav_works: 'ნამუშევრები', nav_about: 'ჩემს შესახებ', nav_contact: 'კონტაქტი',
      cta: 'ნამუშევრების ნახვა →', categories: 'კატეგორიები', all_works: 'ყველა ნამუშევარი →',
      new_works: 'ახალი ნამუშევრები', works_title: 'ნამუშევრები', all: 'ყველა', about_title: 'ჩემს შესახებ',
      address: 'მისამართი', phone: 'ტელეფონი', social: 'სოციალური', empty: 'ამ კატეგორიაში ჯერ ნამუშევრები არ არის.',
      count: n => `${n}`, langBtn: 'EN', title: 'მთის ბროლი — ტიხრული მინანქარი'
    },
    en: {
      name: 'Mtis Broli', nav_works: 'Works', nav_about: 'About me', nav_contact: 'Contact',
      cta: 'See the works →', categories: 'Categories', all_works: 'All works →',
      new_works: 'New works', works_title: 'Works', all: 'All', about_title: 'About me',
      address: 'Address', phone: 'Phone', social: 'Social', empty: 'No works in this category yet.',
      count: n => `${n}`, langBtn: 'ქარ', title: 'Mtis Broli — Cloisonné enamel'
    }
  };

  let lang = 'ka';
  try { lang = localStorage.getItem('lang') === 'en' ? 'en' : 'ka'; } catch (e) { /* storage blocked */ }

  const state = { site: {}, cats: [], works: [], view: null, list: [], lbIndex: -1 };
  const app = document.getElementById('app');
  const lb = document.getElementById('lightbox');

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pick = (obj, key) => (obj && (obj[`${key}_${lang}`] || obj[`${key}_ka`] || obj[`${key}_en`])) || '';
  const t = k => T[lang][k];
  const paragraphs = s => String(s || '').split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

  // ---- Enamel placeholder shown until a real photo is added ----
  const PAL = [['#1E3A9E', '#2C8FB0'], ['#2C8FB0', '#B8344A'], ['#B8344A', '#F3F1EC'], ['#1E3A9E', '#F3F1EC'], ['#14233B', '#2C8FB0']];
  function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; }
  function placeholder(seed, cls = 'placeholder') {
    const n = typeof seed === 'number' ? seed : hash(seed);
    const [a, b] = PAL[n % PAL.length];
    return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><g stroke="#B9C2CC" stroke-width="2"><circle cx="50" cy="50" r="44" fill="${a}"/><circle cx="50" cy="50" r="28" fill="${b}"/><circle cx="50" cy="50" r="10" fill="#F3F1EC"/></g></svg>`;
  }
  const img = (src, alt, seed) => src
    ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`
    : placeholder(seed);

  const catById = id => state.cats.find(c => c.id === id);
  const catName = id => pick(catById(id), 'name');
  const worksIn = id => state.works.filter(w => w.category === id);
  // Categories with no works yet stay hidden until something is added to them
  const usedCats = () => state.cats.filter(c => worksIn(c.id).length);
  // Newest first: works added later in the CMS list appear at the top
  const newest = () => state.works.slice().reverse();

  // ---- Views ----
  function workCard(w) {
    // Untitled works show their category name instead of a title
    const title = pick(w, 'title');
    const label = title || catName(w.category);
    return `<button class="work" type="button" data-work="${w._i}">
      <span class="work-img">${img(w.image, label, label + w._i)}</span>
      <span class="work-title">${esc(label)}</span>
      ${title ? `<span class="work-meta">${esc(catName(w.category))}</span>` : ''}
    </button>`;
  }

  function renderHome() {
    const s = state.site;
    const featured = newest().filter(w => w.featured);
    const shown = (featured.length ? featured : newest()).slice(0, 8);
    const hero = s.hero_image
      ? `<section class="wrap"><div class="hero has-img">
          <svg class="hero-mountain" viewBox="0 0 600 160" aria-hidden="true"><path d="M0 158 L120 40 L190 100 L280 10 L380 110 L430 70 L520 140 L600 158"/></svg>
          <img src="${esc(s.hero_image)}" alt="">
          <div class="hero-text">`
      : `<section class="wrap"><div class="hero">
          <svg class="hero-mountain" viewBox="0 0 600 160" aria-hidden="true"><path d="M0 158 L120 40 L190 100 L280 10 L380 110 L430 70 L520 140 L600 158"/></svg>
          <svg class="hero-art" viewBox="0 0 100 100" aria-hidden="true"><g stroke="#B9C2CC" stroke-width="1.6"><ellipse cx="50" cy="50" rx="34" ry="46" fill="#1E3A9E"/><ellipse cx="50" cy="50" rx="26" ry="37" fill="#2C8FB0"/><circle cx="50" cy="50" r="15" fill="#F3F1EC"/><circle cx="50" cy="50" r="6" fill="#B8344A"/><path d="M50 13 L50 35 M50 65 L50 87 M24 50 L35 50 M65 50 L76 50" fill="none"/></g><ellipse cx="50" cy="50" rx="37" ry="49" fill="none" stroke="#B9C2CC" stroke-width="3"/></svg>
          <div class="hero-text">`;

    app.className = 'is-home';
    app.innerHTML = `
      ${hero}
        <div class="eyebrow">Cloisonné enamel · Tbilisi</div>
        <h1>${esc(t('name'))}</h1>
        <p>${esc(pick(s, 'tagline'))}</p>
        <a class="btn" href="#/works">${esc(t('cta'))}</a>
      </div></div></section>

      <section class="wrap section">
        <div class="section-head"><h2>${esc(t('categories'))}</h2><a class="link-strong" href="#/works">${esc(t('all_works'))}</a></div>
        <div class="cats">
          ${usedCats().map((c, ci) => {
            const list = worksIn(c.id);
            const cover = c.cover || (list.slice().reverse().find(w => w.image) || {}).image || '';
            return `<a class="cat" href="#/works/${encodeURIComponent(c.id)}">
              <span class="cat-img">${img(cover, pick(c, 'name'), ci)}</span>
              <span class="cat-row"><span class="cat-name">${esc(pick(c, 'name'))}</span><span class="cat-count">${list.length}</span></span>
            </a>`;
          }).join('')}
        </div>
      </section>

      <section class="wrap section">
        <div class="section-head"><h2>${esc(t('new_works'))}</h2></div>
        <div class="works">${shown.map(workCard).join('')}</div>
      </section>

      <section class="about" id="about">
        <div class="wrap about-inner">
          <div class="about-photo">${s.about_photo ? `<img src="${esc(s.about_photo)}" alt="" loading="lazy">` : placeholder('about')}</div>
          <div class="about-text">
            <div class="eyebrow">About me</div>
            <h2>${esc(t('about_title'))}</h2>
            ${paragraphs(pick(s, 'about'))}
          </div>
        </div>
      </section>`;
    state.list = shown;
    state.view = 'home';
  }

  function renderWorks(catId) {
    const cat = catId ? catById(catId) : null;
    const list = cat ? newest().filter(w => w.category === cat.id) : newest();
    app.className = '';
    app.innerHTML = `
      <section class="wrap section" style="padding-top:56px">
        <div class="section-head"><h1 class="page-title">${esc(cat ? pick(cat, 'name') : t('works_title'))}</h1></div>
        <nav class="tabs" aria-label="${esc(t('categories'))}">
          <a class="tab" href="#/works" ${!cat ? 'aria-current="page"' : ''}>${esc(t('all'))}</a>
          ${usedCats().map(c => `<a class="tab" href="#/works/${encodeURIComponent(c.id)}" ${cat && cat.id === c.id ? 'aria-current="page"' : ''}>${esc(pick(c, 'name'))}</a>`).join('')}
        </nav>
        ${list.length ? `<div class="works">${list.map(workCard).join('')}</div>` : `<p class="empty">${esc(t('empty'))}</p>`}
      </section>`;
    state.list = list;
    state.view = 'works:' + (catId || '');
  }

  function renderFooter() {
    const s = state.site;
    const tel = (s.phone || '').replace(/[^\d+]/g, '');
    const cols = [];
    if (pick(s, 'address')) cols.push(`<div><div class="label">${esc(t('address'))}</div>${esc(pick(s, 'address'))}</div>`);
    if (s.phone) cols.push(`<div><div class="label">${esc(t('phone'))}</div><a href="tel:${esc(tel)}">${esc(s.phone)}</a></div>`);
    const social = [s.facebook && `<a href="${esc(s.facebook)}" target="_blank" rel="noopener">Facebook ↗</a>`, s.instagram && `<a href="${esc(s.instagram)}" target="_blank" rel="noopener">Instagram ↗</a>`].filter(Boolean);
    if (social.length) cols.push(`<div><div class="label">${esc(t('social'))}</div>${social.join('<br>')}</div>`);
    document.getElementById('footer-cols').innerHTML = cols.join('');
  }

  function applyStaticText() {
    document.documentElement.lang = lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.getElementById('lang').textContent = t('langBtn');
  }

  // ---- Lightbox ----
  function openWork(i) {
    const w = state.works[i];
    if (!w) return;
    if (!state.list.includes(w)) state.list = newest();
    state.lbIndex = state.list.indexOf(w);
    const title = pick(w, 'title') || catName(w.category);
    const pics = [w.image, ...(Array.isArray(w.gallery) ? w.gallery : [])].filter(Boolean);
    const media = document.getElementById('lb-media');
    const show = k => {
      media.querySelector('.lb-main').innerHTML = `<img src="${esc(pics[k])}" alt="${esc(title)}">`;
      media.querySelectorAll('.lb-thumb').forEach((b, j) => b.setAttribute('aria-pressed', String(j === k)));
    };
    if (pics.length) {
      media.innerHTML = `<div class="lb-main"></div>` + (pics.length > 1
        ? `<div class="lb-thumbs">${pics.map((p, k) => `<button type="button" class="lb-thumb" data-k="${k}" aria-label="${k + 1}"><img src="${esc(p)}" alt=""></button>`).join('')}</div>`
        : '');
      media.querySelectorAll('.lb-thumb').forEach(b => b.addEventListener('click', () => show(Number(b.dataset.k))));
      show(0);
    } else {
      media.innerHTML = placeholder(title + w._i);
    }
    document.getElementById('lb-cat').textContent = catName(w.category);
    document.getElementById('lb-title').textContent = title;
    document.getElementById('lb-desc').textContent = pick(w, 'description');
    if (!lb.open) lb.showModal();
  }
  function step(d) {
    if (!state.list.length) return;
    const n = (state.lbIndex + d + state.list.length) % state.list.length;
    openWork(state.list[n]._i);
  }
  lb.querySelector('.lb-close').addEventListener('click', () => lb.close());
  document.getElementById('lb-prev').addEventListener('click', () => step(-1));
  document.getElementById('lb-next').addEventListener('click', () => step(1));
  lb.addEventListener('click', e => { if (e.target === lb) lb.close(); });
  lb.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  app.addEventListener('click', e => {
    const card = e.target.closest('[data-work]');
    if (card) openWork(Number(card.dataset.work));
  });

  // ---- Routing ----
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [page, arg] = h.split('/').map(decodeURIComponent);
    if (lb.open) lb.close();
    document.querySelectorAll('.nav a').forEach(a => a.removeAttribute('aria-current'));

    if (page === 'works') {
      renderWorks(arg && catById(arg) ? arg : '');
      document.querySelector('.nav a[href="#/works"]').setAttribute('aria-current', 'page');
      window.scrollTo(0, 0);
    } else if (page === 'about') {
      if (state.view !== 'home') renderHome();
      document.getElementById('about').scrollIntoView();
    } else if (page === 'contact') {
      if (!state.view) renderHome();
      document.getElementById('contact').scrollIntoView();
    } else {
      renderHome();
      window.scrollTo(0, 0);
    }
  }

  document.getElementById('lang').addEventListener('click', () => {
    lang = lang === 'ka' ? 'en' : 'ka';
    try { localStorage.setItem('lang', lang); } catch (e) { /* storage blocked */ }
    applyStaticText();
    renderFooter();
    const y = window.scrollY;
    if (state.view === 'home') renderHome(); else renderWorks(state.view.split(':')[1]);
    window.scrollTo(0, y);
  });
  window.addEventListener('hashchange', route);

  // ---- Load content ----
  const get = p => fetch(p, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
  Promise.all([get('content/site.json'), get('content/categories.json'), get('content/works.json')]).then(([site, cats, works]) => {
    state.site = site || {};
    state.cats = Array.isArray(cats) ? cats : [];
    state.works = (Array.isArray(works) ? works : []).map((w, i) => ({ ...w, _i: i }));
    applyStaticText();
    renderFooter();
    route();
  });
})();
