"use strict";
/* ====== Fiche détaillée d'un exercice (photos et exécution de free-exercise-db) ====== */
const TR = { level: { beginner: 'Débutant', intermediate: 'Intermédiaire', expert: 'Avancé' },
  equip: { barbell: 'Barre', dumbbell: 'Haltères', machine: 'Machine', other: 'Autre', 'body only': 'Poids du corps', cable: 'Poulie', 'e-z curl bar': 'Barre EZ', kettlebells: 'Kettlebell', 'medicine ball': 'Médecine-ball' },
  force: { push: 'Poussée', pull: 'Tirage', static: 'Statique (gainage)' } };
function exoDetail(name, onAdd) {
  const info = exoInfo(name), db = (typeof EXODB !== 'undefined' && EXODB[name]) || {}, cfg = exCfg(name);
  const poly = info ? info.type === 'p' : db.mech === 'compound';
  const main = libMuscle(name) || (muscleOf(name) === 'Dos' ? 'Dorsaux' : muscleOf(name)), secs = secOf(name, main, poly).filter(m => m !== main);
  const ov = overlay('flow exd');
  const hist = sessionsOf(name), best = hist.length ? hist.reduce((a, b) => b.est > a.est ? b : a) : null, last = hist[hist.length - 1];
  const bestSet = best ? best.sets.reduce((a, b) => e1rm(b.weight, b.reps) > e1rm(a.weight, a.reps) ? b : a) : null;
  const im = exoImgs(name), shots = h('div', { class: 'exd-shots' }, im.map((f, k) => h('figure', {}, h('img', { src: '/exo/' + f, alt: '' }), h('figcaption', {}, 'Position ' + (k + 1)))));
  const rowI = (k, v) => v ? h('div', { class: 'cb-r' }, h('span', {}, k), h('b', {}, v)) : '';
  ov.append(h('div', { class: 'f-in' },
    h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Exercice'), onAdd ? circBtn('chev', () => { ov.close(); onAdd(); }, 'Ajouter') : h('span', { class: 'circ-ph' })),
    exoHero(h('div', { class: 'fo-hero pe-hero' }, h('div', { class: 'pe-hero-in' }, h('h2', { class: 'fo-name' }, name), h('div', { class: 'pe-type' }, poly ? 'Polyarticulaire' : 'Isolation'),
      info && !info.mine ? h('span', { class: 'badge' }, '★ Recommandé') : info && info.mine ? h('span', { class: 'badge mine' }, 'Mon exo') : '')), name),
    main ? [h('div', { class: 'fo-k' }, 'Muscles'), h('div', { class: 'mts' }, muscleTile(main, 'main'), ...secs.slice(0, 2).map(m => muscleTile(m, 'sec')))] : '',
    h('div', { class: 'fo-k' }, 'En bref'),
    h('div', { class: 'cbox' }, rowI('Type', poly ? 'Polyarticulaire' : 'Isolation'), rowI('Mouvement', TR.force[db.force]), rowI('Matériel', TR.equip[db.equip] || db.equip), rowI('Niveau', TR.level[db.level]),
      rowI('Répétitions conseillées', `${cfg.rep_min} – ${cfg.rep_max}`), rowI('Repos conseillé', poly ? '3 – 5 min' : '1 min 30 – 2 min'), rowI('Effort', '0 – 2 RIR')),
    im.length ? [h('div', { class: 'fo-k' }, 'Exécution'), shots] : '',
    db.steps && db.steps.length ? [h('div', { class: 'fo-k row-k' }, h('span', {}, 'Étapes'), h('small', {}, 'en anglais, free-exercise-db')),
      h('ol', { class: 'exd-steps' }, db.steps.map(t => h('li', {}, t)))] : h('p', { class: 'note' }, 'Pas de description pour cet exercice.'),
    cfg.setup ? [h('div', { class: 'fo-k' }, 'Mon réglage'), h('p', { class: 'note' }, cfg.setup)] : '',
    h('div', { class: 'fo-k' }, 'Mon historique'),
    hist.length ? h('div', { class: 'cbox' }, rowI('Séances', String(hist.length)), rowI('Dernière fois', `${fmtDate(last.date)} · ${sets2txt(last.sets)}`),
      rowI('Meilleure série', bestSet ? `${bestSet.reps} × ${fmt(bestSet.weight, 2)} kg` : ''), rowI('1RM estimé', best ? `${fmt(best.est, 1)} kg` : ''))
      : h('p', { class: 'note' }, 'Tu n’as pas encore fait cet exercice.'),
    onAdd ? h('div', { class: 'f-foot' }, cta('Ajouter cet exercice', () => { ov.close(); onAdd(); })) : '',
    db.en ? h('p', { class: 'exd-src' }, `Photos et étapes : free-exercise-db (domaine public), fiche « ${db.en} ».`) : ''));
  const ok = ov.querySelector('.pg-bar > .circ:last-child'); if (onAdd && ok) ok.replaceChildren(SVG('<path d="M12 5v14M5 12h14"/>'));
}

