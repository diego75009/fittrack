"use strict";
/* ====== Nutrition : journal des repas, Open Food Facts, recettes ======
   Rien n'est obligatoire : sans repas noté, je compte toujours que tu as mangé ton objectif.
   Dès qu'un repas est noté (ou un jeûne), c'est ton vrai total qui compte. */
const NUT = [['kcal', 'Énergie', 'kcal'], ['P', 'Protéines', 'g'], ['C', 'Glucides', 'g'], ['L', 'Lipides', 'g'], ['F', 'Fibres', 'g'], ['salt', 'Sel', 'g'], ['sugar', 'Sucres', 'g'], ['sat', 'Acides gras saturés', 'g'], ['sodium', 'Sodium', 'mg'], ['calcium', 'Calcium', 'mg'], ['iron', 'Fer', 'mg'], ['vitc', 'Vitamine C', 'mg'], ['potassium', 'Potassium', 'mg'], ['magnesium', 'Magnésium', 'mg']];
const NK = NUT.map(x => x[0]);
// une couleur par carte (charte : bordure dégradée)
const NCOL = ['c-teal', 'c-gold', 'c-orange', 'c-rose', 'c-green', 'c-cream'];
const colOf = key => NCOL[[...String(key)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % NCOL.length];
// les repas de la journée ; un aliment noté avant cette fonction est rangé selon son heure
const MEALS = [['pdj', 'Petit-déjeuner'], ['dej', 'Déjeuner'], ['din', 'Dîner']];
const mealByHour = hr => hr == null ? 'din' : hr < 11 ? 'pdj' : hr < 16 ? 'dej' : 'din';
const mealOf = e => MEALS.some(m => m[0] === e.meal) ? e.meal : mealByHour(e.h);
const mealName = m => (MEALS.find(x => x[0] === m) || MEALS[2])[1];
const foodDoc = d => { const x = D.settings.get('food:' + d); return x && !x.deleted ? { entries: [], ...x.data } : { entries: [] }; };
const saveFood = (d, f) => putDoc('settings', 'food:' + d, f);
const r1 = x => Math.round(x * 10) / 10;
const totals = es => Object.fromEntries(NK.map(k => [k, es.reduce((s, e) => s + (num(e[k]) || 0), 0)]));
const _dayData = dayData;
dayData = d => { const x = _dayData(d), f = foodDoc(d); if (f.fast) x.kcal = 0; else if (f.entries.length) x.kcal = Math.round(totals(f.entries).kcal); return x; };
function nutriTargets(d) {
  const p = coach(), k = dayTarget(d) || kcalOf(p) || num(nutriProfile().base) || 2000, m = macrosOf(p) || { P: Math.round(k * .2 / 4), L: Math.round(k * .3 / 9) };
  return { kcal: k, P: m.P, L: m.L, C: Math.max(0, Math.round((k - 4 * m.P - 9 * m.L) / 4)), F: Math.round(15 * k / 1000) };
}
// mes aliments déjà utilisés (pour Fréquents, Récents, Favoris, et hors ligne)
const foodLib = () => live('settings').filter(d => d.key.startsWith('foodlib:')).map(d => ({ key: d.key.slice(8), ...d.data }));
const recipes = () => live('settings').filter(d => d.key.startsWith('recipe:')).map(d => ({ id: d.key.slice(7), ...d.data })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
function remember(item, hour) {
  const k = 'foodlib:' + item.key, cur = D.settings.get(k), o = cur && !cur.deleted ? cur.data : {};
  const hours = { ...(o.hours || {}) }; hours[hour] = (hours[hour] || 0) + 1;
  return ['settings', k, { item: { ...item, img: item.img || o.item?.img }, n: (o.n || 0) + 1, last: Date.now(), fav: !!o.fav, hours }];
}
const byPortion = item => !!(item && item.per && !item.per100);
// valeurs d'un ingrédient de recette : en grammes (per100) ou en portions (aliment à la portion)
const ingVals = i => i.per ? Object.fromEntries(NK.map(k => [k, (i.per[k] || 0) * (i.portions || 1)])) : scale(i.per100, i.g);
const recipePer = r => { const t = totals(r.items.map(ingVals)), n = Math.max(1, num(r.portions) || 1); return Object.fromEntries(NK.map(k => [k, t[k] / n])); };
function scale(per, g) { return Object.fromEntries(NK.map(k => [k, per && per[k] != null ? per[k] * g / 100 : 0])); }
// Open Food Facts : recherche et code-barres (gratuit, sans compte)
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,product_name_fr,brands,nutriments,serving_quantity,serving_size,image_small_url,quantity';
// la portion d'Open Food Facts : « 2 eggs (105 g) » → 1 œuf = 52,5 g ; « 1 pot (125 g) » → pot de 125 g
const UNIT_FR = { egg: 'œuf', eggs: 'œuf', oeuf: 'œuf', oeufs: 'œuf', œufs: 'œuf', piece: 'pièce', pieces: 'pièce', pièces: 'pièce', slice: 'tranche', slices: 'tranche', tranches: 'tranche', biscuit: 'biscuit', biscuits: 'biscuit', bar: 'barre', bars: 'barre', barres: 'barre', cookie: 'biscuit', cookies: 'biscuit', pots: 'pot', cup: 'tasse', can: 'canette' };
function parseServing(txt, q) {
  q = num(q) || null; const t = String(txt || '').trim().toLowerCase(), m = t.match(/^(\d+(?:[.,]\d+)?)?\s*([a-zà-ÿœ][a-zà-ÿœ' -]{0,20}?)\s*\(/);
  if (!q) { const g = t.match(/(\d+(?:[.,]\d+)?)\s*g\b/); q = g ? num(g[1]) : null; }
  if (!q) return { serving: null };
  if (!m) return { serving: q };
  const n = num(m[1]) || 1, w = m[2].trim().split(' ')[0], name = UNIT_FR[w] || (/^(portion|serving|servings|g)$/.test(w) ? null : w.replace(/s$/, ''));
  return { serving: Math.round(q / n * 10) / 10, ...(name ? { servingName: name } : {}) };
}
// quand le produit ne dit rien : portion habituelle de quelques aliments qu'on compte à l'unité (estimation, modifiable)
const PORTION_GUESS = [[/^\s*(\d+\s*)?((gros|moyens?|petits?|large( size)?)\s+)?((œ|oe)ufs?|eggs?)(\s|$|,)/i, 55, 'œuf']];
// valeurs douteuses : les calories ne collent pas avec les macros (4 kcal/g protéines et glucides, 9 kcal/g lipides)
const doubtful = per => { if (!per || per.kcal == null || per.P == null || per.C == null || per.L == null) return false;
  const k = 4 * per.P + 4 * per.C + 9 * per.L; return Math.abs(per.kcal - k) > Math.max(60, .35 * Math.max(per.kcal, k)); };
const plural = (n, w) => n > 1 && !/[sx]$/.test(w) ? w + 's' : w;
function offItem(p) {
  const n = p.nutriments || {}, v = k => (n[k] === undefined || n[k] === '' ? null : num(n[k]));
  const kcal = v('energy-kcal_100g') ?? (v('energy_100g') != null ? v('energy_100g') / 4.184 : null);
  return { key: 'off:' + p.code, name: (p.product_name_fr || p.product_name || 'Produit sans nom').trim(), brand: (p.brands || '').split(',')[0].trim(), img: p.image_small_url || '', ...parseServing(p.serving_size, p.serving_quantity),
    per100: { kcal, P: v('proteins_100g'), C: v('carbohydrates_100g'), L: v('fat_100g'), F: v('fiber_100g'), salt: v('salt_100g'), sugar: v('sugars_100g'), sat: v('saturated-fat_100g'),
      sodium: v('sodium_100g') != null ? v('sodium_100g') * 1000 : null, calcium: v('calcium_100g') != null ? v('calcium_100g') * 1000 : null, iron: v('iron_100g') != null ? v('iron_100g') * 1000 : null,
      vitc: v('vitamin-c_100g') != null ? v('vitamin-c_100g') * 1000 : null, potassium: v('potassium_100g') != null ? v('potassium_100g') * 1000 : null, magnesium: v('magnesium_100g') != null ? v('magnesium_100g') * 1000 : null } };
}
async function offSearch(q) {
  // moteur de recherche d'Open Food Facts (l'ancien search.pl demande désormais un compte)
  const u = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=30&langs=fr&fields=${OFF_FIELDS}`;
  const r = await fetchT(u, {}, 15000); if (!r.ok) throw new Error('Open Food Facts ne répond pas');
  return ((await r.json()).hits || []).map(p => offItem({ ...p, brands: Array.isArray(p.brands) ? p.brands.map(b => String(b).replace(/^[a-z]{2}:/, '')).join(',') : p.brands })).filter(x => x.per100.kcal != null);
}
async function offBarcode(code) {
  const r = await fetchT(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`, {}, 15000); if (!r.ok) throw new Error('Produit introuvable');
  const j = await r.json(); if (!j.product) throw new Error('Produit introuvable'); return offItem({ ...j.product, code });
}

/* ---- petits éléments ---- */
const macroBar = x => h('div', { class: 'mb3' }, h('span', { class: 'p' }, fmt(x.P || 0, 0)), h('span', { class: 'c' }, fmt(x.C || 0, 0)), h('span', { class: 'l' }, fmt(x.L || 0, 0)));
const emptyState = (icon, title, text) => h('div', { class: 'nu-empty' }, SVG(icon), h('b', {}, title), h('p', {}, text));
const IC = { book: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 6v14"/>', bars: '<rect x="4" y="12" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="12" rx="1"/><rect x="16" y="4" width="4" height="16" rx="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  scan: '<path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3"/><path d="M8 9v6M11 9v6M14 9v6M17 9v6"/>', bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>', shelf: '<rect x="3" y="4" width="4" height="16" rx="1"/><rect x="9" y="4" width="4" height="16" rx="1"/><path d="M15.5 5l3.5-1 2 15-3.5 1z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>', moon: '<path d="M20 15A8 8 0 1 1 9 4a6 6 0 0 0 11 11z"/>', plus: '<path d="M12 5v14M5 12h14"/>' };

/* ====== scan du code-barres par la caméra (ZXing, licence MIT, chargé seulement au besoin) ====== */
function loadZXing() {
  if (window.ZXingBrowser) return Promise.resolve();
  return new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = '/zxing-browser.min.js'; sc.onload = ok; sc.onerror = () => ko(new Error('Lecteur de code-barres introuvable')); document.head.append(sc); });
}
async function scanBarcode(onCode, onType) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg('La caméra n’est disponible qu’en HTTPS : tape le code'); return onType(); }
  const video = h('video', { class: 'sc-v', playsinline: true, muted: true, autoplay: true });
  let controls = null, done = false;
  const close = () => { done = true; try { controls && controls.stop(); } catch (e) { } ov.remove(); document.body.classList.remove('lock'); };
  const ov = h('div', { class: 'scan-ov' }, video, h('div', { class: 'sc-frame' }, h('i')),
    h('div', { class: 'sc-top' }, circBtn('close', close, 'Fermer'), h('div', { class: 'f-title' }, 'Code-barres'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'sc-bot' }, h('p', {}, 'Place le code-barres dans le cadre.'), cta('Taper le code', () => { close(); onType(); }, 'ghost')));
  document.body.append(ov); document.body.classList.add('lock');
  try {
    await loadZXing(); if (done) return;
    const reader = new ZXingBrowser.BrowserMultiFormatReader();
    controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } }, video, res => {
      if (!res || done) return; const code = String(res.getText()).replace(/\D/g, '');
      if (code.length < 8) return;
      try { navigator.vibrate && navigator.vibrate(80); } catch (e) { }
      close(); onCode(code);
    });
    if (done) controls.stop();
  } catch (e) {
    if (done) return; close();
    msg(e && e.name === 'NotAllowedError' ? 'Caméra refusée : autorise-la dans les réglages du navigateur, ou tape le code' : (e.message || 'Caméra indisponible') + ' : tape le code');
    onType();
  }
}

