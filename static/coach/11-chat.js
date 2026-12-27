"use strict";
/* ====== Coach IA : le petit rond en bas à droite ouvre un chat ======
   Les messages partent vers le PC (/api/coach), qui fait répondre Claude Code avec l'abonnement connecté sur le PC
   et les outils de lecture de FitTrack. Le coach n'enregistre rien : quand il propose d'ajouter des aliments, une carte
   s'affiche avec un bouton, et c'est toi qui valides. La conversation est gardée sur cet appareil. */
const CHAT_KEY = 'fittrack:coach-chat';
const chatLoad = () => { try { return JSON.parse(localStorage.getItem(CHAT_KEY) || 'null') || { session: '', msgs: [] }; } catch (e) { return { session: '', msgs: [] }; } };
// je garde les 60 derniers messages, et la vignette des 8 dernières photos seulement (place limitée sur le téléphone)
const chatSave = c => { try { const ms = c.msgs.slice(-60); let n = 0;
  const out = ms.slice().reverse().map(m => m.thumb && ++n > 8 ? (({ thumb, ...r }) => r)(m) : m).reverse();
  localStorage.setItem(CHAT_KEY, JSON.stringify({ session: c.session, msgs: out })); } catch (e) { } };

// le chat ne montre que du texte : tout bloc de code (fermé ou coupé), le `code` en ligne et les titres « # » sont retirés
const chatClean = t => String(t).replace(/```[\s\S]*?(```|$)/g, '').replace(/`([^`\n]*)`/g, '$1').replace(/`/g, '').replace(/^\s*#{1,6}\s+/gm, '').replace(/\n{3,}/g, '\n\n').trim();
// un peu de mise en forme : **gras**, listes « - », retours à la ligne (sans HTML venu de la réponse)
function chatText(t) {
  const box = h('div', { class: 'ch-tx' });
  let ul = null;
  for (const line of chatClean(t).split('\n')) {
    const li = line.match(/^\s*[-*•]\s+(.*)/), parts = (li ? li[1] : line).split(/\*\*(.+?)\*\*/g).map((x, i) => i % 2 ? h('b', {}, x) : x);
    if (li) { if (!ul) box.append(ul = h('ul')); ul.append(h('li', {}, ...parts)); continue; }
    ul = null; box.append(line.trim() ? h('p', {}, ...parts) : h('i', { class: 'ch-gap' }));
  }
  return box;
}
// les propositions du coach (blocs ```fittrack … ```, un ou plusieurs) → cartes à valider
const CHAT_ACTS = ['ajouter_aliments', 'noter_jour'];
function chatSplit(t) {
  const acts = [];
  for (const m of String(t).matchAll(/```[a-z]*\s*([\s\S]*?)```/gi)) {   // ```fittrack (ou ```json par erreur)
    let a = null; try { a = JSON.parse(m[1]); } catch (e) { }
    if (a && CHAT_ACTS.includes(a.action) && (a.action !== 'ajouter_aliments' || Array.isArray(a.aliments))) acts.push(a);
  }
  return { text: chatClean(t), actions: acts };
}
// valeurs d'un aliment proposé : depuis mes aliments si la clé est connue (calcul FitTrack), sinon celles du coach
function chatItem(x) {
  const lib = foodLib().map(l => l.item).find(i => i.key === x.cle), g = num(x.grammes), por = num(x.portions);
  if (lib && lib.per100 && (g || (por && num(lib.serving)))) { const gr = g || por * num(lib.serving);
    return { key: lib.key, name: lib.name, g: r1(gr), ...(por && !g ? { pq: por, pn: lib.servingName || 'portion' } : {}), ...Object.fromEntries(NK.map(k => [k, r1(scale(lib.per100, gr)[k])])) }; }
  if (lib && lib.per && por) return { key: lib.key, name: lib.name, portions: por, ...Object.fromEntries(NK.map(k => [k, r1((lib.per[k] || 0) * por)])) };
  // lu sur une étiquette (photo) : valeurs pour 100 g → FitTrack calcule la quantité, et peut le ranger dans « Mes aliments »
  const p = x.pour100g && typeof x.pour100g === 'object' ? x.pour100g : null, nm = String(x.nom || '').trim().slice(0, 80);
  if (p && g && nm && num(p.kcal) != null && num(p.kcal) >= 0 && num(p.kcal) <= 900) {
    const per100 = { kcal: r1(num(p.kcal)), P: num(p.proteines) ?? 0, C: num(p.glucides) ?? 0, L: num(p.lipides) ?? 0, F: num(p.fibres), salt: num(p.sel), sugar: num(p.sucres),
      sat: null, sodium: null, calcium: null, iron: null, vitc: null, potassium: null, magnesium: null };
    return { key: 'coach', name: nm, g: r1(g), ...Object.fromEntries(NK.map(k => [k, r1(scale(per100, g)[k])])), _new: { name: nm, brand: String(x.marque || '').trim().slice(0, 40), per100 } };
  }
  const v = { kcal: num(x.kcal), P: num(x.proteines), C: num(x.glucides), L: num(x.lipides), F: num(x.fibres), sugar: num(x.sucres), salt: num(x.sel) };
  if (!String(x.nom || '').trim() || v.kcal == null || v.kcal < 0 || v.kcal > 5000) return null;
  return { key: 'coach', name: String(x.nom).trim().slice(0, 80), ...(g ? { g: r1(g) } : {}), ...Object.fromEntries(NK.map(k => [k, r1(v[k] || 0)])) };
}
// marque une proposition comme faite dans la conversation gardée sur l'appareil
function chatDone(a) { a.done = true; const c = chatLoad();
  for (const m of c.msgs) for (const x of (m.actions || (m.action ? [m.action] : []))) if (x.id ? x.id === a.id : x.at === a.at) x.done = true;
  chatSave(c); }
function chatAction(a, done) { return a.action === 'noter_jour' ? chatDayCard(a, done) : chatFoodCard(a, done); }
// poids et/ou pas d'un jour : même enregistrement que l'accueil (pesée + pas de la ligne du jour)
function chatDayCard(a, done) {
  const kg = a.poids == null || a.poids === '' ? null : num(a.poids), st = a.pas == null || a.pas === '' ? null : Math.round(num(a.pas));
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') && a.date >= addDays(today(), -60) && a.date <= today()
    && (kg !== null || st !== null) && (kg === null || (kg >= 20 && kg <= 400)) && (st === null || (st >= 0 && st <= 200000));
  const x = ok ? dayData(a.date) : {}, row = (t, v, old) => h('div', { class: 'ch-act-r' }, h('span', {}, t, !done && old != null && String(old) !== String(v) ? h('small', {}, ` · avant ${old}`) : ''), h('b', { class: 'num' }, v));
  const card = h('div', { class: 'ch-act' },
    h('div', { class: 'ch-act-t' }, ok ? `Journée · ${a.date === today() ? 'aujourd’hui' : a.date === addDays(today(), -1) ? 'hier' : longDate(a.date)}` : 'Proposition illisible'),
    ...(ok ? [kg !== null ? row('Poids', fmt(kg, 2) + ' kg', x.kg != null ? fmt(x.kg, 2) + ' kg' : null) : '', st !== null ? row('Pas', fmt(st, 0), x.steps != null ? fmt(x.steps, 0) : null) : ''] : []));
  if (done) card.append(h('p', { class: 'ch-act-ok' }, '✓ Enregistré'));
  else if (ok) card.append(cta('Enregistrer', async () => {
    const k = kg ?? x.kg, s = st ?? x.steps;
    if (k !== null) await api('POST', '/api/weights', { date: a.date, kg: k, steps: s ?? '', why: x.why || undefined });
    if (st !== null) await setDay(a.date, { steps: st });
    await loadAll(); chatDone(a); msg([kg !== null ? `Pesée ${fmt(kg, 2)} kg` : '', st !== null ? `${fmt(st, 0)} pas` : ''].filter(Boolean).join(' · ') + ' enregistré' + (kg !== null && st !== null ? 's' : ''));
    card.replaceWith(chatAction(a, true)); if (tab !== 'coach') render(); }, 'sm'));
  return card;
}
function chatFoodCard(a, done) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') && a.date >= addDays(today(), -60) && a.date <= addDays(today(), 14) && MEALS.some(m => m[0] === a.repas);
  const items = (a.aliments || []).slice(0, 30).map(chatItem).filter(Boolean), tot = totals(items);
  const card = h('div', { class: 'ch-act' },
    h('div', { class: 'ch-act-t' }, ok ? `${mealName(a.repas)} · ${a.date === today() ? 'aujourd’hui' : a.date === addDays(today(), 1) ? 'demain' : longDate(a.date)}` : 'Proposition illisible'),
    ...items.map(e => h('div', { class: 'ch-act-r' }, h('span', {}, e.name, h('small', {}, e.pq ? ` · ${fmt(e.pq, 2)} ${plural(e.pq, e.pn)}` : e.portions ? ` · ${fmt(e.portions, 2)} portion${e.portions > 1 ? 's' : ''}` : e.g ? ` · ${fmt(e.g, 0)} g` : '')), h('b', { class: 'num' }, `${fmt(e.kcal, 0)} kcal`))),
    h('div', { class: 'ch-act-r tot' }, h('span', {}, `P ${fmt(tot.P, 0)} · G ${fmt(tot.C, 0)} · L ${fmt(tot.L, 0)}`), h('b', { class: 'num' }, `${fmt(tot.kcal, 0)} kcal`)));
  // nouvel aliment lu sur une photo : je propose de le garder dans « Mes aliments » (même nom déjà rangé : je le réutilise)
  const news = items.filter(e => e._new), mine = n => foodLib().map(l => l.item).find(i => i && i.mine && i.name.trim().toLowerCase() === n.toLowerCase());
  const keep = h('input', { type: 'checkbox', checked: true });
  if (!done && ok && news.length) card.append(h('label', { class: 'ch-keep' }, keep, h('span', {}, news.length > 1 ? 'Garder ces aliments dans Mes aliments' : `Garder « ${news[0].name} » dans Mes aliments`)));
  if (done) card.append(h('p', { class: 'ch-act-ok' }, '✓ Ajouté'));
  else if (ok && items.length) card.append(cta('Ajouter', async () => {
    for (const e of items) { if (!e._new) continue;
      if (keep.checked) { let it = mine(e._new.name);
        if (!it) { it = { key: 'my:' + uid(), name: e._new.name, brand: e._new.brand, img: '', mine: true, serving: null, per100: e._new.per100 };
          await putDoc('settings', 'foodlib:' + it.key, { item: it, n: 0, last: Date.now(), fav: false, hours: {} }); }
        e.key = it.key; }
      delete e._new; }
    const cur = foodDoc(a.date), hh = { pdj: 8, dej: 12, din: 19 }[a.repas];
    await saveFood(a.date, { ...cur, fast: false, entries: [...cur.entries, ...items.map(e => ({ id: uid(), h: hh, meal: a.repas, img: '', ...e }))] });
    await loadAll(); chatDone(a);
    msg(`${items.length} aliment${items.length > 1 ? 's' : ''} ajouté${items.length > 1 ? 's' : ''} · ${fmt(tot.kcal, 0)} kcal`); card.replaceWith(chatAction(a, true)); if (tab !== 'coach') render(); }, 'sm'));
  return card;
}