/* ====== Bibliothèque d'exercices par muscle ====== */
// p = polyarticulaire (repos 3 min, 5–10 reps) · i = isolation (repos 1 min 30, 8–15 reps)
const LIB_MUSCLES = ['Pectoraux', 'Épaules', 'Dorsaux', 'Trapèzes', 'Biceps', 'Triceps', 'Avant-bras', 'Abdos', 'Lombaires', 'Fessiers', 'Quadriceps', 'Ischios', 'Adducteurs', 'Mollets'];
const LIB = {
  'Pectoraux': 'p Développé couché barre|p Développé couché haltères|p Développé incliné barre|p Développé incliné haltères|p Développé incliné (Smith machine)|p Développé décliné barre|p Développé couché machine|p Dips (buste penché)|p Pompes|i Écarté haltères|i Écarté incliné haltères|i Pec fly (machine)|i Écarté poulie vis-à-vis|i Écarté poulie basse',
  'Épaules': 'p Développé militaire barre|p Développé haltères assis|p Développé épaules machine|p Développé Arnold|i Élévations latérales haltères|i Élévations latérales poulie|i Élévations latérales machine|i Élévations frontales|i Oiseau haltères|i Reverse pec deck|i Face pull',
  'Dorsaux': 'p Tractions pronation|p Tractions supination|p Tirage vertical prise large|p Tirage vertical prise serrée|p Tirage vertical prise serrée (V)|p Rowing barre|p Rowing haltère unilatéral|p Rowing poulie assis|p Rowing T-bar|p Rowing machine|p Rowing poulie prise large|p Rowing poulie prise serrée (V)|p Rowing prise large|i Pull-over poulie|i Tirage bras tendus',
  'Trapèzes': 'i Shrug barre|i Shrug haltères|i Shrug machine|p Rowing menton|i Shrug poulie',
  'Biceps': 'i Curl barre|i Curl barre EZ|i Curl haltères|i Curl incliné haltères|i Curl marteau|i Curl marteau poulie|i Curl marteau barre|i Curl haltères assis|i Curl pupitre|i Curl poulie|i Curl concentré|i Curl Bayesian (poulie)',
  'Triceps': 'p Dips (buste droit)|p Développé couché prise serrée|i Extension triceps poulie haute (corde)|i Extension triceps poulie haute (barre)|i Barre au front|i Extension nuque haltère|i Extension nuque poulie|i Kickback poulie',
  'Avant-bras': 'i Curl poignets|i Curl poignets inversé|i Curl inversé barre|i Farmer walk|i Suspension barre fixe',
  'Abdos': 'i Crunch|i Crunch lesté|i Crunch décliné|i Crunch poulie|i Crunch machine|i Relevé de jambes suspendu|i Relevé de jambes chaise romaine|i Roue abdominale|i Gainage|i Gainage latéral|i Rotation poulie (woodchop)',
  'Lombaires': 'i Extension lombaire (banc 45°)|i Extension lombaire machine|i Good morning|i Superman',
  'Fessiers': 'p Hip thrust barre|p Hip thrust machine|p Fentes bulgares|p Fentes marchées|i Abduction machine|i Kickback poulie (fessiers)|i Glute bridge',
  'Quadriceps': 'p Squat barre|p Squat avant|p Hack squat|p Presse à cuisses|p Squat Smith machine|p Fentes avant|p Goblet squat|i Leg extension|i Sissy squat',
  'Ischios': 'p Soulevé de terre roumain|p Soulevé de terre jambes tendues|p Soulevé de terre|i Leg curl allongé|i Leg curl assis|i Leg curl debout unilatéral|i Nordic curl',
  'Adducteurs': 'i Adduction machine|i Adduction poulie|p Squat sumo|i Gainage Copenhague',
  'Mollets': 'i Mollets debout machine|i Mollets assis|i Mollets à la presse|i Mollets Smith machine|i Mollets unilatéral haltère',
};
const LIBX = Object.entries(LIB).flatMap(([m, s]) => s.split('|').map(x => ({ name: x.slice(2), muscle: m, type: x[0] })));
const myExos = () => live('settings').filter(d => d.key.startsWith('myex:')).map(d => ({ name: d.key.slice(5), muscle: d.data.muscle, type: d.data.type || 'i', mine: true }));
const allExos = () => [...LIBX, ...myExos()];
const exoInfo = n => allExos().find(e => e.name === n);
// fourchettes de reps par type : polyarticulaire 8–12 (+2,5 kg), isolation 8–15 (+1 kg)
const REP_TYPES = { p: { rep_min: 8, rep_max: 12, increment: 2.5 }, i: { rep_min: 8, rep_max: 15, increment: 1 } };
const exoType = (n, t) => t || (exoInfo(n) || {}).type || (((D.exercises.get(n) || {}).data || {}).rest >= 150 ? 'p' : 'i');
function repDefault(n, t) { return { ...REP_TYPES[exoType(n, t) === 'p' ? 'p' : 'i'] }; }
// muscle : celui de la bibliothèque passe avant la devinette
const _muscleOf = muscleOf;
// le tableau « séries par muscle » appelle le dos « Dos » : je garde ce nom, et j'y ajoute les nouveaux groupes
['Trapèzes', 'Avant-bras', 'Lombaires', 'Adducteurs'].forEach(m => { if (!MUSCLES.includes(m)) MUSCLES.push(m); });
muscleOf = n => { const d = D.settings.get('muscle:' + n); const g = d && !d.deleted && d.data.g ? d.data.g : (exoInfo(n) || {}).muscle || _muscleOf(n); return g === 'Dorsaux' ? 'Dos' : g; };
// à l'ajout : je crée sa fiche (repos et plage de reps selon le type) si elle n'existe pas
async function ensureExo(e) {
  const cur = D.exercises.get(e.name); if (cur && !cur.deleted) return;
  await putDoc('exercises', e.name, { ...repDefault(e.name, e.type), rest: e.type === 'p' ? 180 : 90 });
}
function customExoForm(onDone, preset) {
  const ov = overlay('flow'), x = { name: preset || '', muscle: LIB_MUSCLES[0], type: 'i' };
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' },
    h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('close', () => ov.close(), 'Fermer'), h('div', { class: 'f-title' }, 'Mon exo'), h('span', { class: 'circ-ph' }))),
    h('div', { class: 'rows' }, h('div', { class: 'row' }, h('b', {}, 'Nom'), h('label', { class: 'slant wide' }, h('input', { value: x.name, placeholder: 'ex : Rowing Hammer', oninput: e => { x.name = e.target.value; } })))),
    h('div', { class: 'fo-k' }, 'Muscle'), h('div', { class: 'chips wrap' }, LIB_MUSCLES.map(m => h('button', { type: 'button', class: 'chip' + (x.muscle === m ? ' sel' : ''), onclick: () => { x.muscle = m; draw(); } }, m))),
    h('div', { class: 'fo-k' }, 'Type'), h('div', { class: 'chips' }, [['p', 'Polyarticulaire'], ['i', 'Isolation']].map(([k, t]) => h('button', { type: 'button', class: 'chip' + (x.type === k ? ' sel' : ''), onclick: () => { x.type = k; draw(); } }, t))),
    h('p', { class: 'note' }, x.type === 'p' ? 'Repos 3 min, 5 à 10 reps.' : 'Repos 1 min 30, 8 à 15 reps.'),
    h('div', { class: 'f-foot' }, cta('Créer l’exercice', async () => {
      const n = x.name.trim(); if (!n) return msg('Donne un nom à ton exercice'); if (n.length > 80) return msg('80 caractères max');
      if (LIBX.some(e => e.name.toLowerCase() === n.toLowerCase())) return msg('Cet exercice existe déjà dans la bibliothèque');
      await putDocs([['settings', 'myex:' + n, { muscle: x.muscle, type: x.type }], ['settings', 'muscle:' + n, { g: x.muscle }]]);
      await ensureExo({ name: n, type: x.type }); await loadAll(); ov.close(); onDone && onDone({ name: n, muscle: x.muscle, type: x.type });
    }))));
  draw();
}
// la bibliothèque : en page (#library) ou en sélecteur (pick → ajoute à un programme ou à la séance)
function libraryUI(host, pick) {
  const st = { m: null, q: '', sel: new Set() };
  const draw = () => {
    host.replaceChildren();
    const q = h('input', { class: 'lib-q', type: 'search', placeholder: 'Chercher un exercice', value: st.q, oninput: e => { st.q = e.target.value; list(); } });
    const tabs = h('div', { class: 'lib-m' }, ['Mes exos', ...LIB_MUSCLES].map(m => h('button', { type: 'button', class: (st.m === m ? 'on' : '') + (m === 'Mes exos' ? ' mine' : ''), onclick: () => { st.m = st.m === m ? null : m; draw(); } }, m)));
    const out = h('div', { class: 'lib-l' });
    const list = () => {
      out.replaceChildren();
      const used = new Set(S.workouts.flatMap(w => w.sets.map(s => s.exercise)));
      let xs = st.m === 'Mes exos' ? myExos() : allExos().filter(e => !st.m || e.muscle === st.m);
      const t = st.q.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      if (t) xs = allExos().filter(e => e.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(t));
      const groups = st.m || t ? [[st.m || 'Résultats', xs]] : LIB_MUSCLES.map(m => [m, xs.filter(e => e.muscle === m)]);
      if (st.m === 'Mes exos' && !xs.length) out.append(h('p', { class: 'note' }, 'Tu n’as pas encore d’exercice à toi. Crée ceux qui manquent à la bibliothèque.'));
      groups.forEach(([g, es]) => { if (!es.length) return; out.append(h('h4', { class: 'p-h' }, g));
        es.forEach(e => { const on = st.sel.has(e.name);
          const toggle = () => { on ? st.sel.delete(e.name) : st.sel.add(e.name); list(); bar(); };
          out.append(h('button', { type: 'button', class: 'row link lib-r' + (on ? ' sel' : ''), onclick: () => {
            if (!pick) return exoDetail(e.name); toggle(); } },
            exoImgs(e.name).length ? h('img', { class: 'lib-th', src: '/exo/' + exoImgs(e.name)[0], alt: '', loading: 'lazy' }) : h('span', { class: 'lib-th' }),
            h('div', { class: 'lib-tx' }, h('b', {}, e.name), h('small', {}, [e.type === 'p' ? 'Polyarticulaire' : 'Isolation', e.mine ? 'mon exo' : '', used.has(e.name) ? 'déjà fait' : ''].filter(Boolean).join(' · '))),
            pick ? h('span', { class: 'lib-act' }, h('span', { class: 'lib-i', role: 'button', 'aria-label': 'Voir la fiche', onclick: ev => { ev.stopPropagation(); exoDetail(e.name, on ? null : toggle); } }, 'i'), h('span', { class: 'lib-ck' + (on ? ' on' : '') }, on ? '✓' : '+')) : e.mine ? h('button', { type: 'button', class: 'mu-more', onclick: ev => { ev.stopPropagation();
              actions(e.name, [['Supprimer de mes exos', () => { if (confirm(`Supprimer « ${e.name} » de tes exos ? Tes séances passées le gardent.`)) delDoc('settings', 'myex:' + e.name).then(() => { loadAll(); draw(); }); }, 'danger']]); } }, '•••') : '')); }); });
      if (t && !xs.length) out.append(h('p', { class: 'note' }, `Aucun exercice « ${st.q.trim()} ».`));
    };
    const foot = h('div', { class: 'lib-foot' });
    const bar = () => { foot.replaceChildren(); if (pick && st.sel.size) foot.append(cta(`Ajouter ${st.sel.size} exercice${st.sel.size > 1 ? 's' : ''}`, async () => {
      const es = [...st.sel].map(n => exoInfo(n)).filter(Boolean); for (const e of es) await ensureExo(e); await loadAll(); pick(es); })); };
    if (!st.m && !st.q.trim()) { host.append(q, libraryGrid(m => { st.m = m; draw(); })); q.addEventListener('input', () => { if (st.q.trim()) draw(); }); const f0 = h('div', { class: 'lib-foot' }); host.append(f0); if (pick && st.sel.size) f0.append(cta(`Ajouter ${st.sel.size} exercice${st.sel.size > 1 ? 's' : ''}`, async () => { const es = [...st.sel].map(n => exoInfo(n)).filter(Boolean); for (const e of es) await ensureExo(e); await loadAll(); pick(es); })); return; }
    host.append(q, h('button', { type: 'button', class: 'lnk', onclick: () => { st.m = null; st.q = ''; draw(); } }, '‹ Tous les muscles'), tabs, cta('+ Créer mon exo', () => customExoForm(e => { if (pick) { st.sel.add(e.name); st.m = 'Mes exos'; } draw(); }, st.q.trim()), 'ghost'), out, foot);
    list(); bar();
  };
  draw();
}
function viewLibrary() { const w = h('div', { class: 'mu lib' }); libraryUI(w, null); return w; }
function pickExos(onPick) {
  const ov = overlay('flow lib-ov'), host = h('div', { class: 'f-in mu lib' });
  ov.append(h('div', { class: 's-head' }, circBtn('close', () => ov.close(), 'Fermer'), h('div', { class: 'f-title' }, 'Bibliothèque d’exercices'), h('span', { class: 'circ-ph' })), host);
  libraryUI(host, es => { ov.close(); onPick(es); });
}