/* ====== page Nutrition ====== */
let nutriDay = null;
function viewNutri() {
  const d = nutriDay || today(), isToday = d === today(), f = foodDoc(d), t = totals(f.entries), tg = nutriTargets(d), w = h('div', { class: 'nu' });
  // jusqu'à 14 jours à l'avance : pour prévoir ses repas (l'accueil, lui, s'arrête à aujourd'hui)
  const maxD = addDays(today(), 14), future = d > today();
  const go = n => { const nd = addDays(d, n); if (nd > maxD) return; nutriDay = nd === today() ? null : nd; render(); };
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => {}, ''), h('div', { class: 'f-title' }, 'Nutrition'),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Mes sources', onclick: openSources }, SVG(I.info)), h('button', { type: 'button', 'aria-label': 'Ajouter', onclick: () => addMeal(d) }, SVG(IC.plus)))));
  const lib = w.querySelector('.pg-bar .circ'); lib.replaceChildren(SVG(IC.shelf)); lib.setAttribute('aria-label', 'Mes recettes'); lib.onclick = () => recipesView();
  w.append(h('div', { class: 'dnav' }, circBtn('back', () => go(-1), 'Jour précédent'), h('div', { class: 'dlabel' }, isToday ? 'Aujourd’hui' : d === addDays(today(), 1) ? 'Demain' : d === addDays(today(), -1) ? 'Hier' : longDate(d)),
    h('button', { type: 'button', class: 'circ', disabled: d >= maxD, onclick: () => go(1), 'aria-label': 'Jour suivant' }, SVG(I.chev))));
  if (future) w.append(h('p', { class: 'mp-say sm' }, 'Repas ', h('em', { class: 'teal' }, 'prévus'), ' : ils comptent pour ce jour-là, sans rien refaire le moment venu.'));
  // le total du jour : bloc classique, sans dégradé
  // toucher le total ouvre le détail des nutriments (micronutriments compris)
  const sum = daySum(t, tg, 'nu-tap'); sum.onclick = () => microView(d); sum.querySelector('.ns-k').append(SVG(I.chev, 'nu-tap-ch')); w.append(sum);
  if (paused(d)) w.append(h('p', { class: 'mp-say sm' }, 'Diet Break : ', h('em', { class: 'teal' }, 'pas d’objectif'), ' ce jour-là. Note seulement si tu en as envie.'));
  if (f.fast) w.append(h('p', { class: 'mp-say sm' }, 'Jour de jeûne. ', h('em', { class: 'teal' }, '0 kcal'), ' compté pour ce jour.'));
  else if (!f.entries.length) w.append(h('p', { class: 'mp-say sm' }, isToday ? `Rien de noté aujourd’hui. ${streakInfo().done ? 'Ta série est validée pour aujourd’hui.' : 'Ta série tient jusqu’à minuit.'}` : future ? 'Rien de prévu pour l’instant : touche + sur un repas pour le préparer.' : 'Rien de noté ce jour-là.'));
  // le journal par repas : petit-déjeuner, déjeuner, dîner (avec le total de chacun et un + pour y ajouter)
  if (!f.fast) MEALS.forEach(([m, label]) => {
    const es = f.entries.filter(e => mealOf(e) === m), kc = totals(es).kcal;
    w.append(h('div', { class: 'nu-msec' }, h('b', {}, label), h('span', { class: 'num' }, es.length ? `${fmt(kc, 0)} kcal` : ''),
      h('button', { type: 'button', class: 'nu-madd', 'aria-label': 'Ajouter au ' + label.toLowerCase(), onclick: () => addMeal(d, null, null, m) }, SVG(IC.plus))));
    if (!es.length) w.append(h('button', { type: 'button', class: 'nu-mempty', onclick: () => addMeal(d, null, null, m) }, 'Rien de noté · toucher pour ajouter'));
    es.forEach(e => w.append(h('button', { type: 'button', class: 'nu-e nu-card gb ' + NCOL[f.entries.indexOf(e) % NCOL.length], onclick: () => editEntry(d, e) },
      h('div', { class: 'lib-tx' }, h('b', {}, e.name), h('small', {}, e.portions ? `${fmt(e.portions, 2)} portion${e.portions > 1 ? 's' : ''}` : e.pq ? `${fmt(e.pq, 2)} ${plural(e.pq, e.pn)} · ${fmt(e.g, 0)} g` : e.g ? `${fmt(e.g, 0)} g` : 'saisie rapide')),
      h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(e.kcal, 0)), h('small', {}, 'kcal'), macroBar(e)))));
  });
  w.append(cta('+ Ajouter un repas', () => addMeal(d), 'ghost gb c-teal'),
    cta('Reprendre une journée', () => copyDay(d), 'ghost gb c-gold'),
    cta(f.fast ? 'Annuler le jeûne' : 'Jour de jeûne', () => { if (!f.fast && f.entries.length && !confirm('Marquer ce jour en jeûne ? Les repas notés restent, mais le jour compte 0 kcal.')) return; saveFood(d, { ...f, fast: !f.fast }).then(render); }, 'ghost gb c-orange'));
  return w;
}
function copyDay(d) {
  const days = []; for (let i = 1; i <= 30; i++) { const x = addDays(d, -i), f = foodDoc(x); if (f.entries.length) days.push([x, f]); }
  if (!days.length) return msg('Aucune journée notée sur les 30 derniers jours');
  actions('Reprendre une journée', days.slice(0, 12).map(([x, f]) => [`${longDate(x)} · ${fmt(totals(f.entries).kcal, 0)} kcal`, () => {
    const cur = foodDoc(d); saveFood(d, { ...cur, fast: false, entries: [...cur.entries, ...f.entries.map(e => ({ ...e, id: uid() }))] }).then(render).then(() => msg('Journée reprise'));
  }]));
}
function editEntry(d, e) {
  const f = foodDoc(d), upd = patch => saveFood(d, { ...f, entries: f.entries.map(x => x.id === e.id ? { ...x, ...patch } : x) }).then(render);
  const rescale = k => { const r = k / (e.portions || e.g); return Object.fromEntries(NK.map(n => [n, (num(e[n]) || 0) * r])); };
  actions(e.name, [
    ...(e.portions || e.g ? [[e.portions ? 'Changer les portions' : 'Changer la quantité', () => {
      const lib = D.settings.get('foodlib:' + e.key), it = lib && !lib.deleted ? lib.data.item : null;
      const per = Object.fromEntries(NK.map(n => [n, (num(e[n]) || 0) / (e.portions || e.g) * (e.portions ? 1 : 100)]));
      foodPage({ key: e.key, name: e.name, brand: it?.brand || '', serving: it?.serving || (e.pq ? e.g / e.pq : null), servingName: it?.servingName || e.pn, ...(e.portions ? { per } : { per100: per }) },
        { isRecipe: !!e.portions, qty: e.portions || e.g, d, minus: e, label: 'Enregistrer', onSave: (v, ex) => v && upd({ ...rescale(v), ...(e.portions ? { portions: v } : { g: v, pq: ex && ex.pq || null, pn: ex && ex.pn || null }) }) });
    }]] : []),
    ['Déplacer vers un autre repas', () => actions('Déplacer vers…', MEALS.filter(m => m[0] !== mealOf(e)).map(([m, t]) => [t, () => upd({ meal: m })]))],
    ['Supprimer', () => saveFood(d, { ...f, entries: f.entries.filter(x => x.id !== e.id) }).then(render), 'danger']]);
}

