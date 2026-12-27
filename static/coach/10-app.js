"use strict";
/* ====== navigation : Aujourd'hui · Nutrition · Musculation · Coach · Profil ====== */
const OLD = { ...VIEWS }; const VIEW_WEIGHT_OLD = OLD.weight[1];
for (const k of Object.keys(VIEWS)) delete VIEWS[k];
Object.assign(VIEWS, { weight: ['Aujourd’hui', viewHome], workouts: ['Musculation', viewMuscu], profil: ['Profil', viewProfil], nutrition: ['Nutrition', viewNutri], steps: ['Calories selon les pas', viewSteps2], progress: ['Progression', viewProgress2], photos: ['Photos', viewPhotos2], sync: ['Synchro', OLD.sync[1]], library: ['Bibliothèque', viewLibrary], coach: ['Coach', () => viewCoach()] });   // viewCoach : 11-chat.js
const NAV = ['weight', 'nutrition', 'workouts', 'coach', 'profil'], PARENT = { progress: 'workouts', library: 'workouts', steps: 'profil', photos: 'profil', sync: 'profil' };
const navIcon = k => k === 'weight' ? h('span', { class: 'cal' }, String(new Date().getDate())) : SVG(k === 'workouts' ? I.dumb : k === 'nutrition' ? '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 3c-2 2-2 6 0 8v10"/>' : k === 'coach' ? '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/>' : I.user);
render = function () {
  SYNC.stale = false; FORM_DIRTY = false;
  if (!VIEWS[tab]) tab = 'weight';
  const cur = PARENT[tab] || tab, nav = document.getElementById('nav'); nav.replaceChildren();
  NAV.forEach(k => nav.append(h(k === cur ? 'b' : 'a', k === cur ? {} : { href: '#' + k }, navIcon(k), h('span', {}, VIEWS[k][0]))));
  const app = document.getElementById('app'), view = VIEWS[tab][1]();
  const h2 = view.querySelector(':scope > h2'); if (h2 && tab !== 'weight') h2.remove();
  document.body.dataset.view = tab; document.body.classList.toggle('focus', tab === 'workouts' && ((!!draft && !draft.list) || !!PED));
  app.replaceChildren(['weight', 'nutrition', 'workouts', 'coach', 'photos', 'progress', 'steps', 'profil'].includes(tab) || document.body.classList.contains('focus') ? '' : h('div', { class: 'pg-head' }, NAV.includes(tab) ? h('span', { class: 'circ-ph' }) : circBtn('back', () => { location.hash = PARENT[tab]; }, 'Retour'), h('div', { class: 'f-title' }, VIEWS[tab][0]), h('span', { class: 'circ-ph' })), view);
  app.querySelectorAll('table.stack').forEach(t => { const hs = [...t.querySelectorAll('thead th')].map(x => x.textContent);
    t.querySelectorAll('tbody tr').forEach(r => [...r.cells].forEach((c, i) => { c.dataset.l = hs[i] || ''; })); });
  updateBadge();
};

/* ====== Renommage unique : tes anciens exercices → leur nom dans la bibliothèque ======
   Un ancien nom = un nouveau nom, jamais deux sur le même. Seul le nom change :
   charges, répétitions, ordre et numéro des séries restent exactement les mêmes. */
