"use strict";
/* ====== Programmes : réglages en plus (jour, notes, muscles, superset) ====== */
const progMeta = n => { const d = D.settings.get('progmeta:' + n); return d && !d.deleted ? d.data : null; };
const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
let PED = null;   // programme en cours de modification
function openProgram(n) {
  const m = progMeta(n) || {};
  PED = { orig: n, name: n, exercises: progExs(n).map(e => ({ ...e, sets: e.sets.map(t => ({ ...t })) })), meta: JSON.parse(JSON.stringify({ day: m.day ?? null, notes: m.notes || '', ex: m.ex || {} })), idx: null };
  render(); scrollTo(0, 0);
}
async function saveProgram() {
  const n = PED.name.trim(); if (!n) return msg('Donne un nom à ta séance');
  const exs = PED.exercises.filter(e => e.name.trim());
  const meta = { ...PED.meta, ex: Object.fromEntries(Object.entries(PED.meta.ex).map(([k, v]) => { const { range, ...o } = v; return [k, o]; })) };
  const list = [['settings', 'progmeta:' + n, { ...meta, order: (progMeta(PED.orig) || {}).order ?? Date.now() }]];
  if (PED.orig && PED.orig !== n) list.push(['settings', 'hideprog:' + PED.orig, { t: Date.now() }]);
  await putDocs(list);
  if (D.settings.get('hideprog:' + n)) await delDoc('settings', 'hideprog:' + n);
  if (PED.orig && PED.orig !== n) { if (routineOf(PED.orig)) await api('DELETE', '/api/routines/' + encodeURIComponent(PED.orig)); await delDoc('settings', 'progmeta:' + PED.orig); }
  if (exs.length) await api('POST', '/api/routines', { name: n, exercises: exs });
  else if (routineOf(n)) await api('DELETE', '/api/routines/' + encodeURIComponent(n));
  // repos et fourchette de reps : réglages de l'exercice (servent au conseil de surcharge progressive)
  for (const e of exs) { const r = PED.meta.ex[e.name] || {}; if (r.rest != null || r.range) { const c = exCfg(e.name), g = r.range || {};
    await putDoc('exercises', e.name, { ...(D.exercises.get(e.name) || {}).data, rep_min: g.rep_min ?? c.rep_min, rep_max: g.rep_max ?? c.rep_max, increment: g.increment ?? c.increment, ...(r.rest != null ? { rest: r.rest } : {}) }); } }
  PED = null; await loadAll(); render(); msg('Séance enregistrée');
}
// 1) combien de séances ? 2) quels jours ? → crée Séance 1…N
function newProgramsFlow() {
  const ov = overlay('flow'); let step = 0, n = 0; const days = new Set();
  const head = t => h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('back', () => step ? (step = 0, draw()) : ov.close(), 'Retour'), h('div', { class: 'f-title' }, t), h('span', { class: 'circ-ph' })), segBar(2, step));
  const create = async useDays => {
    const taken = new Set(progList()); const names = []; let k = 1;
    while (names.length < n) { const nm = `Séance ${k++}`; if (!taken.has(nm)) names.push(nm); }
    const ds = useDays ? [...days].sort((a, b) => a - b) : [];
    await putDocs(names.map((nm, i) => ['settings', 'progmeta:' + nm, { day: ds[i] ?? null, notes: '', ex: {}, order: Date.now() + i }]));
    for (const nm of names) if (D.settings.get('hideprog:' + nm)) await delDoc('settings', 'hideprog:' + nm);
    await loadAll(); ov.close(); openProgram(names[0]);
  };
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' }, ...(step === 0 ? [head('Séances'), h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Combien de séances par semaine ?')),
      h('div', { class: 'rows' }, [1, 2, 3, 4, 5, 6, 7].map(k => h('button', { type: 'button', class: 'row pick np', onclick: () => { n = k; days.clear(); step = 1; draw(); } },
        h('span', { class: 'np-n num' }, String(k)), h('b', {}, k > 1 ? 'séances' : 'séance'))))]
    : [head('Jours'), h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Quels jours ?'), h('p', { class: 'qs' }, `Choisis ${n} jour${n > 1 ? 's' : ''}.`)),
      h('div', { class: 'rows' }, DAYS.map((d, i) => h('button', { type: 'button', class: 'row pick' + (days.has(i) ? ' sel' : ''), onclick: () => { if (days.has(i)) days.delete(i); else if (days.size < n) days.add(i); draw(); } },
        h('b', {}, d), days.has(i) ? h('span', { class: 'lib-ck on' }, '✓') : ''))),
      h('p', { class: 'note' }, 'Tu pourras changer ça quand tu veux.'),
      h('div', { class: 'f-foot' }, cta('Pas de jours fixes', () => create(false), 'ghost'), (() => { const b = cta('Continuer', () => create(true)); b.disabled = days.size !== n; return b; })())])));
  draw();
}
function programView() {
  const P = PED, progs = progList(), pos = Math.max(0, progs.indexOf(P.orig)), w = h('div', { class: 'pg' });
  const nav = d => { const t = progs[pos + d]; if (!t) return; if (!confirm('Enregistrer avant de changer de séance ?')) return; saveProgram().then(() => openProgram(t)); };
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => { PED = null; render(); }, 'Retour'),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Notes de la séance', onclick: () => sheet('Notes de la séance', P.meta.notes, '', v => { P.meta.notes = v.slice(0, 500); render(); }, { text: true, ph: 'Échauffement, consignes…' }) }, SVG('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>')),
      h('button', { type: 'button', 'aria-label': 'Séance précédente', disabled: pos <= 0, onclick: () => nav(-1) }, SVG('<path d="M6 15l6-6 6 6"/>')),
      h('button', { type: 'button', 'aria-label': 'Séance suivante', disabled: pos >= progs.length - 1, onclick: () => nav(1) }, SVG('<path d="M6 9l6 6 6-6"/>')),
      h('button', { type: 'button', 'aria-label': 'Enregistrer', onclick: saveProgram }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>')))));
  const mus = P.exercises.map(e => (P.meta.ex[e.name] || {}).muscle || libMuscle(e.name) || muscleOf(e.name)).filter(Boolean).map(m => m === 'Dos' ? 'Dorsaux' : m);
  const sec = [...new Set(P.exercises.flatMap(e => { const m = (P.meta.ex[e.name] || {}).muscle || libMuscle(e.name); const i = exoInfo(e.name); return secOf(e.name, m, i && i.type === 'p'); }))].filter(m => !mus.includes(m));
  w.append(h('div', { class: 'pg-k' }, `Séance ${pos + 1}`),
    h('button', { type: 'button', class: 'pg-title', onclick: () => sheet('Nom de la séance', P.name, '', v => { if (v.trim()) { P.name = v.trim().slice(0, 60); render(); } }, { text: true }) }, P.name),
    h('div', { class: 'pg-figs' }, figSVG('front', mus, sec), figSVG('back', mus, sec)),
    P.meta.notes ? h('p', { class: 'note' }, P.meta.notes) : '',
    h('div', { class: 'fo-k row-k' }, h('span', {}, 'Jour'), h('small', {}, 'facultatif')),
    h('div', { class: 'fo-rir days' }, ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'].map((d, i) => h('button', { type: 'button', class: P.meta.day === i ? 'on' : '', onclick: () => { P.meta.day = P.meta.day === i ? null : i; render(); } }, d))),
    h('div', { class: 'fo-k' }, 'Exercices'));
  const list = h('div', { class: 'pg-list' });
  P.exercises.forEach((e, i) => { const r = P.meta.ex[e.name] || {}, rest = r.rest ?? exCfg(e.name).rest ?? 90;
    list.append(h('button', { type: 'button', class: 'pg-ex' + (r.superset && i < P.exercises.length - 1 ? ' ss' : ''), onclick: () => { P.idx = i; render(); scrollTo(0, 0); } },
      h('span', { class: 'ex-no num' }, pad(i + 1)), h('div', {}, h('b', {}, e.name || 'Exercice'), h('small', {}, `${e.sets.length} série${e.sets.length > 1 ? 's' : ''} · repos ${Math.floor(rest / 60)} min${rest % 60 ? ' ' + pad(rest % 60) : ''}${r.superset && i < P.exercises.length - 1 ? ' · superset' : ''}`)), SVG(I.chev, 'chev'))); });
  w.append(list, h('div', { class: 'pg-add' }, cta('Ajouter un exercice', () => pickExos(es => { es.forEach(e => P.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: null, reps: null })) })); render(); }))));
  return w;
}
function exerciseEditView() {
  const P = PED, i = P.idx, e = P.exercises[i], N = P.exercises.length, info = exoInfo(e.name), cfg = exCfg(e.name);
  const r = P.meta.ex[e.name] = P.meta.ex[e.name] || {}, poly = info ? info.type === 'p' : (cfg.rest || 90) >= 150;
  const w = h('div', { class: 'pg pe' }), go = d => { P.idx = clamp(i + d, 0, N - 1); render(); scrollTo(0, 0); };
  w.append(h('div', { class: 'pg-bar' }, h('div', { class: 'pe-l' }, circBtn('back', () => { P.idx = null; render(); }, 'Retour'), h('div', { class: 'f-title' }, `${i + 1} sur ${N}`)),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Options', onclick: () => actions(e.name, [
        ['Remplacer par un autre', () => pickExos(es => { if (es[0]) { e.name = es[0].name; render(); } })],
        ['Monter', () => { if (i) { [P.exercises[i - 1], P.exercises[i]] = [P.exercises[i], P.exercises[i - 1]]; P.idx = i - 1; render(); } }],
        ['Descendre', () => { if (i < N - 1) { [P.exercises[i + 1], P.exercises[i]] = [P.exercises[i], P.exercises[i + 1]]; P.idx = i + 1; render(); } }],
        ['Retirer de la séance', () => { P.exercises.splice(i, 1); P.idx = null; render(); }, 'danger']]) }, SVG('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>', 'dots')),
      h('button', { type: 'button', 'aria-label': 'Exercice précédent', disabled: i <= 0, onclick: () => go(-1) }, SVG('<path d="M6 15l6-6 6 6"/>')),
      h('button', { type: 'button', 'aria-label': 'Exercice suivant', disabled: i >= N - 1, onclick: () => go(1) }, SVG('<path d="M6 9l6 6 6-6"/>')),
      h('button', { type: 'button', 'aria-label': 'Valider', onclick: () => { P.idx = null; render(); } }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>')))));
  w.append(exoHero(h('div', { class: 'fo-hero pe-hero', onclick: ev => { if (!ev.target.closest('button')) exoDetail(e.name); } }, h('div', { class: 'pe-hero-in' }, h('h2', { class: 'fo-name' }, e.name), h('div', { class: 'pe-type' }, poly ? 'Polyarticulaire' : 'Isolation'),
    info && !info.mine ? h('span', { class: 'badge' }, '★ Recommandé') : '')), e.name));
  // muscles
  const main = r.muscle || libMuscle(e.name) || (muscleOf(e.name) === 'Dos' ? 'Dorsaux' : muscleOf(e.name)), base = libMuscle(e.name);
  const secs = [...new Set([...secOf(e.name, base || main, poly), ...(r.muscle && base && base !== r.muscle ? [base] : [])])].filter(m => m !== main);
  if (main) w.append(h('div', { class: 'fo-k' }, 'Muscles'), h('div', { class: 'mts' }, muscleTile(main, 'main'), ...secs.map(m => muscleTile(m, 'sec', () => { r.muscle = m === base ? undefined : m; render(); }))),
    secs.length ? h('p', { class: 'note' }, 'Touche un muscle secondaire pour en faire le principal de cet exercice dans ta séance.') : '');
  // séries
  r.rir = r.rir || [];
  const chips = h('div', { class: 'pe-sets' }, e.sets.map((t, j) => h('button', { type: 'button', class: 'sc', onclick: () => actions(`Série ${j + 1}`, [
      ['Reps visées', () => sheet(`Série ${j + 1} · reps visées`, t.reps ?? '', 'reps', v => { t.reps = v === null ? null : Math.round(v); render(); }, { min: 1, max: 100, hint: `Laisse vide pour viser ${cfg.rep_min}–${cfg.rep_max} reps.` })],
      ['Charge visée', () => sheet(`Série ${j + 1} · charge`, t.weight ?? '', 'kg', v => { t.weight = v; render(); }, { min: 0, max: 1000 })],
      ...[0, 1, 2].map(k => [`RIR ${k}`, () => { r.rir[j] = k; render(); }]),
      ['Supprimer la série', () => { if (e.sets.length > 1) { e.sets.splice(j, 1); r.rir.splice(j, 1); render(); } }, 'danger']]) },
    h('span', {}, t.reps ? String(t.reps) + (t.weight ? ` × ${fmt(t.weight, 2)}` : '') : `${cfg.rep_min}-${cfg.rep_max}`), h('span', { class: 'rir r' + (r.rir[j] ?? 0) }, String(r.rir[j] ?? 0)))),
    h('button', { type: 'button', class: 'sc add', 'aria-label': 'Ajouter une série', onclick: () => { const l = e.sets[e.sets.length - 1]; e.sets.push({ weight: l ? l.weight : null, reps: l ? l.reps : null }); render(); } }, '+'));
  w.append(h('div', { class: 'fo-k' }, 'Séries'), chips);
  // fourchette de reps : au-delà du haut de la fourchette sur toutes les séries, je conseille d'augmenter la charge
  const g = { rep_min: cfg.rep_min, rep_max: cfg.rep_max, increment: cfg.increment, ...(r.range || {}) }, setG = (k, v) => { r.range = { ...g, [k]: v }; render(); };
  w.append(h('div', { class: 'fo-k row-k' }, h('span', {}, 'Fourchette de reps'), h('small', {}, 'pour la surcharge progressive')),
    h('div', { class: 'pe-sets' },
      h('button', { type: 'button', class: 'sc', onclick: () => sheet('Reps minimum', g.rep_min, 'reps', v => v !== null && setG('rep_min', clamp(Math.round(v), 1, g.rep_max)), { min: 1, max: 100 }) }, h('span', {}, `Min ${g.rep_min}`)),
      h('button', { type: 'button', class: 'sc', onclick: () => sheet('Reps maximum', g.rep_max, 'reps', v => v !== null && setG('rep_max', clamp(Math.round(v), g.rep_min, 100)), { min: 1, max: 100 }) }, h('span', {}, `Max ${g.rep_max}`)),
      h('button', { type: 'button', class: 'sc', onclick: () => sheet('Charge à ajouter', g.increment, 'kg', v => v && setG('increment', clamp(v, 0.25, 100)), { min: 0.25, max: 100 }) }, h('span', {}, `+${fmt(g.increment, 2)} kg`))),
    h('p', { class: 'fo-hint' }, `Quand tu fais ${g.rep_max} reps ou plus sur toutes tes séries, je te conseille de passer à +${fmt(g.increment, 2)} kg. Réglage de l’exercice, valable dans toutes tes séances.`));
  // repos
  const rest = r.rest ?? cfg.rest ?? (poly ? 180 : 90);
  const mins = Array.from({ length: 11 }, (_, k) => k), secsV = Array.from({ length: 12 }, (_, k) => k * 5);
  let rm = Math.floor(rest / 60), rs = rest % 60 - rest % 5;
  const wm = wheel(mins, rm, String, v => { rm = v; r.rest = rm * 60 + rs; }), ws = wheel(secsV, rs, String, v => { rs = v; r.rest = rm * 60 + rs; });
  w.append(h('div', { class: 'fo-k row-k' }, h('span', {}, 'Repos'), h('small', {}, 'facultatif')),
    h('div', { class: 'fo-pick two' }, h('div', { class: 'fp-band' }), h('div', { class: 'fp-col' }, wm, h('span', { class: 'fp-u' }, 'min')), h('div', { class: 'fp-x' }), h('div', { class: 'fp-col' }, ws, h('span', { class: 'fp-u' }, 's'))),
    h('p', { class: 'fo-hint' }, poly ? 'Conseillé : 3 – 5 min (polyarticulaire)' : 'Conseillé : 1 min 30 – 2 min (isolation)'));
  // superset
  const sw = h('button', { type: 'button', class: 'sw' + (r.superset ? ' on' : ''), role: 'switch', 'aria-checked': r.superset ? 'true' : 'false', onclick: () => { r.superset = !r.superset; render(); } }, h('i'));
  w.append(h('div', { class: 'pe-ss' }, h('div', {}, h('b', {}, 'En superset avec le suivant'), h('small', {}, 'S’applique dès qu’un exercice est ajouté après celui-ci.')), sw));
  // notes
  const cnt = h('small', {}, `facultatif  ${(r.notes || '').length}/500`);
  const ta = h('textarea', { class: 'pe-notes', maxlength: 500, rows: 4, placeholder: 'Réglage, consigne, tempo…', oninput: ev => { r.notes = ev.target.value; cnt.textContent = `facultatif  ${r.notes.length}/500`; } }); ta.value = r.notes || '';
  w.append(h('div', { class: 'fo-k row-k' }, h('span', {}, 'Notes'), cnt), ta);
  return w;
}
// bibliothèque en grille de muscles
function libraryGrid(onMuscle) {
  const counts = m => m === 'Mes exos' ? myExos().length : allExos().filter(e => e.muscle === m).length;
  return h('div', { class: 'lib-g' }, LIB_MUSCLES.map(m => h('button', { type: 'button', class: 'mt', onclick: () => onMuscle(m) }, h('div', { class: 'mt-i' }, figSVG(sideOf(m), m, [], m)),
    h('b', {}, m), h('small', {}, `${counts(m)} exercice${counts(m) > 1 ? 's' : ''}`))),
    h('button', { type: 'button', class: 'mt', onclick: () => onMuscle('Mes exos') }, h('div', { class: 'mt-i mine' }, 'Mes exos'), h('b', {}, 'Mes exos'), h('small', {}, `${counts('Mes exos')} exercice${counts('Mes exos') > 1 ? 's' : ''}`)));
}