/* ====== Silhouette : muscles colorés (principal orange, secondaires or) ====== */
const FIG = {
  front: { base: '<circle cx="50" cy="14" r="9"/><rect x="45" y="22" width="10" height="8" rx="3"/><rect x="30" y="30" width="40" height="62" rx="9"/><ellipse cx="39" cy="168" rx="6" ry="17"/><ellipse cx="61" cy="168" rx="6" ry="17"/>',
    m: { 'Épaules': '<ellipse cx="26" cy="38" rx="9" ry="8"/><ellipse cx="74" cy="38" rx="9" ry="8"/>', 'Pectoraux': '<ellipse cx="41" cy="47" rx="11" ry="9"/><ellipse cx="59" cy="47" rx="11" ry="9"/>',
      'Abdos': '<rect x="42" y="58" width="16" height="30" rx="5"/>', 'Biceps': '<ellipse cx="19" cy="58" rx="6" ry="13"/><ellipse cx="81" cy="58" rx="6" ry="13"/>',
      'Avant-bras': '<ellipse cx="15" cy="88" rx="5" ry="13"/><ellipse cx="85" cy="88" rx="5" ry="13"/>', 'Quadriceps': '<ellipse cx="38" cy="122" rx="9" ry="24"/><ellipse cx="62" cy="122" rx="9" ry="24"/>',
      'Adducteurs': '<ellipse cx="47" cy="114" rx="3" ry="14"/><ellipse cx="53" cy="114" rx="3" ry="14"/>' } },
  back: { base: '<circle cx="50" cy="14" r="9"/><rect x="45" y="22" width="10" height="8" rx="3"/><rect x="30" y="30" width="40" height="62" rx="9"/>',
    m: { 'Trapèzes': '<path d="M38 30h24l-12 22z"/>', 'Dorsaux': '<path d="M34 40l12 12v22l-10-6zM66 40l-12 12v22l10-6z"/>', 'Lombaires': '<rect x="43" y="74" width="14" height="14" rx="4"/>',
      'Épaules': '<ellipse cx="26" cy="38" rx="9" ry="8"/><ellipse cx="74" cy="38" rx="9" ry="8"/>', 'Triceps': '<ellipse cx="19" cy="58" rx="6" ry="13"/><ellipse cx="81" cy="58" rx="6" ry="13"/>',
      'Avant-bras': '<ellipse cx="15" cy="88" rx="5" ry="13"/><ellipse cx="85" cy="88" rx="5" ry="13"/>', 'Fessiers': '<ellipse cx="42" cy="98" rx="9" ry="9"/><ellipse cx="58" cy="98" rx="9" ry="9"/>',
      'Ischios': '<ellipse cx="40" cy="130" rx="9" ry="19"/><ellipse cx="60" cy="130" rx="9" ry="19"/>', 'Mollets': '<ellipse cx="39" cy="169" rx="6" ry="17"/><ellipse cx="61" cy="169" rx="6" ry="17"/>' } } };