const RENAME_V = 'migr:lib1';
const RENAME = {
  'Abdo': 'Crunch', 'Crunch lesté': 'Crunch lesté', 'Decline Crunch lesté': 'Crunch décliné', 'Crunch a la poulie': 'Crunch poulie',
  'Chest Dip lesté': 'Dips (buste penché)', 'Décline Bench Press barre': 'Développé décliné barre', 'Incline smith': 'Développé incliné (Smith machine)',
  'Pec fly': 'Pec fly (machine)', 'Low to high fly uni': 'Écarté poulie basse', 'Lateral Raise poulie': 'Élévations latérales poulie',
  'Triceps Pushdown': 'Extension triceps poulie haute (barre)',
  'Curl assis sur banc': 'Curl haltères assis', 'Curl barre ez': 'Curl barre EZ', 'Curl marteau barre droite': 'Curl marteau barre', 'Curl marteau cuff': 'Curl marteau poulie', 'Curl poigne': 'Curl poignets',
  'Rowing, prise V': 'Rowing poulie prise serrée (V)', 'Seated row serré': 'Rowing poulie assis', 'Rowing, prise laarge': 'Rowing prise large', 'Seated Cable Row prise large': 'Rowing poulie prise large',
  'Tirage laaarge': 'Tirage vertical prise large', 'Tirage prise serré prise V': 'Tirage vertical prise serrée (V)', 'Tirage serre neutre': 'Tirage vertical prise serrée',
  'Hip Abduction': 'Abduction machine', 'Leg Extension': 'Leg extension', 'Lying Leg Curl': 'Leg curl allongé',
};
async function renameToLibrary() {
  if (D.settings.get(RENAME_V)) return;
  const to = n => RENAME[n] || n, list = [], gone = [];
  // garde-fou : jamais deux anciens noms vers le même nouveau, ni vers un nom déjà utilisé par un autre exercice
  const used = new Set([...live('workouts').flatMap(w => w.data.sets.map(s => s.exercise)), ...live('exercises').map(e => e.key)]);
  const targets = Object.entries(RENAME).filter(([a]) => used.has(a)).map(([, b]) => b);
  if (new Set(targets).size !== targets.length || Object.entries(RENAME).some(([a, b]) => used.has(a) && a !== b && used.has(b))) { msg('Renommage annulé : deux exercices auraient le même nom'); return; }
  for (const w of live('workouts')) if (w.data.sets.some(s => to(s.exercise) !== s.exercise))
    list.push(['workouts', w.key, { ...w.data, sets: w.data.sets.map(s => ({ ...s, exercise: to(s.exercise) })) }]);
  for (const r of live('settings')) {
    if (r.key.startsWith('routine:') && Array.isArray(r.data.exercises) && r.data.exercises.some(e => to(e.name) !== e.name))
      list.push(['settings', r.key, { ...r.data, exercises: r.data.exercises.map(e => ({ ...e, name: to(e.name) })) }]);
    if (r.key.startsWith('progmeta:') && r.data.ex && Object.keys(r.data.ex).some(k => to(k) !== k))
      list.push(['settings', r.key, { ...r.data, ex: Object.fromEntries(Object.entries(r.data.ex).map(([k, v]) => [to(k), v])) }]);
    if (r.key.startsWith('muscle:') && to(r.key.slice(7)) !== r.key.slice(7)) { list.push(['settings', 'muscle:' + to(r.key.slice(7)), r.data]); gone.push(r.key); }
  }
  // ta fiche d'exercice (repos, réglage, plage de reps, incrément) suit le nouveau nom
  for (const e of live('exercises')) if (to(e.key) !== e.key) { list.push(['exercises', to(e.key), { ...e.data }]); gone.push('ex|' + e.key); }
  list.push(['settings', RENAME_V, { at: Date.now(), map: RENAME }]);
  await putDocs(list);
  for (const g of gone) g.startsWith('ex|') ? await delDoc('exercises', g.slice(3)) : await delDoc('settings', g);
  await loadAll(); render(); msg('Tes exercices portent maintenant les noms de la bibliothèque');
}

/* ====== Une fois : fourchettes de reps selon le type de l'exercice (choix du propriétaire) ======
   Ne change que rep_min, rep_max et la charge à ajouter : séries, repos et réglages restent. */
const REPS_V = 'migr:reps1';
async function repsByType() {
  if (D.settings.get(REPS_V)) return;
  const list = live('exercises').map(e => ['exercises', e.key, { ...e.data, ...repDefault(e.key) }]);
  list.push(['settings', REPS_V, { at: Date.now(), types: REP_TYPES }]);
  await putDocs(list); await loadAll(); render(); msg('Fourchettes de reps : 8–12 en polyarticulaire, 8–15 en isolation');
}
/* ====== démarrage ====== */
// Les réglages ne s'ouvrent qu'une fois : on attend la synchro (le PC a peut-être déjà ton profil),
// et un paramétrage déjà fait dans Nutrition compte comme fait.
/* ====== Séance en cours : survit au rechargement ======
   iOS ferme souvent une web app restée en arrière-plan ; au retour, la page repart de zéro.
   Je garde sur l'appareil (pas synchronisé) la séance en cours, le programme en cours d'édition,
   l'onglet et le chrono de repos, et je les remets en place au démarrage. */