/* ====== ajouter un repas ====== */
// pick(item, grams|portions) : sert aussi à remplir une recette
function addMeal(d, hour, pick, meal) {
  const ov = overlay('flow nu-addov'); let tab = pick ? 1 : 0, q = '', res = null, busy = false, hh = hour ?? new Date().getHours();
  const ml = meal || mealByHour(hh);
  const log = async (item, qty, isRecipe, ex = {}) => {
    const vals = isRecipe ? Object.fromEntries(NK.map(k => [k, (item.per[k] || 0) * qty])) : scale(item.per100, qty);
    if (pick) { ov.close(); return pick(item, qty); }
    const cur = foodDoc(d), e = { id: uid(), h: hh, meal: ml, key: item.key, name: item.name, img: item.img || '', ...(isRecipe ? { portions: qty } : { g: qty }), ...(ex.pq ? { pq: ex.pq, pn: ex.pn } : {}), ...Object.fromEntries(NK.map(k => [k, r1(vals[k])])) };
    await putDocs([['settings', 'food:' + d, { ...cur, fast: false, entries: [...cur.entries, e] }], ...(String(item.key).startsWith('recipe:') ? [] : [remember(item, hh)])]);
    msg(`${item.name} ajouté · ${fmt(vals.kcal, 0)} kcal`); draw();
  };
  // la fiche de l'aliment : quantité à la molette, calories et journée qui bougent en direct
  const askQty = (item, isRecipe) => { isRecipe = isRecipe || byPortion(item); return foodPage(item, { isRecipe, d: pick ? null : d, label: pick ? 'Ajouter à la recette' : 'Ajouter',
    fav: String(item.key).startsWith('recipe:') || pick ? null : { on: () => isFav(item), toggle: () => toggleFav(item) }, onSave: (v, ex) => v && log(item, v, isRecipe, ex) }); };
  const toggleFav = item => { const k = 'foodlib:' + item.key, c = D.settings.get(k), o = c && !c.deleted ? c.data : { item, n: 0, last: Date.now(), hours: {} }; putDoc('settings', k, { ...o, fav: !o.fav }).then(draw); };
  const isFav = item => { const c = D.settings.get('foodlib:' + item.key); return !!(c && !c.deleted && c.data.fav); };
  const row = (item, isRecipe) => {
    const isRec = isRecipe; isRecipe = isRecipe || byPortion(item);
    const per = isRecipe ? item.per : item.per100;
    return h('div', { class: 'nu-it gb ' + (isRecipe ? 'c-gold rec' : colOf(item.key)) },
      h('button', { type: 'button', class: 'nu-it-m', onclick: () => askQty(item, isRecipe) },
        h('div', { class: 'lib-tx' }, h('b', {}, item.name), h('small', {}, isRec ? `${item.portions} portion${item.portions > 1 ? 's' : ''}` : item.brand || '', !isRec && doubtful(per) ? h('em', { class: 'nu-doubt' }, ' · valeurs douteuses') : '')),
        h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(per.kcal, 0)), h('small', {}, isRecipe ? 'kcal / portion' : 'kcal / 100 g'), macroBar(per))),
      isRec ? '' : h('button', { type: 'button', class: 'nu-fav' + (isFav(item) ? ' on' : ''), 'aria-label': 'Favori', onclick: () => toggleFav(item) }, SVG(IC.star)),
      h('button', { type: 'button', class: 'nu-add', 'aria-label': 'Ajouter', onclick: () => isRec ? log(item, 1, true) : askQty(item) }, SVG(IC.plus)));
  };
  // recherche en direct : je cherche quand tu fais une pause dans la frappe (450 ms), pas à chaque lettre ;
  // tes aliments déjà utilisés s'affichent tout de suite, Open Food Facts complète ensuite
  let seq = 0, tmr = null;
  const localHits = t => foodLib().map(x => x.item).filter(x => x.name.toLowerCase().includes(t));
  const runSearch = async v => { clearTimeout(tmr); q = v.trim(); const my = ++seq;
    if (!q) { res = null; busy = false; return draw(); }
    const local = localHits(q.toLowerCase()); busy = true; if (res === null || !res.length) res = local; draw();
    try { const r = await offSearch(q); if (my !== seq) return; res = [...local, ...r.filter(x => !local.some(l => l.key === x.key))]; }
    catch (e) { if (my !== seq) return; res = local; msg(navigator.onLine === false ? 'Hors ligne : seulement tes aliments déjà utilisés' : e.message); }
    busy = false; draw(); };
  const onType = v => { clearTimeout(tmr); const t = v.trim();
    if (!t) return runSearch('');
    if (t.length < 2) return;
    tmr = setTimeout(() => runSearch(v), 450); };
  const typeCode = () => sheet('Code-barres', '', '', async v => {
    const code = String(v || '').replace(/\D/g, ''); if (code.length < 8) return msg('Code-barres invalide');
    byCode(code); }, { text: true, ph: 'Les chiffres sous le code-barres', hint: 'Tape les chiffres écrits sous le code-barres du produit.' });
  const created = item => { draw(); askQty(item); };
  const byCode = async code => {
    const mine = foodLib().map(x => x.item).find(x => x.code === code); if (mine) return askQty(mine);
    try { askQty(await offBarcode(code)); }
    catch (e) { actions(`Produit introuvable (${code})`, [['Créer cet aliment', () => createFood({ code }, created)]]); } };
  const scan = () => scanBarcode(byCode, typeCode);
  const sIn = h('input', { type: 'search', placeholder: 'Chercher', enterkeyhint: 'search', oninput: e => onType(e.target.value),
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); sIn.blur(); runSearch(sIn.value); } } });
  const bar = h('div', { class: 'nu-bar' }, h('label', { class: 'nu-s' }, SVG(IC.search), sIn),
    h('button', { type: 'button', class: 'nu-b nu-scan', 'aria-label': 'Code-barres', onclick: scan }, SVG(IC.scan)),
    h('button', { type: 'button', class: 'nu-b', 'aria-label': 'Saisie rapide', onclick: () => quickAdd(d, hh, ml, pick ? (item, g) => { ov.close(); pick(item, g); } : null, () => draw()) }, SVG(IC.bolt)));
  const top = h('div', { class: 'nu-top' });
  ov.append(h('div', { class: 'f-in' }, top, bar));
  function draw() {
    const fl = foodLib(), body = h('div', { class: 'nu-list' });
    if (res !== null || busy) {
      body.append(h('div', { class: 'fo-k row-k' }, h('span', {}, busy ? 'Je cherche…' : `Résultats pour « ${q} »`), h('button', { type: 'button', class: 'lnk', onclick: () => { clearTimeout(tmr); seq++; res = null; q = ''; busy = false; sIn.value = ''; draw(); } }, 'Fermer')));
      if (!busy && !(res || []).length) body.append(emptyState(IC.search, 'Rien trouvé', 'Essaie un autre mot, ou crée ton aliment avec les valeurs de l’étiquette.'));
      (res || []).forEach(x => body.append(row(x)));
      if (!busy) body.append(h('button', { type: 'button', class: 'nu-dash', onclick: () => createFood({ name: q }, created) }, `+ Créer « ${q} »`));
    } else if (tab === 3) {
      body.append(h('button', { type: 'button', class: 'nu-dash', onclick: () => recipeEditor(null, () => draw()) }, '+ Créer une recette'));
      const rs = recipes(); if (!rs.length) body.append(emptyState(IC.book, 'Aucune recette', 'Je rangerai tes recettes ici, de A à Z.'));
      rs.forEach(r => body.append(row({ key: 'recipe:' + r.id, name: r.name, portions: r.portions, per: recipePer(r), img: r.img || '' }, true)));
    } else {
      const list = tab === 0 ? fl.filter(x => x.n > 1).sort((a, b) => ((b.hours || {})[hh] || 0) - ((a.hours || {})[hh] || 0) || b.n - a.n)
        : tab === 1 ? fl.slice().sort((a, b) => b.last - a.last) : fl.filter(x => x.fav).sort((a, b) => a.item.name.localeCompare(b.item.name, 'fr'));
      if (!list.length) body.append(tab === 0 ? emptyState(IC.bars, 'Rien de fréquent', 'Ce que tu notes souvent reviendra ici, rangé pour chaque moment de la journée.')
        : tab === 1 ? emptyState(IC.clock, 'Rien de récent', 'Les aliments que tu notes apparaîtront ici.') : emptyState(IC.star, 'Aucun favori', 'Touche l’étoile d’un aliment pour le retrouver ici.'));
      list.slice(0, 40).forEach(x => body.append(row(x.item)));
    }
    top.replaceChildren(
      h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'),
        h('div', { class: 'f-title' }, pick ? 'Ingrédient' : mealName(ml)),
        circBtn('chev', () => { ov.close(); render(); }, 'Terminé')),
      pick ? '' : h('div', { class: 'ctabs' }, ['Fréquents', 'Récents', 'Favoris', 'Mes recettes'].map((t, k) => h('button', { type: 'button', class: k === tab ? 'on' : '', onclick: () => { tab = k; clearTimeout(tmr); seq++; res = null; q = ''; busy = false; sIn.value = ''; draw(); } }, t))),
      body);
    const done = ov.querySelector('.pg-bar > .circ:last-child'); done.replaceChildren(SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'));
  }
  draw();
}
// saisie rapide : des calories (et macros si tu les connais), sans chercher d'aliment
function quickAdd(d, hh, ml, pick, onDone) {
  const ov = overlay('flow'), v = { name: '', kcal: '', P: '', C: '', L: '', F: '', salt: '', sugar: '' }, extra = ['F', 'salt', 'sugar'];
  const inp = (k, cls, ph) => h('input', { class: cls || '', inputmode: 'decimal', placeholder: ph || '—', value: v[k], oninput: e => { v[k] = e.target.value; } });
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in qa' },
    h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Rapide'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'fo-k' }, 'Nom'), h('input', { class: 'qa-name', placeholder: 'Facultatif — part de gâteau, apéro…', value: v.name, oninput: e => { v.name = e.target.value; } }),
    h('div', { class: 'fo-k' }, 'Énergie'), h('label', { class: 'qa-k' }, inp('kcal'), h('span', {}, 'kcal')),
    h('div', { class: 'fo-k' }, 'Macros, si tu les connais'),
    h('div', { class: 'qa-m' }, [['P', 'Protéines', 'p'], ['C', 'Glucides', 'c'], ['L', 'Lipides', 'l']].map(([k, t, c]) => h('div', {}, h('label', { class: 'qa-b ' + c }, inp(k), h('span', {}, 'g')), h('small', {}, t)))),
    h('div', { class: 'fo-k' }, 'Autres nutriments'),
    ...extra.map(k => h('div', { class: 'qa-r' }, h('label', {}, h('span', {}, NUT.find(x => x[0] === k)[1]), inp(k), h('small', {}, NUT.find(x => x[0] === k)[2])),
      h('button', { type: 'button', class: 'ib', 'aria-label': 'Retirer', onclick: () => { extra.splice(extra.indexOf(k), 1); delete v[k]; draw(); } }, SVG(I.close)))),
    h('button', { type: 'button', class: 'nu-dash', onclick: () => actions('Ajouter un nutriment', NUT.slice(4).filter(x => !extra.includes(x[0])).map(([k, t]) => [t, () => { extra.push(k); v[k] = ''; draw(); }])) }, '+ Ajouter un nutriment'),
    h('div', { class: 'f-foot' }, cta('Ajouter', async () => {
      const kcal = num(v.kcal), P = num(v.P) || 0, C = num(v.C) || 0, L = num(v.L) || 0, k = kcal ?? (P || C || L ? 4 * P + 4 * C + 9 * L : null);
      if (!k || k < 0 || k > 10000) return msg('Indique les calories (ou au moins une macro)');
      const vals = Object.fromEntries(NK.map(n => [n, n === 'kcal' ? k : num(v[n]) || 0])), name = v.name.trim() || 'Rapide';
      if (pick) { ov.close(); return pick({ key: 'quick:' + uid(), name, per100: vals }, 100); }
      const cur = foodDoc(d); await saveFood(d, { ...cur, fast: false, entries: [...cur.entries, { id: uid(), h: hh, meal: ml, key: 'quick', name, ...Object.fromEntries(NK.map(n => [n, r1(vals[n])])) }] });
      ov.close(); msg(`${name} ajouté · ${fmt(k, 0)} kcal`); onDone && onDone(); render();
    }))));
  draw();
}