/* ---- état partagé : l'onglet Coach et la pastille montrent la même conversation ----
   La réponse attendue survit à un rafraîchissement de la page (synchro) : chaque vue affichée se redessine à la fin. */
const CHAT = { busy: false, draft: '', img: null, views: new Set() };
const chatRedraw = () => CHAT.views.forEach(v => document.body.contains(v.el) ? v.draw() : CHAT.views.delete(v));
async function chatSend(text, img) {
  const t = String(text || '').trim() || (img ? 'Voici une photo.' : ''); if (!t || CHAT.busy) return false;
  const c = chatLoad(); c.msgs.push({ role: 'me', text: t, at: Date.now(), ...(img ? { thumb: img.thumb } : {}) }); chatSave(c);
  CHAT.busy = true; chatRedraw();
  try {
    const r = await fetchT('/api/coach', { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify({ message: t, session: c.session, ...(img ? { image: img.full } : {}) }) }, 250000);
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Code d’appairage requis : va dans Profil → Synchro');
    if (!r.ok) throw new Error(j.error || 'Le coach ne répond pas');
    const at = Date.now(), sp = chatSplit(j.text), c2 = chatLoad();
    c2.session = j.session || c2.session;
    c2.msgs.push({ role: 'coach', text: sp.text, at, ...(sp.actions.length ? { actions: sp.actions.map((a, i) => ({ ...a, at, id: at + '-' + i })) } : {}) });
    chatSave(c2);
  } catch (e) {
    const c2 = chatLoad();
    c2.msgs.push({ role: 'coach', err: true, at: Date.now(), text: e.name === 'AbortError' ? 'Le coach a mis trop de temps à répondre.' : navigator.onLine === false || e instanceof TypeError ? 'Je n’arrive pas à joindre le PC : le coach tourne sur ton PC, il doit être allumé et sur le même Wi-Fi.' : e.message });
    chatSave(c2);
  }
  CHAT.busy = false; chatRedraw(); return true;
}