const WIP_KEY = 'fittrack:en-cours';
function saveWip() {
  try {
    if (!draft && !PED && !rdraft) { localStorage.removeItem(WIP_KEY); return; }
    localStorage.setItem(WIP_KEY, JSON.stringify({ v: 1, at: Date.now(), tab, draft, PED, rdraft, rest: REST.tick ? { end: REST.end, beeped: REST.beeped } : null }));
  } catch (e) { }
}
function restoreWip() {
  try {
    const w = JSON.parse(localStorage.getItem(WIP_KEY) || 'null');
    if (!w || w.v !== 1 || Date.now() - w.at > 18 * 3600e3) return localStorage.removeItem(WIP_KEY);   // au-delà de 18 h, je considère la séance abandonnée
    draft = w.draft; PED = w.PED; rdraft = w.rdraft;
    if (w.tab) { tab = w.tab; history.replaceState(null, '', '#' + w.tab); }
    // le chrono de repos n'existe plus : rien à remettre
  } catch (e) { }
}
restoreWip();
const _render2 = render;
render = function () { if (draft && !draft.id && !draft.started) draft.started = Date.now(); _render2(); saveWip(); };
['pagehide', 'blur'].forEach(ev => window.addEventListener(ev, saveWip));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveWip(); });
document.addEventListener('input', () => { clearTimeout(saveWip.t); saveWip.t = setTimeout(saveWip, 400); }, true);
setInterval(() => { if (draft || PED) saveWip(); }, 3000);   // les molettes changent la séance sans passer par render

// attend qu'une synchro complète soit finie (celle lancée par initApp peut déjà tourner)
async function syncDone() { const z = ms => new Promise(r => setTimeout(r, ms)); while (SYNC.running) await z(150); await syncNow(); while (SYNC.running) await z(150); }
// Appareil neuf (par ex. l'app ajoutée à l'écran d'accueil de l'iPhone, qui a son propre stockage, séparé de Safari) :
// je demande d'abord le code d'appairage pour tout récupérer depuis le PC, au lieu de repartir de zéro.
function askPairing() {
  return new Promise(done => {
    const ov = overlay('flow'), inp = h('input', { class: 'qa-name', value: META.token || '', placeholder: 'ex : abcd-efgh', autocapitalize: 'off', autocomplete: 'off' });
    const err = h('p', { class: 'note' });
    const tryIt = async () => { META.token = inp.value.trim(); await saveMeta(); err.textContent = 'Je me connecte au PC…'; await syncDone();
      if (SYNC.status === 'ok') { ov.close(); done(true); } else err.textContent = SYNC.status === 'auth' ? 'Code refusé : vérifie-le dans Synchro sur le PC.' : 'Le PC ne répond pas : même Wi-Fi, ./run.sh lancé ?'; };
    ov.append(h('div', { class: 'f-in' }, h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, h('span', { class: 'circ-ph' }), h('div', { class: 'f-title' }, 'Synchro'), h('span', { class: 'circ-ph' }))),
      h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Je récupère tes données.'), h('p', { class: 'qs' }, 'Cet appareil est vide. Entre le code d’appairage affiché sur le PC (Profil › Synchronisation) : je reprends tout ce que tu avais.')),
      inp, err, h('div', { class: 'f-foot' }, cta('Récupérer mes données', tryIt), cta('Plus tard', () => { ov.close(); done(false); }, 'ghost'))));
    setTimeout(() => inp.focus(), 80);
  });
}
initApp().then(async () => {
  await syncDone();
  if (!META.lastSync && SYNC.status === 'auth') { if (!await askPairing()) return; }
  if (!META.lastSync && SYNC.status !== 'ok') return;   // jamais synchronisé et PC injoignable : je ne lance pas les réglages à l'aveugle
  if (SYNC.status === 'ok' && live('workouts').length) { await renameToLibrary(); await repsByType(); }   // seulement à jour avec le PC, sinon au prochain lancement
  const p = coach(); if (p.nutriDone) return;
  const np = nutriDoc();
  if (np && num(np.base)) return saveCoach({ ...p, nutriDone: true, kcal: num(np.base), kcalManual: true, steps: num(np.refSteps) || 15000,
    sex: np.sex || p.sex, age: np.age || p.age, height: np.height || p.height, sessions: num(np.sessions) ?? p.sessions, phaseStart: today(), lastDecision: today() });
  if (!document.querySelector('.ov')) nutritionFlow(() => nutritionConcept(render));
}).catch(e => { document.getElementById('app').textContent = 'Erreur de chargement : ' + e.message; });

/* ====== mise à jour de l'app ======
   iOS garde souvent l'ancienne version en mémoire : je vérifie s'il y a du nouveau à chaque retour dans l'app,
   et je recharge une fois quand la nouvelle version prend la main (la séance en cours est sauvée avant).
   APP_V doit suivre le numéro de CACHE dans sw.js (affiché dans Profil → Synchro). */
const APP_V = 39;
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || reloaded) return; reloaded = true; try { saveWip(); } catch (e) { } location.reload(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => { }); });
}