/* ====== recettes : un plat complet, ajouté d'un geste ====== */
function recipesView() {
  const ov = overlay('flow');
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' },
    h('div', { class: 'pg-bar' }, circBtn('close', () => { ov.close(); render(); }, 'Fermer'), h('div', { class: 'f-title' }, 'Mes recettes'), h('span', { class: 'circ-ph' })),
    h('button', { type: 'button', class: 'nu-dash', onclick: () => recipeEditor(null, draw) }, '+ Créer une recette'),
    recipes().length ? '' : emptyState(IC.book, 'Aucune recette', 'Je rangerai tes recettes ici, de A à Z.'),
    ...recipes().map(r => { const per = recipePer(r); return h('button', { type: 'button', class: 'nu-it-m card-r gb ' + colOf(r.id), onclick: () => recipeEditor(r, draw) },
      h('div', { class: 'lib-tx' }, h('b', {}, r.name), h('small', {}, `${r.portions} portion${r.portions > 1 ? 's' : ''} · ${r.items.length} ingrédient${r.items.length > 1 ? 's' : ''}`)),
      h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(per.kcal, 0)), h('small', {}, 'kcal / portion'), macroBar(per))); })));
  draw();
}
function recipeEditor(r, onDone) {
  const ov = overlay('flow'), R = r ? JSON.parse(JSON.stringify(r)) : { id: uid(), name: '', portions: 1, items: [] };
  const draw = () => { const per = recipePer(R), tot = totals(R.items.map(ingVals));
    ov.replaceChildren(h('div', { class: 'f-in' },
      h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, r ? 'Ma recette' : 'Nouvelle recette'), h('span', { class: 'circ-ph' })),
      h('div', { class: 'fo-k' }, 'Nom'), h('input', { class: 'qa-name', placeholder: 'ex : Bowl poulet riz', value: R.name, oninput: e => { R.name = e.target.value; } }),
      h('div', { class: 'rows' }, h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Portions'), h('small', {}, 'combien de fois tu manges ce plat')), h('label', { class: 'slant' }, h('input', { inputmode: 'decimal', value: String(R.portions), oninput: e => { const v = num(e.target.value); if (v && v > 0 && v <= 50) { R.portions = v; } }, onchange: draw })))),
      h('div', { class: 'nu-sum sm' }, h('div', { class: 'ns-k' }, h('div', {}, h('b', { class: 'num teal big' }, fmt(per.kcal, 0)), h('small', {}, ' kcal / portion')), h('small', {}, `${fmt(tot.kcal, 0)} kcal en tout`)), macroBar(per)),
      h('div', { class: 'fo-k' }, 'Ingrédients'),
      ...R.items.map((i, k) => h('button', { type: 'button', class: 'nu-e', onclick: () => actions(i.name, [
        ['Changer la quantité', () => foodPage(i, { isRecipe: !!i.per, qty: i.per ? i.portions : i.g, label: 'Enregistrer', onSave: v => { if (v) { if (i.per) i.portions = v; else i.g = v; draw(); } } })],
        ['Retirer', () => { R.items.splice(k, 1); draw(); }, 'danger']]) },
        h('div', { class: 'lib-tx' }, h('b', {}, i.name), h('small', {}, i.per ? `${fmt(i.portions, 2)} portion${i.portions > 1 ? 's' : ''}` : `${fmt(i.g, 0)} g`)), h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(ingVals(i).kcal, 0)), h('small', {}, 'kcal')))),
      h('button', { type: 'button', class: 'nu-dash', onclick: () => addMeal(today(), null, (item, g) => { R.items.push(byPortion(item) ? { key: item.key, name: item.name, portions: g, per: item.per } : { key: item.key, name: item.name, g, per100: item.per100 }); draw(); }) }, '+ Ajouter un ingrédient'),
      h('div', { class: 'f-foot' }, cta('Enregistrer la recette', async () => {
        if (!R.name.trim()) return msg('Donne un nom à ta recette'); if (!R.items.length) return msg('Ajoute au moins un ingrédient');
        await putDoc('settings', 'recipe:' + R.id, { name: R.name.trim().slice(0, 80), portions: R.portions, items: R.items }); ov.close(); onDone && onDone(); }),
        r ? cta('Supprimer la recette', () => { if (confirm(`Supprimer « ${r.name} » ? Les repas déjà notés restent.`)) delDoc('settings', 'recipe:' + r.id).then(() => { ov.close(); onDone && onDone(); }); }, 'ghost danger') : '')));
  };
  draw();
}