/* ---- photo jointe (étiquette, plat…) : réduite sur le téléphone avant l'envoi ----
   Grande image (1600 px, lisible pour une étiquette) envoyée au PC ; petite vignette gardée dans la conversation. */
function chatShrink(file, max, q) {
  return new Promise((ok, ko) => { const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
      cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(u); ok(cv.toDataURL('image/jpeg', q)); };
    im.onerror = () => { URL.revokeObjectURL(u); ko(new Error('Photo illisible')); }; im.src = u; });
}
function chatPhoto(onPick) {
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = file.files[0]; file.value = ''; if (!f) return;
    try { onPick({ full: await chatShrink(f, 1600, 0.85), thumb: await chatShrink(f, 320, 0.6) }); } catch (e) { msg('Je n’arrive pas à lire cette photo.'); } } });
  return h('span', { class: 'ch-att-w' }, file, h('button', { type: 'button', class: 'ch-att', 'aria-label': 'Joindre une photo', onclick: () => file.click() },
    SVG('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')));
}

/* ---- dictée : reconnaissance vocale du navigateur (Safari / Chrome), en français ----
   Le texte reconnu s'écrit dans la zone de saisie ; tu relis, puis tu envoies. */
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
function chatMic(inp, onText, onEnd) {
  const b = h('button', { type: 'button', class: 'ch-mic', 'aria-label': 'Dicter' }, SVG('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'));
  let rec = null;
  const stop = () => { if (rec) { try { rec.stop(); } catch (e) { } } };
  b.onclick = () => {
    if (rec) return stop();
    if (!SpeechRec) { inp.focus(); return msg('Dictée indisponible ici : touche le micro du clavier.'); }
    const base = inp.value.trim() ? inp.value.trim() + ' ' : '';
    rec = new SpeechRec(); rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = false;
    rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; onText(base + t.trim()); };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') msg('Autorise le micro pour FitTrack dans les réglages.'); else if (e.error !== 'no-speech' && e.error !== 'aborted') msg('La dictée n’a pas marché, réessaie.'); };
    rec.onend = () => { rec = null; b.classList.remove('on'); onEnd && onEnd(); };
    try { rec.start(); b.classList.add('on'); onEnd && onEnd(); } catch (e) { rec = null; msg('La dictée n’a pas pu démarrer.'); }
  };
  b.stop = stop;
  return b;
}