/* ====== Musculation : la séance du jour, son récap, le programme de la semaine ====== */
let RECAP = null, WEEK = false;
const dow0 = d => (new Date(d + 'T00:00:00').getDay() + 6) % 7;   // 0 = lundi
const weekMon = d => addDays(d, -dow0(d));
const progMain = (n, e) => { const r = ((progMeta(n) || {}).ex || {})[e] || {}; const m = r.muscle || libMuscle(e) || muscleOf(e); return m === 'Dos' ? 'Dorsaux' : m; };
function progStats(names) {
  const per = {}, sec = new Set(); let sets = 0, exs = 0;
  names.forEach(n => progExs(n).forEach(e => { exs++; sets += e.sets.length; const m = progMain(n, e.name); if (m) per[m] = (per[m] || 0) + e.sets.length;
    const i = exoInfo(e.name); secOf(e.name, m, i && i.type === 'p').forEach(x => sec.add(x)); }));
  const mains = Object.keys(per).sort((a, b) => per[b] - per[a]);
  return { sets, exs, per, mains, secs: [...sec].filter(m => !per[m]), muscles: new Set([...mains, ...sec]).size };
}
const doneOn = (n, from, to) => S.workouts.some(w => w.name === n && w.date >= from && w.date <= (to || from));
const listFr = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1];
// progression sur 3 mois : 1RM estimé de la 1re séance contre la dernière, sur 90 jours
function exProg(name) {
  const lo = addDays(today(), -90), ss = sessionsOf(name).filter(s => s.date >= lo);
  if (ss.length < 2) return null;
  const a = ss[0].est, b = ss[ss.length - 1].est; return { pct: (b / a - 1) * 100, n: ss.length, from: a, to: b };
}
function progCard(items) {
  const ps = items.map(exProg).filter(Boolean), avg = ps.length ? mean(ps.map(x => x.pct)) : null;
  return h('button', { type: 'button', class: 'mt-card', onclick: () => { location.hash = 'progress'; } }, h('div', {}, h('b', {}, 'Progression'), h('small', {}, '3 mois')),
    avg === null ? h('span', { class: 'muted' }, 'Pas encore assez de séances') : h('span', { class: 'mt-pct ' + (avg >= 0 ? 'g' : 'o') }, `${avg >= 0 ? '+' : '−'}${fmt(Math.abs(avg), 1)} %`, h('small', {}, ' 1RM estimé')));
}
const figs = st => h('div', { class: 'pg-figs' }, figSVG('front', st.mains, st.secs), figSVG('back', st.mains, st.secs));
const goBtn = (t, fn) => h('button', { type: 'button', class: 'go-btn', onclick: fn }, SVG('<path d="M8 5l11 7-11 7z"/>'), t);
function muscuToday() {
  const d = today(), progs = progList(), todays = progs.filter(n => (progMeta(n) || {}).day === dow0(d));
  const w = h('div', { class: 'mtd' });
  w.append(h('div', { class: 'pg-bar' }, h('button', { type: 'button', class: 'circ', 'aria-label': 'Bibliothèque d’exercices', onclick: () => { location.hash = 'library'; } }, SVG(IC.shelf)),
    h('div', { class: 'f-title' }, 'Musculation'), circBtn('info', openSources, 'Mes sources')));
  if (todays.length) todays.forEach(n => {
    const st = progStats([n]), done = doneOn(n, d);
    w.append(h('section', { class: 'mt-hero' }, h('button', { type: 'button', class: 'mt-hero-b', onclick: () => { RECAP = n; render(); scrollTo(0, 0); } },
      h('div', { class: 'pg-k' }, `${DAYS[dow0(d)]} · ${st.sets} séries`), h('div', { class: 'pg-title' }, n), figs(st), done ? h('span', { class: 'stamp big' }, 'Fait') : '',
      st.mains.length ? h('p', { class: 'mt-sum' }, listFr(st.mains.slice(0, 2).map((m, i) => i ? m.toLowerCase() : m))) : '',
      h('div', { class: 'mt-stats' }, `${st.exs} exercices · ${st.muscles} muscles · ${st.sets} séries`)),
      goBtn(done ? 'Refaire la séance' : 'Démarrer la séance', () => startProg(n))));
  });
  else w.append(h('section', { class: 'mt-hero' }, h('div', { class: 'pg-title' }, 'Séance libre'), h('div', { class: 'mt-free' }, figSVG('front', [], [])), h('div', { class: 'mt-stats' }, 'Sans programme'),
    goBtn('Démarrer la séance', () => { draft = newDraft(); draft.name = 'Séance libre'; render(); })));
  const all = progs.flatMap(n => progExs(n).map(e => e.name));
  w.append(progCard([...new Set(all)]),
    h('button', { type: 'button', class: 'mt-card', onclick: () => { WEEK = true; render(); scrollTo(0, 0); } }, h('div', {}, h('b', {}, 'Mon programme'), h('small', {}, `${progs.length} séance${progs.length > 1 ? 's' : ''} · la semaine`)), weekDots()),
    h('div', { class: 'mu-actions' }, cta('+ Nouvelle séance', newProgramsFlow, 'ghost'), cta('+ Séance libre', () => { draft = newDraft(); render(); }, 'ghost')));
  const hist = muscuHome().querySelector('details.fold'); if (hist) w.append(hist);
  return w;
}
function weekDots() {
  const mon = weekMon(today()), box = h('span', { class: 'wk-dots' });
  for (let i = 0; i < 7; i++) { const d = addDays(mon, i), any = S.workouts.some(w => w.date === d), planned = progList().some(n => (progMeta(n) || {}).day === i);
    box.append(h('i', { class: any ? 'on' : planned ? 'pl' : '' })); }
  return box;
}
function programRecap(n) {
  const progs = progList(), pos = progs.indexOf(n), m = progMeta(n) || {}, st = progStats([n]), exs = progExs(n), w = h('div', { class: 'mtd recap' });
  w.append(h('div', { class: 'pg-bar' }, h('div', { class: 'pe-l' }, circBtn('back', () => { RECAP = null; render(); }, 'Retour'), h('div', { class: 'f-title trunc' }, n)),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Options', onclick: () => actions(n, [['Modifier la séance', () => { RECAP = null; openProgram(n); }],
        ['Supprimer', () => { if (confirm(`Supprimer « ${n} » ? Tes séances passées restent dans l’historique.`)) { RECAP = null; deleteProg(n); } }, 'danger']]) }, SVG('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>', 'dots')),
      h('button', { type: 'button', 'aria-label': 'Séance précédente', disabled: pos <= 0, onclick: () => { RECAP = progs[pos - 1]; render(); } }, SVG('<path d="M6 15l6-6 6 6"/>')),
      h('button', { type: 'button', 'aria-label': 'Séance suivante', disabled: pos >= progs.length - 1, onclick: () => { RECAP = progs[pos + 1]; render(); } }, SVG('<path d="M6 9l6 6 6-6"/>')))));
  w.append(h('section', { class: 'mt-hero' }, h('div', { class: 'pg-k' }, (m.day != null ? DAYS[m.day] + ' · ' : '') + `${st.sets} séries`), h('div', { class: 'pg-title' }, n), figs(st),
    (m.day != null ? doneOn(n, addDays(weekMon(today()), m.day)) : doneOn(n, weekMon(today()), today())) ? h('span', { class: 'stamp big' }, 'Fait') : '',
    st.mains.length ? h('p', { class: 'mt-sum' }, listFr(st.mains.slice(0, 2).map((x, i) => i ? x.toLowerCase() : x))) : '',
    h('div', { class: 'mt-stats' }, `${st.exs} exercices · ${st.muscles} muscles · ${st.sets} séries`)));
  w.append(progCard(exs.map(e => e.name)), h('div', { class: 'fo-k' }, 'Exercices · progression 3 mois'));
  exs.forEach(e => { const im = exoImgs(e.name), p = exProg(e.name), info = exoInfo(e.name);
    w.append(h('button', { type: 'button', class: 'mt-ex', onclick: () => exoDetail(e.name) },
      h('div', { class: 'mt-ex-i' }, im.length ? h('img', { src: '/exo/' + im[0], alt: '', loading: 'lazy' }) : '', info && !info.mine ? h('span', { class: 'mt-star' }, '★') : ''),
      h('div', { class: 'mt-ex-t' }, h('b', {}, e.name), h('small', {}, progMain(n, e.name) || ''), h('span', { class: 'mt-chip' }, `${e.sets.length} série${e.sets.length > 1 ? 's' : ''}`),
        h('div', { class: 'mt-ex-p' }, p ? [h('b', { class: p.pct >= 0 ? 'g' : 'o' }, `${p.pct >= 0 ? '+' : '−'}${fmt(Math.abs(p.pct), 1)} %`), ` · ${fmt(p.from, 1)} → ${fmt(p.to, 1)} kg (1RM estimé, ${p.n} séances)`] : 'Pas encore assez de séances')))); });
  if (!exs.length) w.append(h('p', { class: 'note' }, 'Aucun exercice : modifie la séance pour en ajouter.'));
  w.append(h('div', { class: 'go-sticky' }, goBtn('Démarrer la séance', () => { RECAP = null; startProg(n); })));
  return w;
}
function weekView() {
  const progs = progList(), st = progStats(progs), mon = weekMon(today()), w = h('div', { class: 'mtd week' });
  const lvl = (coach().sessions || 0) >= 5 || st.sets >= 110 ? 'Avancé' : st.sets >= 60 ? 'Intermédiaire' : 'Débutant';
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => { WEEK = false; render(); }, 'Retour'), h('div', { class: 'f-title' }, 'Mon programme'), h('span', { class: 'circ-ph' })),
    h('section', { class: 'mt-hero' }, figs(st), h('p', { class: 'mt-sum' }, lvl), h('div', { class: 'mt-stats' }, `${progs.length} séances · ${st.muscles} muscles · ${st.sets} séries`)),
    progCard([...new Set(progs.flatMap(n => progExs(n).map(e => e.name)))]));
  progs.forEach(n => { const m = progMeta(n) || {}, s = progStats([n]), day = m.day, done = day != null ? doneOn(n, addDays(mon, day)) : doneOn(n, mon, today());
    w.append(h('div', { class: 'wk-card' }, h('button', { type: 'button', class: 'wk-main', onclick: () => { WEEK = false; RECAP = n; render(); scrollTo(0, 0); } },
      h('div', { class: 'wk-fig' }, figSVG(s.mains.some(x => sideOf(x) === 'back') && !s.mains.some(x => sideOf(x) === 'front') ? 'back' : 'front', s.mains, s.secs)),
      h('small', {}, day != null ? DAYS[day] : 'Sans jour'), h('b', {}, n), h('span', {}, `${s.sets} séries`), h('span', { class: 'stamp ' + (done ? '' : 'no') }, done ? 'Fait' : 'Pas fait')),
      h('button', { type: 'button', class: 'mu-go', 'aria-label': 'Démarrer', onclick: () => { WEEK = false; startProg(n); } }, SVG('<path d="M8 5l11 7-11 7z"/>')))); });
  return w;
}

function viewMuscu() {
  const p = coach();
  if (!p.trainDone && !document.querySelector('.ov')) setTimeout(() => trainingConcept(() => recordFlow(render, 2), () => saveCoach({ ...coach(), trainDone: true })), 0);
  if (PED) return PED.idx == null ? programView() : exerciseEditView();
  if (rdraft) { const w = routineEditor(); w.classList.add('mu', 'redit');
    const add = cta('+ Ajouter depuis la bibliothèque', () => pickExos(es => { rdraft.exercises = rdraft.exercises.filter(e => e.name.trim()); es.forEach(e => rdraft.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: null, reps: null })) })); render(); }));
    const t = w.querySelector('.card') || w.lastChild; t.parentNode.insertBefore(add, t); return w; }
  if (draft) return draft.list ? sessionView() : focusView();
  if (RECAP && progList().includes(RECAP)) return programRecap(RECAP);
  if (WEEK) return weekView();
  RECAP = null; return muscuToday();
}