/* ====== fiche d'un aliment : quantité à la molette, calories et journée en direct ======
   item : { name, brand, per100 } (ou per pour une recette, en portions)
   o : { isRecipe, qty (g ou portions), d (jour, pour « Ma journée si j'ajoute »), minus (valeurs à retirer du jour, quand on modifie),
         label (texte du bouton), onSave(qty en g ou portions), fav (bouton favori) } */
function foodPage(item, o = {}) {
  // ma portion enregistrée pour ce produit l'emporte ; sinon celle d'Open Food Facts ; sinon une estimation (œuf…)
  const libD = D.settings.get('foodlib:' + item.key), mineP = libD && !libD.deleted && libD.data.item && libD.data.item.servingMine ? libD.data.item : null;
  if (mineP) item = { ...item, serving: mineP.serving, servingName: mineP.servingName, servingMine: true };
  const guess = !o.isRecipe && !num(item.serving) && PORTION_GUESS.find(([re]) => re.test(item.name));
  if (guess) item = { ...item, serving: guess[1], servingName: guess[2], servingGuess: true };
  const ov = overlay('flow fd-ov'), isR = !!o.isRecipe, serv = isR ? null : num(item.serving) || null, sName = item.servingName || 'portion';
  const per = isR ? item.per : item.per100;
  // unités : g, ou portion (si le produit en a une), ou portion de recette
  const units = isR ? ['portion'] : serv ? ['g', 'portion'] : ['g'];
  const GR = Array.from({ length: 2000 }, (_, i) => i + 1), PO = Array.from({ length: 80 }, (_, i) => (i + 1) / 4);
  let unit = isR ? 'portion' : 'g', amount = isR ? (o.qty || 1) : Math.round(o.qty || serv || 100);
  if (!isR && serv && !o.qty) { unit = 'portion'; amount = 1; }
  const grams = () => isR ? amount : unit === 'portion' ? amount * serv : amount;
  const vals = () => isR ? Object.fromEntries(NK.map(k => [k, (per[k] || 0) * amount])) : scale(per, grams());
  const snap = (list, v) => list.reduce((b, x) => Math.abs(x - v) < Math.abs(b - v) ? x : b, list[0]);
  const live$ = h('div', { class: 'fd-live' }), day$ = h('div');
  const tg = o.d ? nutriTargets(o.d) : null;
  const update = () => {
    const v = vals();
    live$.replaceChildren(h('div', { class: 'fd-k' }, h('b', { class: 'num' }, fmt(v.kcal, 0)), h('small', {}, 'kcal')), bigMacro(v));
    const ex = ['F', 'salt', 'sugar'].filter(k => per[k] != null);
    chips$.replaceChildren(...ex.map(k => h('span', { class: 'fd-chip' }, NUT.find(x => x[0] === k)[1], h('b', {}, fmt(v[k], k === 'salt' ? 2 : 1)), h('small', {}, 'g'))));
    if (o.d) {
      const base = totals(foodDoc(o.d).entries), t = Object.fromEntries(NK.map(k => [k, base[k] - (o.minus ? num(o.minus[k]) || 0 : 0) + v[k]]));
      day$.replaceChildren(h('div', { class: 'fo-k' }, o.minus ? 'Ma journée avec ce changement' : 'Ma journée si j’ajoute'), daySum(t, tg, 'fd-day'));
    }
  };
  const chips$ = h('div', { class: 'fd-chips' });
  const wAmt = h('div'), wUnit = units.length > 1 ? wheel(units, unit, u => u === 'g' ? 'g' : `${sName} · ${fmt(serv, serv < 10 ? 1 : 0)} g${item.servingGuess ? ' (moyen)' : ''}`, u => {
    if (u === unit) return; const g = grams(); unit = u; amount = u === 'g' ? snap(GR, g) : snap(PO, g / serv); mkAmt(); update(); }) : null;
  const mkAmt = () => { const list = unit === 'g' ? GR : PO; amount = snap(list, amount);
    wAmt.replaceChildren(wheel(list, amount, x => fmt(x, 2), x => { amount = x; update(); })); };
  mkAmt();
  // définir ma portion pour ce produit (poids d'une unité + son nom) : gardée dans mes aliments
  const myPortion = () => sheet('Poids d’une portion', serv ? String(serv).replace('.', ',') : '', 'g', g => { if (!g) return;
    sheet('Nom de la portion', item.servingName || '', '', async nm => {
      const name = String(nm || '').trim().toLowerCase().slice(0, 20) || 'portion', k = 'foodlib:' + item.key, c = D.settings.get(k), od = c && !c.deleted ? c.data : { n: 0, last: Date.now(), fav: false, hours: {} };
      const base = { ...(od.item || item) }; delete base.servingGuess;
      await putDoc('settings', k, { ...od, item: { ...base, serving: g, servingName: name, servingMine: true } });
      ov.close(); foodPage({ ...item, serving: g, servingName: name, servingGuess: false }, { ...o, qty: null });
    }, { text: true, ph: 'ex : œuf, pot, tranche, barre', hint: 'Le nom affiché sur la molette : « 2 œufs », « 1 pot »…' });
  }, { min: 1, max: 2000, hint: `Combien pèse une unité de ${item.name} ? Je m'en souviendrai pour ce produit.` });
  const typeIt = () => sheet('Quantité', String(amount).replace('.', ','), unit === 'g' ? 'g' : sName, v => { if (!v) return;
    const list = unit === 'g' ? GR : PO; amount = snap(list, v); mkAmt(); update(); }, unit === 'g' ? { min: 1, max: 2000 } : { min: 0.25, max: 20 });
  const fav = o.fav ? h('button', { type: 'button', class: 'nu-fav fd-fav' + (o.fav.on() ? ' on' : ''), 'aria-label': 'Favori', onclick: e => { o.fav.toggle(); e.currentTarget.classList.toggle('on'); } }, SVG(IC.star)) : h('span', { class: 'circ-ph' });
  ov.append(h('div', { class: 'f-in fd' },
    h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), fav),
    h('h1', { class: 'fd-t' }, item.name),
    h('p', { class: 'fd-s' }, item.brand ? h('b', {}, item.brand) : '', `${item.brand ? ' · ' : ''}${fmt(per.kcal, 0)} kcal ${isR ? 'par portion' : 'pour 100 g'}`),
    live$,
    h('div', { class: 'fo-k row-k' }, h('span', {}, 'Quantité'), h('span', { class: 'fd-lk' }, isR ? '' : h('button', { type: 'button', class: 'lnk', onclick: myPortion }, serv ? 'Ma portion' : 'Définir une portion'),
      h('button', { type: 'button', class: 'lnk', onclick: typeIt }, 'Taper'))),
    !isR && doubtful(per) ? h('p', { class: 'fd-hint warn' }, `Attention : les calories (${fmt(per.kcal, 0)} kcal) ne collent pas avec les macros de ce produit (environ ${fmt(4 * per.P + 4 * per.C + 9 * per.L, 0)} kcal). Les données d’Open Food Facts sont sans doute fausses : choisis plutôt un autre produit.`) : '',
    item.servingGuess ? h('p', { class: 'fd-hint' }, `Le produit n’indique pas de portion : je compte un œuf moyen (${serv} g). Touche « Ma portion » pour l’ajuster.`) : '',
    wUnit ? h('div', { class: 'fo-pick two fd-pick' }, h('div', { class: 'fp-band' }), h('div', { class: 'fp-col' }, wAmt), h('div', { class: 'fp-x' }), h('div', { class: 'fp-col fd-u' }, wUnit))
      : h('div', { class: 'fo-pick two fd-pick' }, h('div', { class: 'fp-band' }), h('div', { class: 'fp-col' }, wAmt), h('div', { class: 'fp-x' }), h('div', { class: 'fp-col fd-u' }, h('span', { class: 'fd-u1' }, isR ? 'portion' : 'g'))),
    chips$, day$,
    h('div', { class: 'f-foot' }, cta(o.label || 'Ajouter', () => { const q = isR ? amount : Math.round(grams() * 10) / 10; ov.close();
      o.onSave && o.onSave(q, !isR && unit === 'portion' ? { pq: amount, pn: sName } : { pq: null, pn: null }); }))));
  update();
  return ov;
}
// barre des macros en grand (largeur selon les calories de chaque macro)
function bigMacro(v) {
  const P = v.P || 0, C = v.C || 0, L = v.L || 0, kp = 4 * P, kc = 4 * C, kl = 9 * L, s = kp + kc + kl || 1;
  const seg = (cls, x, k, t) => h('div', { class: 'fd-m ' + cls, style: `flex:${Math.max(k / s, .12)}` }, h('b', {}, fmt(x, 0)), h('small', {}, t));
  return h('div', { class: 'fd-mb' }, seg('p', P, kp, 'Prot.'), seg('c', C, kc, 'Glucides'), seg('l', L, kl, 'Lip.'));
}
// bloc « total / objectif » de la journée (page Nutrition et fiche aliment)
function daySum(t, tg, cls) {
  const left = (a, b) => { const r = Math.round(a - b); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r); };
  const bar = (v, g, c) => h('div', { class: 'nb ' + c }, h('i', { style: `width:${g ? Math.min(100, v / g * 100) : 0}%` }));
  const mac = (k, label, c) => h('div', { class: 'nm' }, h('div', {}, h('b', { class: 'num ' + c }, fmt(t[k], 0)), h('small', {}, ` / ${tg[k]} g`)), bar(t[k], tg[k], c), h('div', { class: 'nm-l' }, h('span', {}, label), h('b', { class: c }, left(t[k], tg[k]))));
  return h('section', { class: 'nu-sum ' + (cls || '') },
    h('div', { class: 'ns-k' }, h('div', {}, h('b', { class: 'num teal big' }, fmt(t.kcal, 0)), h('small', {}, ` / ${tg.kcal} kcal`)), h('b', { class: 'num teal' }, left(t.kcal, tg.kcal))), bar(t.kcal, tg.kcal, 'teal'),
    h('div', { class: 'nm3' }, mac('P', 'Protéines', 'p'), mac('C', 'Glucides', 'c'), mac('L', 'Lipides', 'l')));
}

