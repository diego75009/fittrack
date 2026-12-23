"use strict";
/* ====== Coach IA : le petit rond en bas à droite ouvre un chat ======
   Les messages partent vers le PC (/api/coach), qui fait répondre Claude Code avec l'abonnement connecté sur le PC
   et les outils de lecture de FitTrack. Le coach n'enregistre rien : quand il propose d'ajouter des aliments, une carte
   s'affiche avec un bouton, et c'est toi qui valides. La conversation est gardée sur cet appareil. */
const CHAT_KEY = 'fittrack:coach-chat';
const chatLoad = () => { try { return JSON.parse(localStorage.getItem(CHAT_KEY) || 'null') || { session: '', msgs: [] }; } catch (e) { return { session: '', msgs: [] }; } };
const chatSave = c => { try { localStorage.setItem(CHAT_KEY, JSON.stringify({ session: c.session, msgs: c.msgs.slice(-60) })); } catch (e) { } };

// un peu de mise en forme : **gras**, listes « - », retours à la ligne (sans HTML venu de la réponse)
function chatText(t) {
  const box = h('div', { class: 'ch-tx' });
  let ul = null;
  for (const line of String(t).split('\n')) {
    const li = line.match(/^\s*[-*•]\s+(.*)/), parts = (li ? li[1] : line).split(/\*\*(.+?)\*\*/g).map((x, i) => i % 2 ? h('b', {}, x) : x);
    if (li) { if (!ul) box.append(ul = h('ul')); ul.append(h('li', {}, ...parts)); continue; }
    ul = null; box.append(line.trim() ? h('p', {}, ...parts) : h('i', { class: 'ch-gap' }));
  }
  return box;
}
// la proposition du coach (bloc ```fittrack … ```) → carte à valider
function chatSplit(t) {
  const m = String(t).match(/```fittrack\s*([\s\S]*?)```/);
  if (!m) return { text: t, action: null };
  let a = null; try { a = JSON.parse(m[1]); } catch (e) { }
  return { text: t.replace(m[0], '').trim(), action: a && a.action === 'ajouter_aliments' && Array.isArray(a.aliments) ? a : null };
}
// valeurs d'un aliment proposé : depuis mes aliments si la clé est connue (calcul FitTrack), sinon celles du coach
function chatItem(x) {
  const lib = foodLib().map(l => l.item).find(i => i.key === x.cle), g = num(x.grammes), por = num(x.portions);
  if (lib && lib.per100 && (g || (por && num(lib.serving)))) { const gr = g || por * num(lib.serving);
    return { key: lib.key, name: lib.name, g: r1(gr), ...(por && !g ? { pq: por, pn: lib.servingName || 'portion' } : {}), ...Object.fromEntries(NK.map(k => [k, r1(scale(lib.per100, gr)[k])])) }; }
  if (lib && lib.per && por) return { key: lib.key, name: lib.name, portions: por, ...Object.fromEntries(NK.map(k => [k, r1((lib.per[k] || 0) * por)])) };
  const v = { kcal: num(x.kcal), P: num(x.proteines), C: num(x.glucides), L: num(x.lipides), F: num(x.fibres), sugar: num(x.sucres), salt: num(x.sel) };
  if (!String(x.nom || '').trim() || v.kcal == null || v.kcal < 0 || v.kcal > 5000) return null;
  return { key: 'coach', name: String(x.nom).trim().slice(0, 80), ...(g ? { g: r1(g) } : {}), ...Object.fromEntries(NK.map(k => [k, r1(v[k] || 0)])) };
}
function chatAction(a, done) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') && a.date >= addDays(today(), -60) && a.date <= addDays(today(), 14) && MEALS.some(m => m[0] === a.repas);
  const items = (a.aliments || []).slice(0, 30).map(chatItem).filter(Boolean), tot = totals(items);
  const card = h('div', { class: 'ch-act' },
    h('div', { class: 'ch-act-t' }, ok ? `${mealName(a.repas)} · ${a.date === today() ? 'aujourd’hui' : a.date === addDays(today(), 1) ? 'demain' : longDate(a.date)}` : 'Proposition illisible'),
    ...items.map(e => h('div', { class: 'ch-act-r' }, h('span', {}, e.name, h('small', {}, e.pq ? ` · ${fmt(e.pq, 2)} ${plural(e.pq, e.pn)}` : e.portions ? ` · ${fmt(e.portions, 2)} portion${e.portions > 1 ? 's' : ''}` : e.g ? ` · ${fmt(e.g, 0)} g` : '')), h('b', { class: 'num' }, `${fmt(e.kcal, 0)} kcal`))),
    h('div', { class: 'ch-act-r tot' }, h('span', {}, `P ${fmt(tot.P, 0)} · G ${fmt(tot.C, 0)} · L ${fmt(tot.L, 0)}`), h('b', { class: 'num' }, `${fmt(tot.kcal, 0)} kcal`)));
  if (done) card.append(h('p', { class: 'ch-act-ok' }, '✓ Ajouté'));
  else if (ok && items.length) card.append(cta('Ajouter', async () => {
    const cur = foodDoc(a.date), hh = { pdj: 8, dej: 12, din: 19 }[a.repas];
    await saveFood(a.date, { ...cur, fast: false, entries: [...cur.entries, ...items.map(e => ({ id: uid(), h: hh, meal: a.repas, img: '', ...e }))] });
    a.done = true; const c = chatLoad(); const m = c.msgs.find(x => x.action && x.at === a.at); if (m) { m.action.done = true; chatSave(c); }
    msg(`${items.length} aliment${items.length > 1 ? 's' : ''} ajouté${items.length > 1 ? 's' : ''} · ${fmt(tot.kcal, 0)} kcal`); card.replaceWith(chatAction(a, true)); render(); }, 'sm'));
  return card;
}