// silhouettes de react-body-highlighter : je recadre sur le muscle pour les tuiles
const HAS_BODY = typeof BODY !== 'undefined';
const sideOf = m => HAS_BODY ? (BODY.front.some(x => x[0] === m) && !['Trapèzes', 'Triceps', 'Avant-bras', 'Mollets'].includes(m) ? 'front' : BODY.back.some(x => x[0] === m) ? 'back' : 'front')
  : (FIG.front.m[m] && !['Épaules', 'Avant-bras'].includes(m) ? 'front' : FIG.back.m[m] ? 'back' : 'front');
function cropBox(side, m) {
  const xs = [], ys = [];
  BODY[side].filter(x => x[0] === m).forEach(([, p]) => { const n = p.trim().split(/\s+/).map(Number); for (let i = 0; i < n.length; i += 2) { xs.push(n[i]); ys.push(n[i + 1]); } });
  if (!xs.length) return '0 0 1000 2000';
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, sz = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.35 + 80;
  return `${Math.round(cx - sz / 2)} ${Math.round(cy - sz / 2)} ${Math.round(sz)} ${Math.round(sz)}`;
}
function figSVG(side, main, sec, crop) {
  const mains = Array.isArray(main) ? main : main ? [main] : [], secs = sec || [];
  const col = m => mains.includes(m) ? 'mm' : secs.includes(m) ? 'ms' : 'm0';
  const el = document.createElement('div'); el.className = 'fig';
  if (!HAS_BODY) {
    const F = FIG[side]; el.innerHTML = `<svg viewBox="0 0 100 195"><g class="m0">${F.base}</g>${Object.entries(F.m).map(([m, x]) => `<g class="${col(m)}">${x}</g>`).join('')}</svg>`; return el;
  }
  el.innerHTML = `<svg viewBox="${crop ? cropBox(side, crop) : '0 0 1000 2000'}">${BODY[side].map(([m, p]) => `<polygon points="${p}" class="${m ? col(m) : 'm0 mh'}"/>`).join('')}</svg>`;
  return el;
}
// photos d'exercices (free-exercise-db) : les deux positions en alternance
const exoImgs = n => (typeof EXODB !== 'undefined' && EXODB[n] && EXODB[n].img) || [];
function exoHero(el, n) {
  const im = exoImgs(n); if (!im.length) return el;
  const a = h('img', { class: 'xh', src: '/exo/' + im[0], alt: '' }), b = im[1] ? h('img', { class: 'xh b', src: '/exo/' + im[1], alt: '' }) : null;
  el.classList.add('has-img'); el.prepend(...[a, b].filter(Boolean));
  return el;
}
const muscleTile = (m, role, onclick) => h('button', { type: 'button', class: 'mt', onclick }, h('div', { class: 'mt-i' }, figSVG(sideOf(m), role === 'sec' ? null : m, role === 'sec' ? [m] : [], m)), h('b', {}, m), role ? h('small', {}, role === 'sec' ? 'Secondaire' : 'Principal') : '');
// muscles secondaires d'un exercice polyarticulaire
const SECOND = { 'Pectoraux': ['Épaules', 'Triceps'], 'Épaules': ['Triceps', 'Trapèzes'], 'Dorsaux': ['Biceps', 'Trapèzes'], 'Quadriceps': ['Fessiers', 'Adducteurs'], 'Ischios': ['Fessiers', 'Lombaires'], 'Fessiers': ['Quadriceps', 'Ischios'], 'Triceps': ['Pectoraux', 'Épaules'], 'Trapèzes': ['Épaules'], 'Adducteurs': ['Fessiers'] };
const secOf = (n, m, poly) => { const x = typeof EXODB !== 'undefined' && EXODB[n]; if (x && x.sec.length) return x.sec.filter(k => k !== m); return poly ? SECOND[m] || [] : []; };
const libMuscle = n => { const d = D.settings.get('muscle:' + n); return d && !d.deleted && d.data.g ? d.data.g : (exoInfo(n) || {}).muscle || null; };