/* ====== créer mon aliment (produit absent d'Open Food Facts, plat maison, produit asiatique…) ======
   Valeurs pour 100 g (ou 100 ml) comme sur l'étiquette ; énergie en kcal ou en kJ (converti : 1 kcal = 4,184 kJ).
   Rangé dans mes aliments (clé « my: »), donc retrouvé par la recherche, Récents, Favoris, hors ligne, et par son code-barres. */
const KJ = 4.184;
function createFood(pre = {}, onDone) {
  const ov = overlay('flow'), v = { name: pre.name || '', brand: '', code: pre.code || '', e: '', P: '', C: '', L: '', F: '', salt: '', sugar: '', serving: '' };
  let unit = 'kcal', base = pre.base || 'g';   // base : valeurs pour 100 g, ou pour 1 portion (poids inconnu)
  const inp = (k, ph) => h('input', { inputmode: k === 'name' || k === 'brand' ? 'text' : 'decimal', placeholder: ph ?? '—', value: v[k], oninput: e => { v[k] = e.target.value; if (k === 'e') conv(); } });
  const conv$ = h('small', { class: 'cf-conv' });
  const conv = () => { const x = num(v.e); conv$.textContent = x == null ? '' : unit === 'kJ' ? `= ${fmt(x / KJ, 0)} kcal` : `= ${fmt(x * KJ, 0)} kJ`; };
  const uBtn = u => h('button', { type: 'button', class: 'cf-u' + (unit === u ? ' on' : ''), onclick: () => { unit = u; draw(); } }, u);
  const bBtn = (b, t) => h('button', { type: 'button', class: 'cf-u' + (base === b ? ' on' : ''), onclick: () => { base = b; draw(); } }, t);
  const per = () => base === 'g' ? 'pour 100 g' : 'pour 1 portion';
  const save = async () => {
    const name = v.name.trim(); if (!name) return msg('Donne un nom à ton aliment');
    const P = num(v.P), C = num(v.C), L = num(v.L), e = num(v.e);
    let kcal = e == null ? null : unit === 'kJ' ? e / KJ : e;
    if (kcal == null && (P || C || L)) kcal = 4 * (P || 0) + 4 * (C || 0) + 9 * (L || 0);
    if (kcal == null || kcal < 0 || kcal > (base === 'g' ? 900 : 5000)) return msg(`Indique l’énergie ${per()} (ou au moins les macros)`);
    const g = k => num(v[k]) ?? null, code = String(v.code || '').replace(/\D/g, '');
    const vals = { kcal: r1(kcal), P: P ?? 0, C: C ?? 0, L: L ?? 0, F: g('F'), salt: g('salt'), sugar: g('sugar'), sat: null, sodium: null, calcium: null, iron: null, vitc: null, potassium: null, magnesium: null };
    const item = { key: 'my:' + uid(), name: name.slice(0, 80), brand: v.brand.trim().slice(0, 40), img: '', mine: true, ...(code ? { code } : {}),
      ...(base === 'g' ? { serving: num(v.serving) || null, per100: vals } : { per: vals }) };
    await putDoc('settings', 'foodlib:' + item.key, { item, n: 0, last: Date.now(), fav: false, hours: {} });
    ov.close(); msg(`${item.name} créé`); onDone && onDone(item);
  };
  const draw = () => { ov.replaceChildren(h('div', { class: 'f-in qa' },
    h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Mon aliment'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'fo-k' }, 'Nom'), h('input', { class: 'qa-name', placeholder: 'ex : Tteok-bokki maison', value: v.name, oninput: e => { v.name = e.target.value; } }),
    h('div', { class: 'fo-k' }, 'Marque'), h('input', { class: 'qa-name', placeholder: 'Facultatif', value: v.brand, oninput: e => { v.brand = e.target.value; } }),
    h('div', { class: 'fo-k row-k' }, h('span', {}, 'Valeurs'), h('div', { class: 'cf-us' }, bBtn('g', 'pour 100 g'), bBtn('portion', 'pour 1 portion'))),
    base === 'portion' ? h('p', { class: 'mp-say sm' }, 'Pratique quand tu ne connais pas le poids : une glace, une barre, un plat de resto. Tu l’ajouteras en portions.') : '',
    h('div', { class: 'fo-k row-k' }, h('span', {}, 'Énergie ' + per()), h('div', { class: 'cf-us' }, uBtn('kcal'), uBtn('kJ'))),
    h('label', { class: 'qa-k' }, inp('e'), h('span', {}, unit), conv$),
    h('div', { class: 'fo-k' }, 'Macros ' + per()),
    h('div', { class: 'qa-m' }, [['P', 'Protéines', 'p'], ['C', 'Glucides', 'c'], ['L', 'Lipides', 'l']].map(([k, t, c]) => h('div', {}, h('label', { class: 'qa-b ' + c }, inp(k), h('span', {}, 'g')), h('small', {}, t)))),
    h('div', { class: 'fo-k' }, 'Autres, si l’étiquette les donne'),
    ...[['F', 'Fibres', 'g'], ['sugar', 'Sucres', 'g'], ['salt', 'Sel', 'g'], ...(base === 'g' ? [['serving', 'Une portion', 'g']] : [])].map(([k, t, u]) => h('div', { class: 'qa-r' }, h('label', {}, h('span', {}, t), inp(k), h('small', {}, u)))),
    h('div', { class: 'qa-r' }, h('label', {}, h('span', {}, 'Code-barres'), h('input', { class: 'cf-code', inputmode: 'numeric', placeholder: 'facultatif', value: v.code, oninput: e => { v.code = e.target.value; } }))),
    h('p', { class: 'mp-say sm' }, 'Sans énergie notée, je la calcule avec les macros (4 kcal par g de protéines et de glucides, 9 par g de lipides).'),
    h('div', { class: 'f-foot' }, cta('Créer l’aliment', save)))); conv(); };
  draw();
}

