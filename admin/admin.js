(() => {
  'use strict';

  const API = (window.ADMIN_API || '').replace(/\/$/, '');
  const PRACTICE = !API || new URLSearchParams(location.search).has('practice');
  const F = { works: 'content/works.json', cats: 'content/categories.json', site: 'content/site.json' };
  const PAGE = 60;

  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } },
    del: k => { try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } },
  };

  const S = {
    token: store.get('admin_token'),
    works: [], cats: [], site: {},
    dirty: new Set(),          // which JSON files changed
    pending: new Map(),        // new image path -> { base64, url }
    filter: 'all', shown: PAGE,
    editing: null, editingIsNew: false,
  };

  // ---------- helpers ----------
  function toast(msg, kind = '') {
    const t = $('#toast'); t.textContent = msg; t.className = 'toast show ' + kind;
    clearTimeout(t._h); t._h = setTimeout(() => { t.className = 'toast'; }, kind === 'bad' ? 6000 : 3500);
  }
  // Show a just-picked photo before it is saved; otherwise the published file.
  const previews = new Map(); // kept after saving, until the live site has the new files
  const src = p => (p && previews.has(p)) ? previews.get(p) : (p || '');
  const catName = id => (S.cats.find(c => c.id === id) || {}).name_ka || '—';
  const label = w => w.title_ka || catName(w.category);

  function markDirty(key) {
    S.dirty.add(key);
    $('#save-status').textContent = 'შეუნახავი ცვლილებებია';
    $('#savebar').classList.add('dirty');
    $('#save').disabled = false;
  }
  function clearDirty() {
    S.dirty.clear(); S.pending.clear();
    $('#save-status').textContent = 'ყველაფერი შენახულია';
    $('#savebar').classList.remove('dirty');
    $('#save').disabled = true;
  }
  window.addEventListener('beforeunload', e => { if (S.dirty.size) { e.preventDefault(); e.returnValue = ''; } });

  async function api(path, opts = {}) {
    const res = await fetch(API + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== '/login') { logout(); throw new Error('login'); }
    if (!res.ok) throw new Error(data.error === 'wrong_password' ? 'wrong_password' : (data.detail || data.error || res.status));
    return data;
  }

  // Phone photos are huge: shrink to 1600px JPEG before upload.
  async function processImage(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.86);
    const path = `/images/uploads/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.jpg`;
    S.pending.set(path, { base64: url.split(',')[1] });
    previews.set(path, url);
    return path;
  }
  function pickFiles(input, multiple) {
    return new Promise(resolve => {
      input.value = '';
      input.onchange = async () => {
        const files = [...input.files].slice(0, multiple ? 12 : 1);
        if (!files.length) return resolve([]);
        toast('ფოტო მზადდება…');
        const paths = [];
        for (const f of files) {
          try { paths.push(await processImage(f)); } catch (e) { toast('ეს ფაილი ფოტოდ ვერ წავიკითხე', 'bad'); }
        }
        resolve(paths);
      };
      input.click();
    });
  }

  // ---------- login ----------
  async function start() {
    if (PRACTICE) {
      toast('სავარჯიშო რეჟიმი: ცვლილებები არ შეინახება');
      const get = p => fetch('/' + p, { cache: 'no-store' }).then(r => r.json());
      [S.works, S.cats, S.site] = await Promise.all([get(F.works), get(F.cats), get(F.site)]);
      return showApp();
    }
    if (!S.token) return showLogin();
    try {
      const d = await api('/content');
      S.works = d[F.works]; S.cats = d[F.cats]; S.site = d[F.site];
      showApp();
    } catch (e) {
      if (e.message !== 'login') { toast('კავშირის შეცდომა. სცადე თავიდან.', 'bad'); showLogin(); }
    }
  }
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('#password').focus(); }
  function showApp() { $('#login').hidden = true; $('#app').hidden = false; renderAll(); }
  function logout() { S.token = null; store.del('admin_token'); showLogin(); }

  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    $('#login-error').textContent = '';
    try {
      const d = await api('/login', { method: 'POST', body: { password: $('#password').value } });
      S.token = d.token; store.set('admin_token', d.token); $('#password').value = '';
      start();
    } catch (err) {
      $('#login-error').textContent = err.message === 'wrong_password' ? 'პაროლი არასწორია' : 'კავშირის შეცდომა. სცადე თავიდან.';
    }
  });
  $('#logout').addEventListener('click', () => {
    if (S.dirty.size && !confirm('შეუნახავი ცვლილებები დაიკარგება. გავიდე?')) return;
    clearDirty(); logout();
  });

  // ---------- tabs ----------
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-selected', String(x === t)));
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t.dataset.tab; });
  }));

  function renderAll() { renderFilter(); renderWorks(); renderCats(); renderSite(); }

  // ---------- works ----------
  function renderFilter() {
    const counts = id => S.works.filter(w => w.category === id).length;
    $('#filter').innerHTML = `<option value="all">ყველა (${S.works.length})</option>` +
      S.cats.map(c => `<option value="${esc(c.id)}">${esc(c.name_ka)} (${counts(c.id)})</option>`).join('');
    $('#filter').value = S.filter;
  }
  $('#filter').addEventListener('change', e => { S.filter = e.target.value; S.shown = PAGE; renderWorks(); });

  function renderWorks() {
    const list = S.works.map((w, i) => ({ w, i })).reverse().filter(x => S.filter === 'all' || x.w.category === S.filter);
    $('#works-grid').innerHTML = list.slice(0, S.shown).map(({ w, i }) => `
      <button class="card" type="button" data-i="${i}">
        ${w.image ? `<img src="${esc(src(w.image))}" alt="" loading="lazy">` : '<span class="noimg">ფოტო არ არის</span>'}
        <span class="card-text">
          <span class="card-title">${esc(label(w))}</span><br>
          <span class="card-cat">${esc(catName(w.category))}</span>
          ${w.featured ? '<br><span class="badge">მთავარ გვერდზე</span>' : ''}
        </span>
      </button>`).join('') || '<p class="hint">აქ ჯერ არაფერია.</p>';
    $('#more').hidden = list.length <= S.shown;
  }
  $('#more').addEventListener('click', () => { S.shown += PAGE; renderWorks(); });
  $('#works-grid').addEventListener('click', e => {
    const c = e.target.closest('.card'); if (c) openEditor(Number(c.dataset.i));
  });
  $('#add-work').addEventListener('click', () => {
    const cat = S.filter !== 'all' ? S.filter : (S.cats[0] || {}).id || '';
    S.works.push({ title_ka: '', title_en: '', category: cat, image: '', gallery: [], description_ka: '', description_en: '', featured: true });
    openEditor(S.works.length - 1, true);
  });

  // ---------- editor ----------
  const ed = $('#editor');
  function openEditor(i, isNew = false) {
    S.editing = i; S.editingIsNew = isNew;
    const w = S.works[i];
    S.snapshot = JSON.parse(JSON.stringify(w)); // restored if the editor is closed without "მზადაა"
    $('#editor-title').textContent = isNew ? 'ახალი ნამუშევარი' : 'ნამუშევრის შეცვლა';
    $('#ed-category').innerHTML = S.cats.map(c => `<option value="${esc(c.id)}">${esc(c.name_ka)}</option>`).join('');
    $('#ed-category').value = w.category;
    $('#ed-title-ka').value = w.title_ka || ''; $('#ed-title-en').value = w.title_en || '';
    $('#ed-desc-ka').value = w.description_ka || ''; $('#ed-desc-en').value = w.description_en || '';
    $('#ed-featured').checked = !!w.featured;
    $('#ed-delete').hidden = isNew;
    renderEditorPhotos();
    ed.showModal();
  }
  function renderEditorPhotos() {
    const w = S.works[S.editing];
    $('#ed-photo').innerHTML = w.image ? `<img src="${esc(src(w.image))}" alt="">` : 'ჯერ ფოტო არ არის.<br>დააჭირე ქვემოთ ღილაკს.';
    $('#ed-photo-label').textContent = w.image ? '📷 ფოტოს შეცვლა' : '📷 ფოტოს არჩევა';
    $('#ed-gallery').innerHTML = (w.gallery || []).map((p, k) =>
      `<span class="thumb"><img src="${esc(src(p))}" alt=""><button type="button" class="rm" data-k="${k}" aria-label="ამოღება">×</button></span>`).join('');
  }
  // The file input sits inside its button: its own click bubbles back up here
  // and must be left alone, or the file window never opens.
  const fromInput = e => e.target.matches('input[type=file]');

  $('#ed-photo-input').closest('label').addEventListener('click', async e => {
    if (fromInput(e)) return;
    e.preventDefault();
    const [p] = await pickFiles($('#ed-photo-input'), false);
    if (p) { S.works[S.editing].image = p; renderEditorPhotos(); }
  });
  $('#ed-gallery-input').closest('label').addEventListener('click', async e => {
    if (fromInput(e)) return;
    e.preventDefault();
    const ps = await pickFiles($('#ed-gallery-input'), true);
    if (ps.length) { const w = S.works[S.editing]; w.gallery = [...(w.gallery || []), ...ps]; renderEditorPhotos(); }
  });
  $('#ed-gallery').addEventListener('click', e => {
    const b = e.target.closest('.rm'); if (!b) return;
    S.works[S.editing].gallery.splice(Number(b.dataset.k), 1); renderEditorPhotos();
  });

  function closeEditor(save) {
    const i = S.editing, w = S.works[i];
    if (save) {
      if (!w.image) { toast('ჯერ ფოტო აირჩიე', 'bad'); return; }
      Object.assign(w, {
        category: $('#ed-category').value,
        title_ka: $('#ed-title-ka').value.trim(), title_en: $('#ed-title-en').value.trim(),
        description_ka: $('#ed-desc-ka').value.trim(), description_en: $('#ed-desc-en').value.trim(),
        featured: $('#ed-featured').checked,
      });
      markDirty('works');
      toast(S.editingIsNew ? 'დაემატა — არ დაგავიწყდეს „შენახვა“' : 'შეიცვალა — არ დაგავიწყდეს „შენახვა“');
    } else if (S.editingIsNew) {
      S.works.splice(i, 1); // closed a new work without finishing it
    } else {
      S.works[i] = S.snapshot; // closed without "მზადაა": undo photo changes too
    }
    ed.close(); S.editing = null;
    renderFilter(); renderWorks(); renderCats();
  }
  $('#ed-done').addEventListener('click', () => closeEditor(true));
  ed.addEventListener('close', () => { if (S.editing !== null) closeEditor(false); });
  $('#ed-delete').addEventListener('click', () => {
    if (!confirm('წავშალო ეს ნამუშევარი საიტიდან?')) return;
    S.works.splice(S.editing, 1); S.editing = null; ed.close();
    markDirty('works'); renderFilter(); renderWorks(); renderCats();
    toast('წაიშალა — არ დაგავიწყდეს „შენახვა“');
  });

  // ---------- categories ----------
  function renderCats() {
    const count = id => S.works.filter(w => w.category === id).length;
    $('#cats-list').innerHTML = S.cats.map((c, k) => {
      const cover = c.cover || (S.works.slice().reverse().find(w => w.category === c.id && w.image) || {}).image || '';
      return `<div class="cat-row" data-k="${k}">
        ${cover ? `<img class="cat-cover" src="${esc(src(cover))}" alt="">` : '<span class="cat-cover"></span>'}
        <div class="cat-fields">
          <label>სახელი (ქართულად)<input type="text" data-f="name_ka" value="${esc(c.name_ka)}"></label>
          <label>სახელი (ინგლისურად)<input type="text" data-f="name_en" value="${esc(c.name_en)}"></label>
        </div>
        <div class="cat-actions">
          <span class="cat-count">${count(c.id)} ნამუშევარი</span>
          <label class="btn file-btn" data-act="cover"><input type="file" accept="image/*" hidden>ყდის ფოტო</label>
          ${count(c.id) ? '' : '<button class="btn danger" type="button" data-act="del">წაშლა</button>'}
        </div>
      </div>`;
    }).join('');
  }
  $('#cats-list').addEventListener('input', e => {
    const row = e.target.closest('.cat-row'); if (!row || !e.target.dataset.f) return;
    S.cats[row.dataset.k][e.target.dataset.f] = e.target.value; markDirty('cats');
  });
  $('#cats-list').addEventListener('change', () => renderFilter());
  $('#cats-list').addEventListener('click', async e => {
    const row = e.target.closest('.cat-row'); if (!row || fromInput(e)) return;
    const act = e.target.closest('[data-act]'); if (!act) return;
    const c = S.cats[row.dataset.k];
    if (act.dataset.act === 'del') {
      if (!confirm(`წავშალო კატეგორია „${c.name_ka}“?`)) return;
      S.cats.splice(row.dataset.k, 1); markDirty('cats'); renderCats(); renderFilter();
    } else if (act.dataset.act === 'cover') {
      e.preventDefault();
      const [p] = await pickFiles(act.querySelector('input'), false);
      if (p) { c.cover = p; markDirty('cats'); renderCats(); }
    }
  });
  $('#add-cat').addEventListener('click', () => {
    const name = prompt('ახალი კატეგორიის სახელი (ქართულად):');
    if (!name || !name.trim()) return;
    S.cats.push({ id: 'cat-' + Date.now().toString(36), name_ka: name.trim(), name_en: '', cover: '' });
    markDirty('cats'); renderCats(); renderFilter();
    toast('დაემატა — არ დაგავიწყდეს „შენახვა“');
  });

  // ---------- site texts ----------
  const SITE_FIELDS = [
    ['h', 'მთავარი გვერდი'],
    ['img', 'hero_image', 'მთავარი სურათი'],
    ['text', 'tagline_ka', 'სლოგანი (ქართულად)'],
    ['text', 'tagline_en', 'სლოგანი (ინგლისურად)'],
    ['h', 'ჩემ შესახებ'],
    ['img', 'about_photo', 'ფოტო'],
    ['area', 'about_ka', 'ტექსტი (ქართულად)'],
    ['area', 'about_en', 'ტექსტი (ინგლისურად)'],
    ['h', 'კონტაქტი'],
    ['text', 'address_ka', 'მისამართი (ქართულად)'],
    ['text', 'address_en', 'მისამართი (ინგლისურად)'],
    ['text', 'phone', 'ტელეფონი'],
    ['text', 'facebook', 'Facebook-ის ბმული'],
    ['text', 'instagram', 'Instagram-ის ბმული'],
  ];
  function renderSite() {
    $('#site-form').innerHTML = SITE_FIELDS.map(([t, k, l]) => {
      if (t === 'h') return `<h3>${esc(k)}</h3>`;
      const v = S.site[k] || '';
      if (t === 'img') return `<div class="wide"><b>${esc(l)}</b><div class="img-field">
          ${v ? `<img src="${esc(src(v))}" alt="">` : ''}
          <label class="btn file-btn" data-img="${k}"><input type="file" accept="image/*" hidden>📷 შეცვლა</label></div></div>`;
      if (t === 'area') return `<label class="wide">${esc(l)}<textarea rows="6" data-k="${k}">${esc(v)}</textarea></label>`;
      return `<label>${esc(l)}<input type="text" data-k="${k}" value="${esc(v)}"></label>`;
    }).join('');
  }
  $('#site-form').addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k) return;
    S.site[k] = e.target.value; markDirty('site');
  });
  $('#site-form').addEventListener('click', async e => {
    const l = e.target.closest('[data-img]'); if (!l || fromInput(e)) return;
    e.preventDefault();
    const [p] = await pickFiles(l.querySelector('input'), false);
    if (p) { S.site[l.dataset.img] = p; markDirty('site'); renderSite(); }
  });

  // ---------- save ----------
  $('#save').addEventListener('click', async () => {
    const files = {};
    if (S.dirty.has('works')) files[F.works] = S.works;
    if (S.dirty.has('cats')) files[F.cats] = S.cats;
    if (S.dirty.has('site')) files[F.site] = S.site;
    // Only upload photos that are still used somewhere.
    const used = JSON.stringify([S.works, S.cats, S.site]);
    const images = [...S.pending.entries()].filter(([p]) => used.includes(p))
      .map(([p, v]) => ({ path: p.slice(1), base64: v.base64 }));

    if (PRACTICE) {
      console.log('practice save', { files: Object.keys(files), images: images.map(i => i.path) });
      toast('სავარჯიშო რეჟიმი: ნამდვილად არაფერი შეინახა', 'good');
      clearDirty(); return;
    }
    const btn = $('#save'); btn.disabled = true; btn.textContent = 'ინახება…';
    try {
      await api('/save', { method: 'POST', body: { files, images, message: 'Update from admin page' } });
      // Keep showing the new photos from memory until the site has them.
      clearDirty();
      toast('შენახულია! საიტზე 1–2 წუთში გამოჩნდება.', 'good');
    } catch (e) {
      if (e.message !== 'login') { toast('ვერ შეინახა. შეამოწმე ინტერნეტი და სცადე თავიდან.', 'bad'); btn.disabled = false; }
    } finally {
      btn.textContent = 'შენახვა და გამოქვეყნება';
    }
  });

  start();
})();