// la conversation : dans l'onglet (page) ou dans la fenêtre ouverte par la pastille (ov)
function chatView(ov) {
  const root = h('div', { class: 'f-in ch' + (ov ? '' : ' ch-tab') }), list = h('div', { class: 'ch-list' });
  const bubble = m => { const el = h('div', { class: 'ch-m ' + m.role }, m.thumb ? h('img', { class: 'ch-img', src: m.thumb, alt: 'Photo envoyée' }) : '', m.role === 'coach' ? chatText(m.text) : h('p', {}, m.text));
    for (const a of (m.actions || (m.action ? [m.action] : []))) el.append(chatAction(a, a.done));
    if (m.err) el.classList.add('err'); return el; };
  const scroll = () => requestAnimationFrame(() => { if (ov) ov.scrollTop = ov.scrollHeight; else window.scrollTo(0, document.documentElement.scrollHeight); });
  const v = { el: root, draw() { const c = chatLoad();
    list.replaceChildren(...(c.msgs.length ? c.msgs.map(bubble) : [h('div', { class: 'ch-hi' }, h('b', {}, 'Ton coach'),
      h('p', {}, 'Pose-moi une question sur ta nutrition, ton poids ou tes séances. Je lis tes données FitTrack, et je peux noter ton poids, tes pas ou tes repas : tu valides d’un bouton. Un aliment introuvable ? Envoie-moi la photo de son étiquette.'),
      h('div', { class: 'ch-sug' }, ['Fais le bilan de ma semaine', 'Il me reste combien pour aujourd’hui ?', 'Note mon poids et mes pas du jour', 'Prépare mon déjeuner de demain'].map(s => h('button', { type: 'button', onclick: () => { if (!s.startsWith('Note')) return send(s); inp.value = CHAT.draft = 'Note pour aujourd’hui : poids '; inp.focus(); } }, s))))]),
      ...(CHAT.busy ? [h('div', { class: 'ch-m coach typing' }, h('span'), h('span'), h('span'))] : []));
    send_.disabled = CHAT.busy; scroll(); } };
  const grow = () => { inp.style.height = 'auto'; inp.style.height = Math.min(120, inp.scrollHeight) + 'px'; };
  const inp = h('textarea', { rows: 1, 'aria-label': 'Message au coach', oninput: () => { CHAT.draft = inp.value; grow(); paintBtn(); },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } } });
  inp.value = CHAT.draft;
  const mic = chatMic(inp, t => { inp.value = CHAT.draft = t; grow(); }, () => paintBtn());
  // comme une messagerie : micro quand la zone est vide, flèche d'envoi dès qu'il y a du texte ou une photo (le micro reste pendant la dictée)
  const paintBtn = () => { const on = mic.classList.contains('on'), has = !!(inp.value.trim() || CHAT.img); mic.hidden = has && !on; send_.hidden = !has || on; };
  const send_ = h('button', { type: 'button', class: 'ch-send', 'aria-label': 'Envoyer', onclick: () => send() }, SVG('<path d="M5 12h13M13 6l6 6-6 6"/>'));
  // la photo choisie, montrée au-dessus de la saisie jusqu'à l'envoi
  const pv = h('div', { class: 'ch-pv', hidden: true });
  const paintPv = () => { pv.hidden = !CHAT.img; pv.replaceChildren(...(CHAT.img ? [h('img', { src: CHAT.img.thumb, alt: '' }),
    h('span', {}, 'Photo jointe · dis ce que tu veux en faire'), h('button', { type: 'button', 'aria-label': 'Retirer la photo', onclick: () => { CHAT.img = null; paintPv(); } }, '×')] : [])); paintBtn(); };
  const att = chatPhoto(p => { CHAT.img = p; paintPv(); inp.focus(); });
  async function send(text) {
    mic.stop(); const img = text == null ? CHAT.img : null, t = String(text ?? inp.value).trim(); if ((!t && !img) || CHAT.busy) return;
    inp.value = CHAT.draft = ''; CHAT.img = img ? null : CHAT.img; paintPv(); grow(); inp.blur(); await chatSend(t, img); paintBtn();
  }
  const fresh = h('button', { type: 'button', class: 'circ', 'aria-label': 'Nouvelle conversation', onclick: () => { const c = chatLoad(); if (c.msgs.length && !confirm('Commencer une nouvelle conversation ?')) return; chatSave({ session: '', msgs: [] }); chatRedraw(); } }, SVG('<path d="M12 5v14M5 12h14"/>'));
  root.append(h('div', { class: 'pg-bar ch-bar' }, ov ? circBtn('back', () => { mic.stop(); ov.close(); }, 'Fermer') : h('span', { class: 'circ-ph' }), h('div', { class: 'f-title' }, 'Coach'), fresh),
    list, h('div', { class: 'ch-in' }, pv, h('div', { class: 'ch-field' }, inp, att), mic, send_));
  CHAT.views.add(v); v.draw(); paintPv(); requestAnimationFrame(grow);
  return root;
}
function openChat() { const ov = overlay('flow ch-ov'); ov.append(chatView(ov)); }
const viewCoach = () => chatView(null);

// le petit rond, posé une fois sur la page (caché pendant une séance en plein écran et sur l'onglet Coach)
document.body.append(h('button', { type: 'button', id: 'ch-fab', 'aria-label': 'Coach', onclick: openChat },
  h('img', { src: '/icon.svg', alt: '' })));   // le logo de FitTrack