function openChat() {
  const ov = overlay('flow ch-ov'), c = chatLoad(), list = h('div', { class: 'ch-list' });
  let busy = false;
  const bubble = m => { const el = h('div', { class: 'ch-m ' + m.role }, m.role === 'coach' ? chatText(m.text) : h('p', {}, m.text));
    if (m.action) el.append(chatAction(m.action, m.action.done)); if (m.err) el.classList.add('err'); return el; };
  const scroll = () => requestAnimationFrame(() => { ov.scrollTop = ov.scrollHeight; });
  const draw = () => { list.replaceChildren(...(c.msgs.length ? c.msgs.map(bubble) : [h('div', { class: 'ch-hi' }, h('b', {}, 'Ton coach'),
    h('p', {}, 'Pose-moi une question sur ta nutrition, ton poids ou tes séances. Je lis tes données FitTrack.'),
    h('div', { class: 'ch-sug' }, ['Fais le bilan de ma semaine', 'Il me reste combien pour aujourd’hui ?', 'Prépare mon déjeuner de demain', 'Compare mes dernières séances'].map(s => h('button', { type: 'button', onclick: () => send(s) }, s))))]),
    ...(busy ? [h('div', { class: 'ch-m coach typing' }, h('span'), h('span'), h('span'))] : [])); scroll(); };
  const inp = h('textarea', { rows: 1, placeholder: 'Écris au coach…', oninput: () => { inp.style.height = 'auto'; inp.style.height = Math.min(120, inp.scrollHeight) + 'px'; },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } } });
  async function send(text) {
    const t = String(text ?? inp.value).trim(); if (!t || busy) return;
    inp.value = ''; inp.style.height = 'auto';
    c.msgs.push({ role: 'me', text: t, at: Date.now() }); busy = true; chatSave(c); draw();
    try {
      const r = await fetchT('/api/coach', { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify({ message: t, session: c.session }) }, 250000);
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) throw new Error('Code d’appairage requis : va dans Profil → Synchro');
      if (!r.ok) throw new Error(j.error || 'Le coach ne répond pas');
      c.session = j.session || c.session; const at = Date.now(), sp = chatSplit(j.text);
      c.msgs.push({ role: 'coach', text: sp.text, at, ...(sp.action ? { action: { ...sp.action, at } } : {}) });
    } catch (e) {
      c.msgs.push({ role: 'coach', err: true, at: Date.now(), text: e.name === 'AbortError' ? 'Le coach a mis trop de temps à répondre.' : navigator.onLine === false || e instanceof TypeError ? 'Je n’arrive pas à joindre le PC : le coach tourne sur ton PC, il doit être allumé et sur le même Wi-Fi.' : e.message });
    }
    busy = false; chatSave(c); draw();
  }
  ov.append(h('div', { class: 'f-in ch' },
    h('div', { class: 'pg-bar ch-bar' }, circBtn('back', () => ov.close(), 'Fermer'), h('div', { class: 'f-title' }, 'Coach'),
      h('button', { type: 'button', class: 'circ', 'aria-label': 'Nouvelle conversation', onclick: () => { if (c.msgs.length && !confirm('Commencer une nouvelle conversation ?')) return; c.session = ''; c.msgs = []; chatSave(c); draw(); } }, SVG('<path d="M12 5v14M5 12h14"/>'))),
    list,
    h('div', { class: 'ch-in' }, inp, h('button', { type: 'button', class: 'ch-send', 'aria-label': 'Envoyer', onclick: () => send() }, SVG('<path d="M5 12h13M13 6l6 6-6 6"/>')))));
  draw();
}

// le petit rond, posé une fois sur la page (caché pendant une séance en plein écran)
document.body.append(h('button', { type: 'button', id: 'ch-fab', 'aria-label': 'Coach', onclick: openChat },
  SVG('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>')));