/* ====== Nutriments du jour : énergie, macros, puis micronutriments ======
   Repères journaliers (valeurs de référence de l'étiquetage européen, règlement UE 1169/2011) ;
   sel, sucres et graisses saturées sont des plafonds (au-delà : orange).
   « 1/3 » = la valeur n'est connue que pour 1 des 3 aliments du jour (Open Food Facts ne donne pas tout). */
const MICRO_REF = { F: [30, 'g'], sugar: [90, 'g', 'max'], sat: [20, 'g', 'max'], salt: [6, 'g', 'max'], sodium: [2400, 'mg', 'max'],
  calcium: [800, 'mg'], iron: [14, 'mg'], magnesium: [375, 'mg'], potassium: [2000, 'mg'], vitc: [80, 'mg'] };
function microView(d) {
  const ov = overlay('flow'), f = foodDoc(d), es = f.entries, tg = nutriTargets(d), t = totals(es), open = new Set();
  // la valeur est-elle connue pour cet aliment ? (fiche de l'aliment ; une saisie rapide ne connaît que ce qu'on a tapé)
  const known = (e, k) => { if (['kcal', 'P', 'C', 'L'].includes(k)) return true; const lib = D.settings.get('foodlib:' + e.key), it = lib && !lib.deleted ? lib.data.item : null;
    const pv = it && (it.per100 || it.per); return it ? !!pv && pv[k] != null : (num(e[k]) || 0) > 0; };
  const goal = k => k === 'kcal' ? [tg.kcal, 'kcal'] : ['P', 'C', 'L'].includes(k) ? [tg[k], 'g'] : MICRO_REF[k] || null;
  const row = (k, label, sub) => {
    const u = (NUT.find(x => x[0] === k) || [])[2] || 'g', n = es.filter(e => known(e, k)).length, g = goal(k), v = t[k] || 0;
    const pct = g && g[0] ? Math.round(v / g[0] * 100) : null, over = g && g[2] === 'max' && pct > 100;
    const cls = { kcal: 'teal', P: 'p', C: 'c', L: 'l' }[k] || (over ? 'o' : 'g');
    const head = h('button', { type: 'button', class: 'mi-r' + (sub ? ' sub' : ''), onclick: () => { open.has(k) ? open.delete(k) : open.add(k); draw(); } },
      h('span', { class: 'mi-n' }, label), h('span', { class: 'mi-c' }, es.length && n < es.length ? `${n}/${es.length}` : ''),
      h('span', { class: 'mi-v' }, n ? [h('b', { class: 'num' }, fmt(v, v >= 10 ? 0 : 1)), h('small', {}, ' ' + u)] : h('b', { class: 'num dim' }, '–')),
      h('span', { class: 'mi-bar ' + cls }, h('i', { style: `width:${pct == null || !n ? 0 : Math.min(100, pct)}%` })),
      h('span', { class: 'mi-p' }, pct == null || !n ? '' : `${pct} %${g[2] === 'max' ? ' max' : ''}`), SVG(open.has(k) ? '<path d="M6 9l6 6 6-6"/>' : I.chev, 'mi-ch'));
    if (!open.has(k)) return head;
    // détail : qui apporte quoi, du plus au moins
    const by = es.filter(e => known(e, k) && (num(e[k]) || 0) > 0).sort((a, b) => num(b[k]) - num(a[k]));
    return h('div', {}, head, h('div', { class: 'mi-det' }, by.length ? by.map(e => h('div', {}, h('span', {}, e.name), h('b', { class: 'num' }, `${fmt(num(e[k]), num(e[k]) >= 10 ? 0 : 1)} ${u}`)))
      : h('p', {}, 'Aucun aliment du jour n’indique cette valeur.')));
  };
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in mi' },
    h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Nutriments'), h('span', { class: 'circ-ph' })),
    h('p', { class: 'mi-day' }, `${d === today() ? 'Aujourd’hui' : longDate(d)} · ${es.length} aliment${es.length > 1 ? 's' : ''}`),
    es.length ? '' : h('p', { class: 'mp-say sm' }, 'Rien de noté ce jour-là : je ne peux pas détailler tes nutriments.'),
    h('div', { class: 'fo-k' }, 'Énergie et macros'),
    row('kcal', 'Énergie'), row('P', 'Protéines'), row('C', 'Glucides'), row('sugar', 'dont sucres', true), row('L', 'Lipides'), row('sat', 'dont saturés', true), row('F', 'Fibres'), row('salt', 'Sel'),
    h('div', { class: 'fo-k' }, 'Minéraux'), row('calcium', 'Calcium'), row('iron', 'Fer'), row('magnesium', 'Magnésium'), row('potassium', 'Potassium'), row('sodium', 'Sodium'),
    h('div', { class: 'fo-k' }, 'Vitamines'), row('vitc', 'Vitamine C'),
    h('p', { class: 'mi-note' }, 'Repères : valeurs de référence journalières de l’étiquetage européen. Énergie et macros : tes objectifs du jour. Sel, sucres et saturés sont des plafonds.')));
  draw();
}
