/* look-book — a personal, shoppable lookbook.
   Everything is stored on this device in IndexedDB. No server, no accounts. */
   'use strict';

   /* ---------- tiny helpers ---------- */
   const app = document.getElementById('app');
   const nav = document.getElementById('nav');
   const TAG_FILLS = ['#BFDCEB', '#F2B8C6', '#F3E6A2', '#FFFDF8'];
   const TAPES = ['#F2B8C6', '#BFDCEB', '#F3E6A2'];
   const PIECE_CATS = ['Top', 'Bottom', 'Dress', 'Outerwear', 'Shoes', 'Bag', 'Accessories', 'Jewellery'];
   
   /* Older backups and looks have no categories or owned flag: fill the gaps. */
   function normLook(l) {
     l.tags = Array.isArray(l.tags) ? l.tags : [];
     l.tags.forEach((t) => {
       t.cats = Array.isArray(t.cats) ? t.cats.filter((c) => typeof c === 'string' && c.trim()) : [];
       t.own = !!t.own;
       t.wish = !!t.wish; // legacy flag from v1, no longer used
       t.skip = !!t.skip; // true = you took it off the wishlist
       t.got = !!t.got;
       t.stores = Array.isArray(t.stores) ? t.stores : [];
     });
     return l;
   }
   /* Every tagged piece is on the wishlist unless you own it or removed it.
      Pieces bought via "Got it" stay listed under Got it. */
   const onWishlist = (t) => !t.skip && (!t.own || t.got);
   
   function allPieceCats(looks) {
     const extra = new Set();
     looks.forEach((l) => l.tags.forEach((t) => t.cats.forEach((c) => { if (!PIECE_CATS.includes(c)) extra.add(c); })));
     return [...PIECE_CATS, ...extra];
   }
   const ICON = {
     back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
     close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
     out: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>',
     search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
     edit: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>'
   };
   
   function h(tag, props, ...kids) {
     const el = document.createElement(tag);
     if (props) {
       for (const [k, v] of Object.entries(props)) {
         if (v == null || v === false) continue;
         if (k === 'class') el.className = v;
         else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
         else if (k === 'html') el.innerHTML = v; // only ever used with the constant icons above
         else if (k === 'value') el.value = v;
         else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
         else el.setAttribute(k, v === true ? '' : v);
       }
     }
     for (const kid of kids.flat(Infinity)) {
       if (kid == null || kid === false) continue;
       el.append(kid instanceof Node ? kid : String(kid));
     }
     return el;
   }
   const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
   const pad = (n) => String(n).padStart(2, '0');
   const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
   
   function safeUrl(raw) {
     if (!raw) return null;
     const s = String(raw).trim();
     if (!s) return null;
     try {
       const u = new URL(/^[a-z]+:\/\//i.test(s) ? s : 'https://' + s);
       return /^https?:$/.test(u.protocol) ? u.href : null;
     } catch { return null; }
   }
   function sourceOf(url) {
     const u = (url || '').toLowerCase();
     if (u.includes('pinterest.') || u.includes('pin.it')) return 'Pinterest';
     if (u.includes('instagram.com')) return 'Instagram';
     if (u) return 'the web';
     return 'your camera roll';
   }
   function toast(msg) {
     const t = h('div', { class: 'toast', role: 'status' }, msg);
     document.body.append(t);
     setTimeout(() => t.remove(), 1800);
   }
   
   /* ---------- storage: IndexedDB ---------- */
   const DB = {
     db: null,
     open() {
       if (this.db) return Promise.resolve(this.db);
       return new Promise((res, rej) => {
         const r = indexedDB.open('look-book', 1);
         r.onupgradeneeded = () => r.result.createObjectStore('looks', { keyPath: 'id' });
         r.onsuccess = () => { this.db = r.result; res(this.db); };
         r.onerror = () => rej(r.error);
       });
     },
     async tx(mode, fn) {
       const db = await this.open();
       return new Promise((res, rej) => {
         const t = db.transaction('looks', mode);
         const store = t.objectStore('looks');
         const out = fn(store);
         t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
         t.onerror = () => rej(t.error);
       });
     },
     all() { return this.tx('readonly', (s) => s.getAll()); },
     get(id) { return this.tx('readonly', (s) => s.get(id)); },
     put(look) { return this.tx('readwrite', (s) => s.put(look)); },
     del(id) { return this.tx('readwrite', (s) => s.delete(id)); }
   };
   
   let looksCache = null;
   async function loadLooks() {
     if (!looksCache) {
       looksCache = (await DB.all()).map(normLook).sort((a, b) => a.createdAt - b.createdAt);
     }
     return looksCache;
   }
   async function saveLook(look) {
     look.updatedAt = Date.now();
     await DB.put(look);
     looksCache = null;
     imgUrls.delete(look.id);
   }
   async function deleteLook(id) {
     await DB.del(id);
     looksCache = null;
     imgUrls.delete(id);
   }
   
   const imgUrls = new Map(); // look id -> { blob, url }
   function imgUrl(look) {
     const hit = imgUrls.get(look.id);
     if (hit && hit.blob === look.image) return hit.url;
     if (hit) URL.revokeObjectURL(hit.url);
     const url = URL.createObjectURL(look.image);
     imgUrls.set(look.id, { blob: look.image, url });
     return url;
   }
   
   /* Shrink uploads so the database stays small: long edge 1200px, JPEG. */
   function resizeImage(file, max = 1200) {
     return new Promise((res, rej) => {
       const src = URL.createObjectURL(file);
       const img = new Image();
       img.onload = () => {
         const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
         const w = Math.round(img.naturalWidth * scale);
         const hgt = Math.round(img.naturalHeight * scale);
         const c = document.createElement('canvas');
         c.width = w; c.height = hgt;
         c.getContext('2d').drawImage(img, 0, 0, w, hgt);
         URL.revokeObjectURL(src);
         c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read that image'))), 'image/jpeg', 0.82);
       };
       img.onerror = () => { URL.revokeObjectURL(src); rej(new Error('Could not read that image')); };
       img.src = src;
     });
   }
   
   /* ---------- router ---------- */
   const routes = [
     [/^#\/?$/, () => renderFeed()],
     [/^#\/look\/([\w-]+)$/, (m) => renderLook(m[1])],
     [/^#\/add$/, () => renderEditor(null)],
     [/^#\/edit\/([\w-]+)$/, (m) => renderEditor(m[1])],
     [/^#\/wishlist$/, () => renderWishlist()]
   ];
   async function route() {
     const hash = location.hash || '#/';
     for (const [re, fn] of routes) {
       const m = hash.match(re);
       if (m) {
         const tab = hash.startsWith('#/wishlist') ? 'wishlist' : 'feed';
         nav.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
         nav.classList.toggle('hidden', /^#\/(add|edit)/.test(hash));
         app.classList.toggle('editor', /^#\/(add|edit)/.test(hash));
         app.replaceChildren();
         window.scrollTo(0, 0);
         try { await fn(m); } catch (e) { console.error(e); app.replaceChildren(h('p', { class: 'hand' }, 'something went wrong. try again?')); }
         return;
       }
     }
     location.hash = '#/';
   }
   window.addEventListener('hashchange', route);
   
   /* ---------- shared bits ---------- */
   function foundLine(look) {
     const n = look.tags.length;
     if (!n) return 'no pieces tagged yet';
     const found = look.tags.filter((t) => t.own || t.stores.some((s) => safeUrl(s.url))).length;
     if (n === 1) return found ? '1 piece found' : 'still hunting for 1 piece';
     return found === n ? `all ${n} pieces found` : `${found} of ${n} pieces found`;
   }
   function tagButton(tag, i, selected, onPick) {
     return h('button', {
       class: 'tag' + (selected ? ' on' : '') + (tag.own ? ' own' : ''),
       type: 'button',
       style: { left: tag.x + '%', top: tag.y + '%', background: TAG_FILLS[i % TAG_FILLS.length] },
       'aria-label': `Piece ${i + 1}: ${tag.name || 'untitled'}${tag.own ? ' (already yours)' : ''}`,
       'aria-pressed': selected ? 'true' : 'false',
       onclick: onPick
     }, i + 1);
   }
   function swatch(look, tag) {
     return h('div', {
       class: 'swatch',
       'aria-hidden': 'true',
       style: { backgroundImage: `url("${imgUrl(look)}")`, backgroundPosition: `${tag.x}% ${tag.y}%` }
     });
   }
   
   /* ---------- feed ---------- */
   let feedFilter = 'All';
   async function renderFeed() {
     const looks = await loadLooks();
     const pieces = looks.reduce((s, l) => s + l.tags.length, 0);
     const cats = ['All', ...new Set(looks.map((l) => l.category).filter(Boolean))];
     if (!cats.includes(feedFilter)) feedFilter = 'All';
   
     const grid = h('div', { class: 'grid' });
     const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter looks' });
     const draw = () => {
       chips.replaceChildren(...cats.map((c) => h('button', {
         class: 'chip' + (c === feedFilter ? ' on' : ''), type: 'button', 'aria-pressed': c === feedFilter ? 'true' : 'false',
         onclick: () => { feedFilter = c; draw(); }
       }, c)));
       const shown = looks.filter((l) => feedFilter === 'All' || l.category === feedFilter);
       grid.replaceChildren(...shown.slice().reverse().map((l) => {
         const i = looks.indexOf(l);
         return h('a', { class: 'polaroid', href: `#/look/${l.id}`, style: { transform: `rotate(${i % 2 ? 1.4 : -1.4}deg)` } },
           h('div', { class: 'tape', style: { background: TAPES[i % TAPES.length], transform: 'rotate(-3deg)' } }),
           h('div', { class: 'photo' },
             h('img', { src: imgUrl(l), alt: '', loading: 'lazy' }),
             h('span', { class: 'sticker', style: { left: '8px', top: '8px' } }, sourceOf(l.sourceUrl) === 'Instagram' ? 'IG' : sourceOf(l.sourceUrl) === 'Pinterest' ? 'PIN' : 'PHOTO'),
             h('span', { class: 'count', 'aria-label': `${l.tags.length} pieces` }, l.tags.length)
           ),
           h('div', { class: 'name' }, l.title),
           h('div', { class: 'meta' }, foundLine(l))
         );
       }));
     };
     draw();
   
     app.append(
       h('div', { class: 'between' },
         h('button', { class: 'logo-btn', type: 'button', 'aria-label': 'look-book: back up or restore', onclick: openBackupSheet },
           h('img', { class: 'logo', src: 'icons/logo.svg', alt: '' })),
         h('div', { class: 'label-box' }, 'VOL. 01', h('br'), `${looks.length} LOOK${looks.length === 1 ? '' : 'S'}`, h('br'), `${pieces} PIECE${pieces === 1 ? '' : 'S'}`)
       ),
       h('div', { class: 'title-wrap' },
         h('h1', { class: 'display' }, 'Look-', h('br'), 'Book'),
         h('div', { class: 'hand' }, 'you didn’t hear it from me')
       ),
       ...(looks.length
         ? [h('div', { style: { marginTop: '18px' } }, chips), grid]
         : [h('div', { class: 'empty stack' },
             h('div', { class: 'hand' }, 'not a single look yet. scandalous.'),
             h('a', { class: 'btn pink', href: '#/add' }, 'Add your first look'))])
     );
   }
   
   /* ---------- look detail ---------- */
   async function renderLook(id) {
     const looks = await loadLooks();
     const look = looks.find((l) => l.id === id);
     if (!look) { location.hash = '#/'; return; }
     const num = looks.indexOf(look) + 1;
     let picked = look.tags.length ? 0 : -1;
   
     const stage = h('div', { class: 'stage' });
     const chipRow = h('div', { class: 'chips scroll', style: { marginTop: '12px' }, role: 'group', 'aria-label': 'Pieces' });
     const pieceBox = h('div');
   
     const draw = () => {
       stage.replaceChildren(...[
         h('div', { class: 'tape' }),
         h('img', { src: imgUrl(look), alt: look.title }),
         ...look.tags.map((t, i) => tagButton(t, i, i === picked, () => { picked = i; draw(); })),
         safeUrl(look.sourceUrl) && h('a', { class: 'sticker source', href: safeUrl(look.sourceUrl), target: '_blank', rel: 'noopener noreferrer' }, `ORIGINAL ${sourceOf(look.sourceUrl) === 'Instagram' ? 'POST' : 'PIN'} ↗`)
       ].filter(Boolean));
       chipRow.replaceChildren(...look.tags.map((t, i) => h('button', {
         class: 'chip' + (i === picked ? ' on' : ''), type: 'button', onclick: () => { picked = i; draw(); }
       }, `${i + 1}. ${t.name || 'Piece'}`)));
       pieceBox.replaceChildren(picked < 0 ? h('p', { class: 'hint' }, 'no pieces tagged on this look yet.') : pieceCard(look, picked, draw));
     };
     draw();
   
     app.append(
       h('div', { class: 'between', style: { alignItems: 'center' } },
         h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Back to looks', html: ICON.back }),
         h('div', { class: 'label-box', style: { textAlign: 'right' } },
           `LOOK ${pad(num)}`, h('br'), `FROM ${sourceOf(look.sourceUrl).toUpperCase()}`, h('br'), `${pad(look.tags.length)} PIECES`)
       ),
       h('div', { class: 'row', style: { alignItems: 'flex-end', marginTop: '14px', flexWrap: 'wrap' } },
         h('h1', { class: 'display md' }, look.title),
         look.tags.length > 0 && h('div', { class: 'hand', style: { transform: 'rotate(-5deg)', marginBottom: '4px' } }, 'spotted something? tap ↓')
       ),
       stage, chipRow, pieceBox,
       h('div', { class: 'two', style: { marginTop: '22px' } },
         h('a', { class: 'btn ghost small', href: `#/edit/${look.id}` }, 'Edit look'),
         h('button', {
           class: 'btn danger small', type: 'button',
           onclick: async () => {
             if (!confirm(`Delete “${look.title}”? This can’t be undone.`)) return;
             await deleteLook(look.id);
             toast('gone. like it never happened.');
             location.hash = '#/';
           }
         }, 'Delete')
       )
     );
   }
   
   function pieceCard(look, i, redraw) {
     const t = look.tags[i];
     const stores = t.stores.filter((s) => s.name || safeUrl(s.url));
     return h('section', { class: 'piece', 'aria-label': `Piece ${i + 1}` },
       t.note && h('div', { class: 'note' }, t.note),
       h('div', { class: 'row', style: { gap: '12px' } },
         swatch(look, t),
         h('div', { style: { minWidth: 0 } },
           h('div', { class: 'row', style: { gap: '8px' } },
             h('span', { class: 'badge-n' }, i + 1),
             t.brand && h('span', { class: 'brand' }, t.brand)),
           h('div', { class: 'piece-name' }, t.name || 'Untitled piece'))
       ),
       t.cats.length > 0 && h('div', { class: 'cat-row' }, t.cats.map((c) => h('span', { class: 'cat' }, c))),
       t.own && h('div', { class: 'own-pill' }, 'Already in your wardrobe'),
       (!t.own || stores.length > 0) && h('div', { class: 'kicker', style: { margin: '14px 0 4px' } }, t.own ? 'Shops' : 'Where to buy'),
       t.own && !stores.length ? null : stores.length
         ? stores.map((s) => {
             const url = safeUrl(s.url);
             const inner = [
               h('span', { class: 'nm' }, s.name || new URL(url).hostname.replace(/^www\./, '')),
               h('span', { class: 'row', style: { gap: '10px' } },
                 h('span', { class: 'kind' + (s.kind === 'new' ? ' new' : '') }, s.kind === 'new' ? 'NEW' : 'SECONDHAND'),
                 s.price && h('span', { class: 'price' }, s.price),
                 url && h('span', { html: ICON.out }))
             ];
             return url
               ? h('a', { class: 'store', href: url, target: '_blank', rel: 'noopener noreferrer' }, inner)
               : h('div', { class: 'store' }, inner);
           })
         : h('p', { class: 'hint', style: { margin: '6px 0' } }, 'still hunting for this one.'),
       !t.own && h('button', {
         class: 'btn' + (t.skip ? '' : ' ghost'), type: 'button', style: { marginTop: '12px' },
         onclick: async () => {
           t.skip = !t.skip;
           await saveLook(look);
           toast(t.skip ? 'off the list.' : 'back on the list. xoxo');
           redraw();
         }
       }, t.skip ? 'Add back to wishlist' : 'Remove from wishlist')
     );
   }
   
   /* ---------- add / edit ---------- */
   async function renderEditor(id) {
     const looks = await loadLooks();
     const existing = id ? looks.find((l) => l.id === id) : null;
     if (id && !existing) { location.hash = '#/'; return; }
     const draft = existing
       ? structuredClone({ ...existing, image: null })
       : { id: uid(), title: '', category: '', sourceUrl: '', tags: [], createdAt: Date.now() };
     draft.image = existing ? existing.image : null;
     let selected = draft.tags.length ? 0 : -1;
     let previewUrl = draft.image ? URL.createObjectURL(draft.image) : null;
   
     const stageWrap = h('div');
     const tagForm = h('div');
     const sourceBadge = h('span', { class: 'label-box', style: { alignSelf: 'stretch', display: 'flex', alignItems: 'center', background: '#BFDCEB' } });
     const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', id: 'photo', tabindex: '-1' });
   
     const updateBadge = () => {
       const s = sourceOf(draft.sourceUrl);
       sourceBadge.textContent = draft.sourceUrl ? (s === 'Pinterest' ? 'PIN ✓' : s === 'Instagram' ? 'IG ✓' : 'LINK ✓') : 'NO LINK';
       sourceBadge.style.background = draft.sourceUrl ? '#BFDCEB' : '#FFFDF8';
     };
   
     fileInput.addEventListener('change', async () => {
       const f = fileInput.files && fileInput.files[0];
       if (!f) return;
       try {
         draft.image = await resizeImage(f);
         if (previewUrl) URL.revokeObjectURL(previewUrl);
         previewUrl = URL.createObjectURL(draft.image);
         drawStage();
       } catch (e) { toast(e.message); }
       fileInput.value = '';
     });
   
     function drawStage() {
       if (!previewUrl) {
         stageWrap.replaceChildren(h('label', { class: 'dropzone', for: 'photo' },
           h('span', { class: 'btn pink small', style: { width: 'auto' } }, '+ Upload photo'),
           h('span', { class: 'hint' }, 'save the pin to your phone, then pick it here')));
         return;
       }
       const stage = h('div', { class: 'stage', style: { cursor: 'crosshair' } },
         h('div', { class: 'tape', style: { background: '#F2B8C6', left: 'auto', right: '30px', transform: 'rotate(4deg)' } }),
         h('img', { src: previewUrl, alt: 'Your upload', draggable: 'false' })
       );
       draft.tags.forEach((t, i) => {
         const b = tagButton(t, i, i === selected, null);
         enableDrag(b, stage, t, i);
         stage.append(b);
       });
       stage.addEventListener('click', (e) => {
         if (e.target.closest('.tag')) return;
         const r = stage.getBoundingClientRect();
         draft.tags.push({
           id: uid(),
           x: +clamp(((e.clientX - r.left) / r.width) * 100, 3, 97).toFixed(1),
           y: +clamp(((e.clientY - r.top) / r.height) * 100, 3, 97).toFixed(1),
           name: '', brand: '', note: '', cats: [], own: false, skip: false, got: false,
           stores: [{ name: '', url: '', kind: 'secondhand', price: '' }]
         });
         selected = draft.tags.length - 1;
         drawStage(); drawTagForm();
         const first = tagForm.querySelector('input');
         if (first) first.focus({ preventScroll: true });
       });
       stageWrap.replaceChildren(
         stage,
         h('div', { class: 'row', style: { justifyContent: 'space-between', marginTop: '8px' } },
           h('span', { class: 'hint' }, draft.tags.length ? 'tap to add, drag to move' : 'tap a piece to tag it'),
           h('label', { for: 'photo', class: 'chip', style: { display: 'inline-flex', alignItems: 'center' } }, 'Change photo'))
       );
     }
   
     function enableDrag(btn, stage, tag, i) {
       let start = null; let moved = false;
       btn.addEventListener('pointerdown', (e) => {
         start = { x: e.clientX, y: e.clientY }; moved = false;
         btn.setPointerCapture(e.pointerId);
       });
       btn.addEventListener('pointermove', (e) => {
         if (!start) return;
         if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
         moved = true;
         const r = stage.getBoundingClientRect();
         tag.x = +clamp(((e.clientX - r.left) / r.width) * 100, 3, 97).toFixed(1);
         tag.y = +clamp(((e.clientY - r.top) / r.height) * 100, 3, 97).toFixed(1);
         btn.style.left = tag.x + '%'; btn.style.top = tag.y + '%';
       });
       const end = () => {
         if (!start) return;
         start = null;
         if (!moved) { selected = i; drawStage(); drawTagForm(); }
       };
       btn.addEventListener('pointerup', end);
       btn.addEventListener('pointercancel', end);
       btn.addEventListener('click', (e) => e.stopPropagation());
       btn.addEventListener('keydown', (e) => {
         if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selected = i; drawStage(); drawTagForm(); }
       });
     }
   
     function input(label, value, onInput, extra = {}) {
       const fid = 'f-' + uid();
       return h('label', { class: 'field', for: fid },
         h('span', null, label),
         h('input', { id: fid, class: 'input' + (extra.mono ? ' mono' : ''), value: value || '', placeholder: extra.placeholder || '',
           type: extra.type || 'text', inputmode: extra.inputmode, autocomplete: 'off', list: extra.list,
           oninput: (e) => onInput(e.target.value) }));
     }
   
     function drawTagForm() {
       const t = draft.tags[selected];
       if (!t) { tagForm.replaceChildren(); return; }
       tagForm.replaceChildren(h('div', { class: 'panel', style: { marginTop: '14px' } },
         h('div', { class: 'between', style: { alignItems: 'center' } },
           h('div', { class: 'row', style: { gap: '8px' } }, h('span', { class: 'badge-n' }, selected + 1), h('span', { class: 'kicker' }, 'This piece')),
           h('button', {
             class: 'chip', type: 'button',
             onclick: () => { draft.tags.splice(selected, 1); selected = draft.tags.length - 1; drawStage(); drawTagForm(); }
           }, 'Remove tag')),
         h('div', { class: 'two' },
           input('Piece', t.name, (v) => { t.name = v; }, { placeholder: 'Pleated skirt' }),
           input('Brand', t.brand, (v) => { t.brand = v; }, { placeholder: 'Optional' })),
         input('Little note', t.note, (v) => { t.note = v; }, { placeholder: 'e.g. the hero piece' }),
         h('div', { class: 'kicker' }, 'Category (pick as many as you like)'),
         h('div', { class: 'chips', role: 'group', 'aria-label': 'Piece categories' },
           [...new Set([...pieceCats, ...t.cats])].map((c) => {
             const on = t.cats.includes(c);
             return h('button', {
               class: 'chip small' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false',
               onclick: () => { t.cats = on ? t.cats.filter((x) => x !== c) : [...t.cats, c]; drawTagForm(); }
             }, c);
           }),
           h('input', {
             class: 'chip chip-input', type: 'text', placeholder: '+ new', 'aria-label': 'Add your own category', enterkeyhint: 'done',
             onkeydown: (e) => {
               if (e.key !== 'Enter') return;
               e.preventDefault();
               const v = e.target.value.trim().replace(/\s+/g, ' ');
               if (!v) return;
               const name = v.charAt(0).toUpperCase() + v.slice(1);
               if (!t.cats.includes(name)) t.cats.push(name);
               if (!pieceCats.includes(name)) pieceCats.push(name);
               drawTagForm();
             }
           })),
         h('div', { class: 'kicker' }, 'Where to buy'),
         t.stores.map((s, si) => h('div', { class: 'store-edit' },
           input('Shop', s.name, (v) => { s.name = v; }, { placeholder: 'Depop' }),
           h('label', { class: 'field' }, h('span', null, 'Condition'),
             h('select', { class: 'select', onchange: (e) => { s.kind = e.target.value; } },
               h('option', { value: 'secondhand', selected: s.kind !== 'new' }, 'Secondhand'),
               h('option', { value: 'new', selected: s.kind === 'new' }, 'New'))),
           h('div', { class: 'wide' }, input('Link', s.url, (v) => { s.url = v; }, { mono: true, type: 'url', inputmode: 'url', placeholder: 'https://' })),
           input('Price', s.price, (v) => { s.price = v; }, { placeholder: 'Optional' }),
           h('div', { class: 'field', style: { justifyContent: 'flex-end' } },
             h('button', { class: 'btn dashed', type: 'button', onclick: () => { t.stores.splice(si, 1); drawTagForm(); } }, 'Remove shop'))
         )),
         h('button', { class: 'btn dashed', type: 'button', onclick: () => { t.stores.push({ name: '', url: '', kind: 'secondhand', price: '' }); drawTagForm(); } }, '+ Add another shop'),
         h('label', { class: 'own-toggle' },
           h('input', {
             type: 'checkbox', checked: t.own,
             onchange: (e) => { t.own = e.target.checked; if (!t.own) t.got = false; drawStage(); }
           }),
           h('span', null, h('strong', null, 'I already own this'), h('br'), h('span', { class: 'muted' }, 'shows as yours, stays off the wishlist')))
       ));
     }
   
     const cats = [...new Set(looks.map((l) => l.category).filter(Boolean))];
     const pieceCats = allPieceCats(looks);
     const linkInput = h('input', {
       id: 'src', class: 'input mono', type: 'url', inputmode: 'url', value: draft.sourceUrl, placeholder: 'pinterest.com/pin/…',
       autocomplete: 'off', style: { flex: '1 1 auto', minWidth: 0 },
       oninput: (e) => { draft.sourceUrl = e.target.value.trim(); updateBadge(); }
     });
     updateBadge();
   
     app.append(
       h('div', { class: 'between', style: { alignItems: 'center' } },
         h('a', { class: 'icon-btn', href: existing ? `#/look/${existing.id}` : '#/', 'aria-label': 'Close without saving', html: ICON.close }),
         h('div', { class: 'mono', style: { fontSize: '11px', textAlign: 'right', lineHeight: 1.4 } }, existing ? 'EDITING' : 'NEW LOOK', h('br'), 'TAG THE PIECES')),
       h('h1', { class: 'display md', style: { marginTop: '14px' } }, existing ? 'Edit look' : 'New look'),
       h('div', { class: 'stack', style: { marginTop: '16px' } },
         h('label', { class: 'kicker', for: 'src' }, 'Pin or post link (optional)'),
         h('div', { class: 'row', style: { gap: '8px', marginTop: '-6px' } }, linkInput, sourceBadge),
         h('div', { class: 'two' },
           input('Name this look', draft.title, (v) => { draft.title = v; }, { placeholder: 'Running errands' }),
           input('Category', draft.category, (v) => { draft.category = v.trim(); }, { placeholder: 'Errands', list: 'cats' })),
         h('datalist', { id: 'cats' }, cats.map((c) => h('option', { value: c })))
       ),
       fileInput, stageWrap, tagForm,
       h('div', { class: 'save-bar' }, h('button', {
         class: 'btn', type: 'button',
         onclick: async () => {
           if (!draft.image) { toast('a look needs a photo, darling'); return; }
           if (!draft.title.trim()) { toast('give it a name first'); return; }
           draft.title = draft.title.trim();
           draft.tags.forEach((t) => { t.stores = t.stores.filter((s) => s.name.trim() || s.url.trim()); });
           await saveLook(draft);
           if (previewUrl) URL.revokeObjectURL(previewUrl);
           toast('saved. xoxo');
           location.hash = `#/look/${draft.id}`;
         }
       }, 'Save look'))
     );
     drawStage();
     drawTagForm();
   }
   
   /* ---------- wishlist ---------- */
   let wishTab = 'Wanted';
   let wishQuery = '';
   let wishCat = 'Any';
   async function renderWishlist() {
     const looks = await loadLooks();
     const all = [];
     looks.forEach((l) => l.tags.forEach((t, i) => { if (onWishlist(t)) all.push({ look: l, tag: t, n: i + 1 }); }));
     const wishCats = ['Any', ...new Set(all.flatMap((x) => x.tag.cats))];
     if (!wishCats.includes(wishCat)) wishCat = 'Any';
     const catRow = h('div', { class: 'chips scroll', style: { marginTop: '10px' }, role: 'group', 'aria-label': 'Filter by category' });
   
     const counter = h('div', { class: 'label-box' });
     const tabs = h('div', { class: 'chips', style: { marginTop: '12px' }, role: 'group', 'aria-label': 'Filter wishlist' });
     const list = h('div', { class: 'stack', style: { gap: '14px', marginTop: '18px' } });
   
     const draw = () => {
       const want = all.filter((x) => !x.tag.got).length;
       counter.replaceChildren('MOST WANTED', h('br'), `${want} STILL OUT THERE`, h('br'), `${all.length - want} IN THE BAG`);
       tabs.replaceChildren(...['Wanted', 'Got it', 'All'].map((l) => h('button', {
         class: 'chip' + (wishTab === l ? ' on' : ''), type: 'button', 'aria-pressed': wishTab === l ? 'true' : 'false',
         onclick: () => { wishTab = l; draw(); }
       }, l)));
       catRow.replaceChildren(...(wishCats.length > 1 ? wishCats.map((c) => h('button', {
         class: 'chip small' + (wishCat === c ? ' on' : ''), type: 'button', 'aria-pressed': wishCat === c ? 'true' : 'false',
         onclick: () => { wishCat = c; draw(); }
       }, c)) : []));
       const q = wishQuery.trim().toLowerCase();
       const shown = all.filter((x) =>
         (wishTab === 'All' || (wishTab === 'Got it' ? x.tag.got : !x.tag.got)) &&
         (wishCat === 'Any' || x.tag.cats.includes(wishCat)) &&
         (!q || [x.tag.name, x.tag.brand, x.look.title, ...x.tag.cats, ...x.tag.stores.map((s) => s.name)].join(' ').toLowerCase().includes(q)));
   
       if (!all.length) {
         list.replaceChildren(h('p', { class: 'hint' }, 'nothing on the list yet. tag a piece on a look and it lands here.'));
         return;
       }
       if (!shown.length) {
         list.replaceChildren(h('p', { class: 'hint' }, q ? 'nothing by that name. yet.' : wishTab === 'Got it' ? 'nothing in the bag yet.' : 'everything’s yours. well done.'));
         return;
       }
       list.replaceChildren(...shown.map((x, i) => {
         const store = x.tag.stores.find((s) => safeUrl(s.url));
         return h('div', { class: 'wish' + (x.tag.got ? ' got' : ''), style: { transform: `rotate(${i % 2 ? 0.8 : -0.8}deg)` } },
           h('div', { class: 'tape', style: { background: TAPES[i % TAPES.length] } }),
           swatch(x.look, x.tag),
           h('div', { style: { flex: '1 1 auto', minWidth: 0 } },
             (x.tag.brand || x.tag.cats.length > 0) && h('div', { class: 'brand' }, [x.tag.brand, ...x.tag.cats].filter(Boolean).join(' / ')),
             h('a', { class: 'piece-name', style: { display: 'block' }, href: `#/look/${x.look.id}` }, x.tag.name || 'Untitled piece'),
             h('div', { class: 'from' }, `from “${x.look.title}”`),
             store && h('a', { class: 'buy', href: safeUrl(store.url), target: '_blank', rel: 'noopener noreferrer' },
               `${store.name || 'Shop'}${store.price ? ' ' + store.price : ''} ↗`)
           ),
           h('button', {
             class: 'got-btn', type: 'button',
             'aria-label': x.tag.got ? `Move ${x.tag.name || 'piece'} back to wanted` : `Mark ${x.tag.name || 'piece'} as bought`,
             onclick: async () => { x.tag.got = !x.tag.got; x.tag.own = x.tag.got; await saveLook(x.look); draw(); }
           }, x.tag.got ? '✓' : 'Got it'));
       }));
     };
   
     app.append(
       h('div', { class: 'between' }, counter, h('div', { class: 'sticky-note' }, 'who’s buying what? only you know')),
       h('h1', { class: 'display', style: { marginTop: '16px', fontSize: '60px' } }, 'Wish', h('br'), 'List'),
       h('div', { class: 'hand', style: { transform: 'rotate(-3deg)', marginTop: '4px' } }, 'you know you want it. xoxo'),
       h('div', { class: 'search' },
         h('label', { class: 'sr-only', for: 'wish-search' }, 'Search wishlist'),
         h('span', { html: ICON.search }),
         h('input', { id: 'wish-search', type: 'search', placeholder: 'search pieces, brands, categories', value: wishQuery, autocomplete: 'off',
           oninput: (e) => { wishQuery = e.target.value; draw(); } })),
       tabs, catRow, list
     );
     draw();
   }
   
   /* ---------- backup / restore ---------- */
   const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
   async function exportBackup() {
     const looks = await loadLooks();
     const out = { app: 'look-book', version: 2, exportedAt: new Date().toISOString(), looks: [] };
     for (const l of looks) out.looks.push({ ...l, image: await blobToDataUrl(l.image) });
     const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
     const a = h('a', { href: URL.createObjectURL(blob), download: `look-book-backup-${new Date().toISOString().slice(0, 10)}.json` });
     document.body.append(a); a.click(); a.remove();
     setTimeout(() => URL.revokeObjectURL(a.href), 4000);
     localStorage.setItem('lookbook:lastBackup', String(Date.now()));
     toast('backed up. secrets safe.');
   }
   async function importBackup(file) {
     const data = JSON.parse(await file.text());
     if (data.app !== 'look-book' || !Array.isArray(data.looks)) throw new Error('not a backup');
     let n = 0;
     for (const l of data.looks) {
       if (!l.id || typeof l.image !== 'string' || !l.image.startsWith('data:image/')) continue;
       const image = await (await fetch(l.image)).blob();
       await DB.put(normLook({ ...l, image }));
       n++;
     }
     looksCache = null; imgUrls.clear();
     return n;
   }
   
   function openBackupSheet() {
     const last = localStorage.getItem('lookbook:lastBackup');
     const restoreInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'restore', tabindex: '-1' });
     const dlg = h('dialog', { class: 'sheet', 'aria-labelledby': 'sheet-title' },
       h('div', { class: 'tape', style: { background: '#F2B8C6', top: '-9px', left: '28px', transform: 'rotate(-4deg)' } }),
       h('div', { class: 'between', style: { alignItems: 'center' } },
         h('div', { class: 'row' },
           h('img', { src: 'icons/logo.svg', alt: '', style: { width: '40px', height: '40px' } }),
           h('h2', { id: 'sheet-title', style: { margin: 0, fontSize: '26px', fontWeight: 700 } }, 'look-book')),
         h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', html: ICON.close, onclick: () => dlg.close() })),
       h('div', { class: 'kicker', style: { marginTop: '16px' } }, 'Your lookbook lives on this phone'),
       h('p', { style: { margin: '6px 0 12px', lineHeight: 1.35 } },
         last ? `Last backup: ${new Date(+last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. ` : 'No backup yet. ',
         'Export a copy now and then, so a cleared browser can’t erase it. Import a backup to bring your looks onto this device.'),
       h('div', { class: 'two' },
         h('button', { class: 'btn small', type: 'button', onclick: async () => { await exportBackup(); dlg.close(); } }, 'Export backup'),
         h('label', { class: 'btn ghost small', for: 'restore', style: { cursor: 'pointer' } }, 'Import backup')),
       h('div', { class: 'hint', style: { marginTop: '10px', textAlign: 'center' } }, 'importing adds to what’s here. nothing gets deleted.'),
       restoreInput);
     restoreInput.addEventListener('change', async () => {
       const f = restoreInput.files && restoreInput.files[0];
       restoreInput.value = '';
       if (!f) return;
       try {
         const n = await importBackup(f);
         dlg.close();
         toast(`${n} look${n === 1 ? '' : 's'} restored`);
         route();
       } catch (e) { console.error(e); toast('that file didn’t look like a backup'); }
     });
     dlg.addEventListener('close', () => dlg.remove());
     dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
     document.body.append(dlg);
     dlg.showModal();
   }
   
   /* ---------- start ---------- */
   if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
   route();