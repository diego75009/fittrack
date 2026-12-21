"use strict";
/* ====== Vibrations : iPhone ======
   Safari sur iPhone n'a pas navigator.vibrate. Sur iOS 18, basculer un interrupteur (<input switch>)
   joue un petit retour haptique du système : je m'en sers en secours, une impulsion par vibration demandée. */
(() => {
  if ('vibrate' in navigator) return;
  let lab = null;
  const tick = () => { try { if (!lab) { const id = 'hpt' + Date.now(), i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.id = id;
    lab = document.createElement('label'); lab.htmlFor = id; lab.style.cssText = i.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-9px;top:-9px';
    document.body.append(i, lab); } lab.click(); } catch (e) { } };
  navigator.vibrate = p => { const a = Array.isArray(p) ? p : [p]; let t = 0; a.forEach((ms, k) => { if (k % 2 === 0 && ms > 0) setTimeout(tick, t); t += ms; }); return true; };
})();

/* ====== Photos ====== */
let PH_POSE = 'face';
const POSE_L = { face: 'Face', profil: 'Profil', dos: 'Dos', autre: 'Autre' };
const kgOn = d => { const w = S.weights.find(r => r.date === d); return w ? w.kg : avgWindow(S.weights, 'kg', d, 7); };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function photoViewer(list, start) {
  let i = start, x0 = null;
  const ov = overlay('phv'), img = h('img', { class: 'phv-img', alt: '' }), cap = h('div', { class: 'phv-cap' }), cnt = h('span', { class: 'phv-n' });
  const show = () => { const p = list[i], kg = kgOn(p.date); img.src = photoSrc(p); cnt.textContent = `${i + 1} / ${list.length}`;
    cap.replaceChildren(h('b', {}, longDate(p.date) + ' ' + p.date.slice(0, 4)), h('span', {}, `${POSE_L[p.pose] || ''}${kg ? ' · ' + fmt(kg, 2) + ' kg' : ''}`), p.note ? h('small', {}, p.note) : ''); };
  const go = d => { i = (i + d + list.length) % list.length; show(); };
  img.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  img.addEventListener('touchend', e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); });
  const p0 = () => list[i];
  ov.append(h('div', { class: 'phv-top' }, circBtn('close', () => ov.close(), 'Fermer'), cnt,
      h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Options', onclick: () => actions('Photo', [
        ['Comparer avec une autre', () => { ov.close(); pickPhoto(p0(), q => comparePhotos(p0(), q)); }],
        ['Modifier la description', () => sheet('Description', p0().note || '', '', v => putDoc('photos', p0().id, { date: p0().date, pose: p0().pose, note: v.slice(0, 300) }).then(() => { p0().note = v; loadAll(); show(); }), { text: true })],
        ['Supprimer la photo', () => { if (confirm('Supprimer cette photo ? Elle disparaîtra aussi des comparaisons.')) act(() => api('DELETE', '/api/photos/' + p0().id)).then(() => ov.close()); }, 'danger']]) },
        SVG('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>', 'dots')))),
    img, list.length > 1 ? h('button', { type: 'button', class: 'phv-nav l', onclick: () => go(-1), 'aria-label': 'Précédente' }, '‹') : '',
    list.length > 1 ? h('button', { type: 'button', class: 'phv-nav r', onclick: () => go(1), 'aria-label': 'Suivante' }, '›') : '', cap);
  show();
}
function comparePhotos(a, b) {
  const [o, n] = a.date <= b.date ? [a, b] : [b, a], ko = kgOn(o.date), kn = kgOn(n.date), days = dayNum(n.date) - dayNum(o.date);
  const ov = overlay('phv cmp'), side = (p, k, t) => h('figure', {}, h('img', { src: photoSrc(p), alt: '' }), h('figcaption', {}, h('small', {}, t), h('b', {}, fmtDate(p.date)), k ? h('span', {}, fmt(k, 2) + ' kg') : ''));
  ov.append(h('div', { class: 'phv-top' }, circBtn('close', () => ov.close(), 'Fermer'), h('div', { class: 'f-title' }, 'Comparaison'),
      h('button', { type: 'button', class: 'circ', 'aria-label': 'Garder cette comparaison', onclick: () => act(() => api('POST', '/api/pairs', { a: o.id, b: n.id }), 'Comparaison gardée') }, SVG(IC.star))),
    h('div', { class: 'cmp-row' }, side(o, ko, 'Avant'), side(n, kn, 'Maintenant')),
    h('div', { class: 'cmp-sum' }, h('b', { class: 'num ' + (kn != null && ko != null ? (kn < ko ? 'g' : kn > ko ? 'o' : '') : '') }, kn != null && ko != null ? `${sign(kn - ko, 2)} kg` : '–'), h('span', {}, ` en ${days} jour${days > 1 ? 's' : ''}`)));
}
function pickPhoto(except, onPick) {
  const ov = overlay('flow'), all = S.photos.filter(p => p.pose !== 'exercise' && p.id !== except.id).sort((a, b) => cmp(b.date, a.date));
  ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Comparer avec'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'ph-grid' }, all.map(p => h('button', { type: 'button', class: 'phx-t', onclick: () => { ov.close(); onPick(p); } }, h('img', { src: photoSrc(p), alt: '', loading: 'lazy' }), h('span', {}, fmtDate(p.date).slice(0, 5)))))));
}
function addPhotos() {
  const ov = overlay('flow'), st = { date: today(), pose: PH_POSE, note: '', files: [] };
  const fin = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none', onchange: e => { st.files = [...e.target.files]; draw(); } });
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Nouvelles photos'), h('span', { class: 'circ-ph' })), fin,
    h('button', { type: 'button', class: 'nu-dash', onclick: () => fin.click() }, st.files.length ? `${st.files.length} photo${st.files.length > 1 ? 's' : ''} choisie${st.files.length > 1 ? 's' : ''} · changer` : '+ Prendre ou choisir des photos'),
    st.files.length ? h('div', { class: 'ph-grid' }, st.files.map(f => h('div', { class: 'phx-t' }, h('img', { src: URL.createObjectURL(f), alt: '' })))) : '',
    h('div', { class: 'fo-k' }, 'Pose'), h('div', { class: 'chips' }, Object.entries(POSE_L).map(([k, t]) => h('button', { type: 'button', class: 'chip' + (st.pose === k ? ' sel' : ''), onclick: () => { st.pose = k; draw(); } }, t))),
    h('div', { class: 'fo-k' }, 'Date'), h('input', { class: 'qa-name', type: 'date', value: st.date, max: today(), oninput: e => { st.date = e.target.value; } }),
    h('div', { class: 'fo-k' }, 'Description'), h('input', { class: 'qa-name', placeholder: 'Facultatif — lumière, moment, remarque…', value: st.note, oninput: e => { st.note = e.target.value; } }),
    h('div', { class: 'f-foot' }, cta('Ajouter', async () => {
      if (!st.files.length) return msg('Choisis au moins une photo');
      try { for (const f of st.files) await api('POST', '/api/photos', await prepImage(f), { 'X-Date': st.date, 'X-Pose': st.pose, 'X-Note': encodeURIComponent(st.note.trim()) });
        PH_POSE = st.pose; ov.close(); await loadAll(); render(); scheduleSync(); msg('Photos ajoutées'); } catch (e) { msg(e.message); } }))));
  draw();
}
function viewPhotos2() {
  const w = h('div', { class: 'phs' }), all = S.photos.filter(p => p.pose !== 'exercise').sort((a, b) => cmp(a.date, b.date) || cmp(a.id, b.id));
  const poses = Object.keys(POSE_L).filter(k => all.some(p => p.pose === k)); if (poses.length && !poses.includes(PH_POSE)) PH_POSE = poses[0];
  const mine = all.filter(p => p.pose === PH_POSE);
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => { location.hash = 'profil'; }, 'Retour'), h('div', { class: 'f-title' }, 'Photos'), h('button', { type: 'button', class: 'circ', 'aria-label': 'Ajouter des photos', onclick: addPhotos }, SVG(IC.plus))));
  if (!all.length) { w.append(emptyState(IC.bars, 'Aucune photo', 'Prends une photo de face, de profil et de dos, toujours à la même lumière : je te montrerai ton évolution.'), cta('+ Ajouter des photos', addPhotos)); return w; }
  if (poses.length > 1) w.append(h('div', { class: 'ctabs' }, poses.map(k => h('button', { type: 'button', class: k === PH_POSE ? 'on' : '', onclick: () => { PH_POSE = k; render(); } }, POSE_L[k]))));
  if (mine.length >= 2) { const a = mine[0], b = mine[mine.length - 1], ka = kgOn(a.date), kb = kgOn(b.date), days = dayNum(b.date) - dayNum(a.date);
    w.append(h('section', { class: 'ph-hero', onclick: () => comparePhotos(a, b) },
      h('div', { class: 'cmp-row' }, ...[[a, ka, 'Début'], [b, kb, 'Maintenant']].map(([p, k, t]) => h('figure', {}, h('img', { src: photoSrc(p), alt: '' }), h('figcaption', {}, h('small', {}, t), h('b', {}, fmtDate(p.date)), k ? h('span', {}, fmt(k, 2) + ' kg') : '')))),
      h('div', { class: 'cmp-sum' }, h('b', { class: 'num ' + (kb != null && ka != null ? (kb < ka ? 'g' : kb > ka ? 'o' : '') : '') }, kb != null && ka != null ? `${sign(kb - ka, 2)} kg` : '–'), h('span', {}, ` en ${days} jours · ${mine.length} photos`)))); }
  else if (mine.length === 1) w.append(h('p', { class: 'note' }, 'Encore une photo de cette pose et je te montre l’avant / maintenant.'));
  w.append(cta('+ Ajouter des photos', addPhotos, 'ghost'));
  const pairs = S.pairs.map(q => ({ ...q, pa: S.photos.find(x => x.id === q.a), pb: S.photos.find(x => x.id === q.b) })).filter(q => q.pa && q.pb);
  if (pairs.length) { w.append(h('div', { class: 'fo-k' }, 'Mes comparaisons'));
    w.append(h('div', { class: 'ph-pairs' }, pairs.map(q => h('div', { class: 'ph-pair' }, h('button', { type: 'button', onclick: () => comparePhotos(q.pa, q.pb) }, h('img', { src: photoSrc(q.pa), alt: '' }), h('img', { src: photoSrc(q.pb), alt: '' })),
      h('div', { class: 'ph-pair-t' }, h('span', {}, `${fmtDate(q.pa.date).slice(0, 5)} → ${fmtDate(q.pb.date).slice(0, 5)}`), h('button', { type: 'button', class: 'lnk muted', onclick: () => { if (confirm('Retirer cette comparaison ? Les photos restent.')) act(() => api('DELETE', '/api/pairs/' + q.id)); } }, 'Retirer')))))); }
  const byM = {}; all.slice().reverse().forEach(p => { const m = p.date.slice(0, 7); (byM[m] = byM[m] || []).push(p); });
  const flat = all.slice().reverse();
  Object.entries(byM).forEach(([m, ps]) => { w.append(h('div', { class: 'fo-k' }, `${MOIS[+m.slice(5) - 1]} ${m.slice(0, 4)}`),
    h('div', { class: 'ph-grid' }, ps.map(p => h('button', { type: 'button', class: 'phx-t', onclick: () => photoViewer(flat, flat.indexOf(p)) }, h('img', { src: photoSrc(p), alt: '', loading: 'lazy' }), h('span', {}, `${fmtDate(p.date).slice(0, 5)} · ${POSE_L[p.pose] || ''}`))))); });
  return w;
}

/* ====== Progression ====== */
// volume par muscle et par semaine, d'après ton programme (les séries prévues), lu avec ton concept : 3–5 maintien, 6–12 modéré, 13+ priorité
const VOL = n => n >= 13 ? ['Priorité', 'v3'] : n >= 6 ? ['Modéré', 'v2'] : n >= 3 ? ['Maintenance', 'v1'] : n > 0 ? ['Sous la maintenance', 'v0'] : ['Rien', ''];
function volFig(side, per) {
  const el = document.createElement('div'); el.className = 'fig vol';
  el.innerHTML = `<svg viewBox="0 0 1000 2000">${BODY[side].map(([m, p]) => `<polygon points="${p}" class="${m ? VOL(per[m] || 0)[1] || 'm0' : 'm0 mh'}"/>`).join('')}</svg>`;
  return el;
}
function spark(vals) {
  if (vals.length < 2) return h('span', { class: 'spark empty' });
  const lo = Math.min(...vals), hi = Math.max(...vals), W = 120, H = 34, pts = vals.map((v, i) => `${(i / (vals.length - 1) * W).toFixed(1)},${(H - 3 - (hi > lo ? (v - lo) / (hi - lo) : .5) * (H - 6)).toFixed(1)}`);
  const el = document.createElement('span'); el.className = 'spark'; el.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`; return el;
}
let PR_VIEW = 'muscles';
function viewProgress2() {
  const w = h('div', { class: 'prg' }), st = progStats(progList());
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => { location.hash = 'workouts'; }, 'Retour'), h('div', { class: 'f-title' }, 'Progression'), circBtn('info', openSources, 'Mes sources')),
    h('div', { class: 'ctabs' }, [['muscles', 'Mes muscles'], ['exos', 'Mes exercices'], ['records', 'Mes records']].map(([k, t]) => h('button', { type: 'button', class: k === PR_VIEW ? 'on' : '', onclick: () => { PR_VIEW = k; render(); } }, t))));
  if (PR_VIEW === 'muscles') {
    w.append(h('section', { class: 'mt-hero' }, h('div', { class: 'pg-figs' }, volFig('front', st.per), volFig('back', st.per)),
      h('div', { class: 'vol-leg' }, [['v1', 'Maintenance 3–5'], ['v2', 'Modéré 6–12'], ['v3', 'Priorité 13+']].map(([c, t]) => h('span', {}, h('i', { class: c }), t))),
      h('p', { class: 'mt-stats' }, `${st.sets} séries par semaine · ${Object.keys(st.per).length} muscles travaillés`)));
    w.append(h('div', { class: 'fo-k' }, 'Séries par muscle et par semaine'));
    LIB_MUSCLES.forEach(m => { const n = st.per[m] || 0, [lab, cls] = VOL(n);
      w.append(h('div', { class: 'vol-r' }, h('div', { class: 'vol-t' }, h('b', {}, m), h('small', { class: cls }, lab)), h('div', { class: 'vol-bar' }, h('i', { class: cls, style: `width:${Math.min(100, n / 20 * 100)}%` }), h('em', { style: 'left:15%' }), h('em', { style: 'left:30%' }), h('em', { style: 'left:65%' })), h('b', { class: 'num' }, String(n)))); });
    w.append(h('p', { class: 'note' }, 'Compté sur les séries prévues dans tes séances, pour le muscle principal de chaque exercice. Les repères viennent de ton concept d’entraînement.'));
  } else if (PR_VIEW === 'exos') {
    const names = [...new Set(S.workouts.flatMap(x => x.sets.map(s => s.exercise)))];
    const rows = names.map(n => { const ss = sessionsOf(n); return { n, ss, last: ss[ss.length - 1], best: Math.max(...ss.map(s => s.est)), p: exProg(n) }; }).sort((a, b) => cmp(b.last.date, a.last.date));
    if (!rows.length) w.append(emptyState(IC.bars, 'Rien encore', 'Enregistre des séances : je suivrai chaque exercice.'));
    rows.forEach(r => { const im = exoImgs(r.n);
      w.append(h('button', { type: 'button', class: 'prg-ex', onclick: () => exProgress(r.n) }, im.length ? h('img', { class: 'lib-th', src: '/exo/' + im[0], alt: '', loading: 'lazy' }) : h('span', { class: 'lib-th' }),
        h('div', { class: 'lib-tx' }, h('b', {}, r.n), h('small', {}, `${r.ss.length} séance${r.ss.length > 1 ? 's' : ''} · dernière le ${fmtDate(r.last.date).slice(0, 5)}`)),
        h('div', { class: 'prg-r' }, h('span', { class: r.p ? (r.p.pct >= 0 ? 'g' : 'o') : 'muted' }, spark(r.ss.slice(-12).map(s => s.est))), h('small', { class: r.p ? (r.p.pct >= 0 ? 'g' : 'o') : 'muted' }, r.p ? `${r.p.pct >= 0 ? '+' : '−'}${fmt(Math.abs(r.p.pct), 1)} %` : 'Pas assez')))); });
  } else {
    const recs = [...new Set(S.workouts.flatMap(x => x.sets.map(s => s.exercise)))].map(n => { const ss = sessionsOf(n); let b = null, bd = null;
      ss.forEach(s => s.sets.forEach(t => { if (!b || e1rm(t.weight, t.reps) > e1rm(b.weight, b.reps)) { b = t; bd = s.date; } })); return { n, b, bd, est: b ? e1rm(b.weight, b.reps) : 0 }; }).filter(r => r.b).sort((a, b) => cmp(b.bd, a.bd));
    recs.forEach(r => w.append(h('button', { type: 'button', class: 'prg-ex', onclick: () => exProgress(r.n) }, h('span', { class: 'rec-ic' }, '★'),
      h('div', { class: 'lib-tx' }, h('b', {}, r.n), h('small', {}, `le ${fmtDate(r.bd)}`)), h('div', { class: 'prg-r' }, h('b', { class: 'num' }, `${r.b.reps} × ${fmt(r.b.weight, 2)}`), h('small', {}, `1RM ${fmt(r.est, 1)} kg`)))));
  }
  return w;
}
function exProgress(n) {
  const ss = sessionsOf(n), cfg = exCfg(n), ov = overlay('flow');
  const W = 320, H = 150, vals = ss.map(s => s.est), lo = Math.min(...vals) * .95, hi = Math.max(...vals) * 1.02;
  const xy = (v, i) => [(ss.length > 1 ? i / (ss.length - 1) : .5) * (W - 20) + 10, H - 14 - (hi > lo ? (v - lo) / (hi - lo) : .5) * (H - 34)];
  const chart = document.createElement('div'); chart.className = 'prg-chart';
  chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><polyline points="${vals.map((v, i) => xy(v, i).join(',')).join(' ')}" fill="none" stroke="#e8c062" stroke-width="3" stroke-linejoin="round"/>${vals.map((v, i) => { const [x, y] = xy(v, i); return `<circle cx="${x}" cy="${y}" r="${ss[i].pr ? 5 : 3}" fill="${ss[i].pr ? '#f0973a' : '#e8c062'}"/>`; }).join('')}<text x="10" y="12" fill="#8f8b84" font-size="11">${fmt(hi, 0)} kg</text><text x="10" y="${H - 2}" fill="#8f8b84" font-size="11">${fmt(lo, 0)} kg</text></svg>`;
  const rmin = h('input', { inputmode: 'numeric', value: cfg.rep_min }), rmax = h('input', { inputmode: 'numeric', value: cfg.rep_max }), inc = h('input', { inputmode: 'decimal', value: String(cfg.increment).replace('.', ',') });
  const sg = suggest(n, -1, '9999-12-31');
  ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => { ov.close(); render(); }, 'Retour'), h('div', { class: 'f-title trunc' }, n), circBtn('info', () => exoDetail(n), 'Fiche')),
    h('div', { class: 'fo-k' }, '1RM estimé, séance par séance'), chart, h('p', { class: 'note' }, 'Point orange : un record ce jour-là.'),
    sg ? h('div', { class: 'cbox' }, h('p', { class: 'cb-h' }, h('b', {}, 'Prochaine séance')), h('p', { class: 'cb-f big' }, sg.goal)) : '',
    h('div', { class: 'fo-k' }, 'Mes séances'),
    h('div', { class: 'prg-hist' }, ss.slice().reverse().map(s => h('div', { class: 'prg-h' }, h('div', {}, h('b', {}, fmtDate(s.date)), h('small', {}, s.name)), h('span', {}, sets2txt(s.sets)), h('b', { class: 'num' + (s.pr ? ' o' : '') }, fmt(s.est, 1))))),
    h('div', { class: 'fo-k' }, 'Réglages de l’exercice'),
    h('div', { class: 'rows' }, h('div', { class: 'row' }, h('b', {}, 'Reps visées'), h('div', { class: 'chips' }, h('label', { class: 'slant' }, rmin), h('label', { class: 'slant' }, rmax))),
      h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Incrément'), h('small', {}, 'quand tu atteins le haut de la fourchette')), h('label', { class: 'slant' }, inc, h('span', {}, 'kg')))),
    cta('Enregistrer les réglages', () => act(() => api('POST', '/api/exercises', { name: n, rep_min: rmin.value, rep_max: rmax.value, increment: String(inc.value).replace(',', '.') }), 'Enregistré'), 'ghost')));
}

/* ====== Calories selon les pas ====== */
function viewSteps2() {
  const d = today(), p = coach(), np = nutriProfile(), base = num(p.kcal) || num(np.base), ref = num(p.steps) || num(np.refSteps) || 15000;
  const x = dayData(d), steps = x.steps ?? ref, bonus = Math.round((steps - ref) * kcalPerStep()), per1000 = Math.round(kcalPerStep() * 1000), w = h('div', { class: 'stp' });
  const setSteps = v => setDay(d, { steps: Math.max(0, Math.min(200000, Math.round(v))) }).then(render);
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => { location.hash = 'profil'; }, 'Retour'), h('div', { class: 'f-title' }, 'Calories selon les pas'), circBtn('info', openSources, 'Mes sources')));
  if (!base) { w.append(emptyState(IC.bars, 'Pas d’objectif', 'Fais tes réglages pour que je calcule tes calories du jour.'), cta('Faire mes réglages', () => nutritionFlow(render, 0))); return w; }
  w.append(h('section', { class: 'stp-hero' }, h('div', { class: 'mp-k' }, 'Ton objectif aujourd’hui'),
    h('div', { class: 'mp-big' }, h('b', { class: 'num teal' }, String(base + bonus)), h('span', {}, ' kcal')),
    h('p', { class: 'mp-why' }, steps === ref ? `Ta base : ${base} kcal, pile à ton cap de ${ref} pas.`
      : [`${base} kcal de base à ${ref} pas, `, h('b', { class: bonus > 0 ? 'g' : 'o' }, `${bonus >= 0 ? '+' : '−'}${Math.abs(bonus)} kcal`), ` pour tes ${Math.abs(steps - ref)} pas ${steps > ref ? 'en plus' : 'en moins'}.`])));
  w.append(h('div', { class: 'fo-k' }, 'Mes pas aujourd’hui'),
    h('div', { class: 'stp-row' }, h('button', { type: 'button', class: 'stp-b', onclick: () => setSteps(steps - 1000), 'aria-label': 'Moins 1000 pas' }, '−'),
      h('button', { type: 'button', class: 'stp-v', onclick: () => sheet('Pas aujourd’hui', steps, 'pas', v => v !== null && setSteps(v), { min: 0, max: 200000 }) }, h('b', { class: 'num gold' }, String(steps)), h('small', {}, `sur ${ref}`)),
      h('button', { type: 'button', class: 'stp-b', onclick: () => setSteps(steps + 1000), 'aria-label': 'Plus 1000 pas' }, '+')),
    h('div', { class: 'mbar2 gold' }, h('i', { style: `width:${Math.min(100, steps / ref * 100)}%` })),
    x.steps == null ? h('p', { class: 'note' }, `Pas encore noté : je compte ton cap de ${ref} pas.`) : '');
  w.append(h('div', { class: 'fo-k' }, 'Comment je calcule'),
    h('div', { class: 'cbox' }, h('div', { class: 'cb-r' }, h('span', {}, 'Ta base'), h('b', {}, `${base} kcal`)), h('div', { class: 'cb-r' }, h('span', {}, 'Ton cap de pas'), h('b', {}, `${ref} pas`)),
      h('div', { class: 'cb-r' }, h('span', {}, 'Par tranche de 1000 pas'), h('b', {}, `${per1000} kcal`)), h('div', { class: 'cb-r' }, h('span', {}, 'Ta dernière pesée'), h('b', {}, lastKg() ? `${fmt(lastKg(), 2)} kg` : '–')),
      h('p', { class: 'cb-f' }, 'Ta base ne change que si tu la changes (ou si tu valides un palier). Les pas en plus ou en moins ajoutent 0,5 kcal par kg et par km, avec ta dernière pesée.')),
    cta('Changer ma base ou mon cap de pas', () => nutritionFlow(render, 4), 'ghost'));
  return w;
}

/* ====== Historique : poids, pas et calories sur une période ======
   Poids : ligne des pesées (moyenne de la période en pointillés). Pas et calories : barres, objectif du jour en trait blanc.
   Calories : un jour sans repas noté compte l'objectif (règle de l'app) → barre pâle « estimé ».
   Sur les longues périodes, une barre = une semaine (3M, 6M) ou un mois (A, Tout), en moyenne. */
let HIST_P = 0;
function historyView() {
  const ov = overlay('flow'), P = [['7J', 7], ['14J', 14], ['M', 30], ['3M', 91], ['6M', 182], ['A', 365], ['Tout', 0]];
  let sel = null;
  const first = () => { const ds = [S.weights[0]?.date, ...live('settings').filter(x => x.key.startsWith('day:')).map(x => x.key.slice(4))].filter(Boolean).sort(); return ds[0] || today(); };
  const draw = () => {
    const n = P[HIST_P][1], end = today(), start = n ? addDays(end, -(n - 1)) : first(), days = [];
    for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
    const unit = days.length > 200 ? 'm' : days.length > 60 ? 'w' : 'd', p = coach();
    // un « seau » par barre
    const key = d => unit === 'd' ? d : unit === 'w' ? addDays(d, -((new Date(d + 'T00:00:00').getDay() + 6) % 7)) : d.slice(0, 7);
    const B = []; days.forEach(d => { const k = key(d); let b = B[B.length - 1]; if (!b || b.k !== k) B.push(b = { k, days: [] }); b.days.push(d); });
    const avg = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    B.forEach(b => {
      const xs = b.days.map(d => { const x = dayData(d), g = p.nutriDone && !paused(d) ? dayTarget(d) : null; return { kg: x.kg, st: x.steps, k: x.kcal ?? g, est: x.kcal == null, g, sg: !paused(d) ? stepGoal() : null }; });
      b.kg = avg(xs.map(x => x.kg)); b.st = avg(xs.map(x => x.st)); b.kc = avg(xs.map(x => x.k)); b.g = avg(xs.map(x => x.g)); b.sg = avg(xs.map(x => x.sg));
      b.est = xs.every(x => x.est); b.part = b.days.includes(end) && unit === 'd';
    });
    const W = 360, L = 6, R = 44, cw = (W - L - R) / B.length, bw = Math.max(2, Math.min(36, cw * .66)), cx = i => L + cw * (i + .5);
    const band = hgt => sel != null ? `<rect class="hi-sel" x="${cx(sel) - cw / 2}" y="0" width="${cw}" height="${hgt}" rx="6"/>` : '';
    const bub = (x, y, txt, cls) => { const w2 = txt.length * 7.6 + 14, xx = Math.min(W - R - w2 / 2, Math.max(L + w2 / 2, x)), yy = Math.max(12, y - 16);
      return `<g class="hi-bub ${cls}"><rect x="${xx - w2 / 2}" y="${yy - 11}" width="${w2}" height="20" rx="5"/><text x="${xx}" y="${yy + 4}" text-anchor="middle">${txt}</text></g>`; };
    const svg = (hgt, inner) => { const s = SVG(band(hgt) + inner); s.setAttribute('viewBox', `0 0 ${W} ${hgt}`); s.setAttribute('class', 'hi-svg'); return s; };
    const f0 = v => v >= 10000 ? Math.round(v / 1000) + 'k' : v >= 1000 ? (Math.round(v / 100) / 10 + 'k').replace('.', ',') : String(Math.round(v));
    const tag = (y, txt, cls) => `<g class="hi-tag ${cls}"><polygon points="${L + 4},${y - 11} ${L + 106},${y - 11} ${L + 100},${y + 11} ${L - 2},${y + 11}"/><text x="${L + 12}" y="${y + 5}"><tspan class="hi-moy">MOY. </tspan>${txt}</text></g>`;
    // poids
    const ks = B.map(b => b.kg).filter(v => v != null), kA = avg(ks);
    let wSvg;
    if (ks.length) {
      const lo = Math.min(...ks), hi = Math.max(...ks), pad = Math.max(.3, (hi - lo) * .2), y0 = 24, y1 = 136, yk = v => y1 - (v - (lo - pad)) / ((hi + pad) - (lo - pad)) * (y1 - y0);
      const pts = B.map((b, i) => b.kg != null ? [cx(i), yk(b.kg)] : null).filter(Boolean);
      const last = pts[pts.length - 1], lb = B.filter(b => b.kg != null).pop();
      wSvg = svg(150, `<line class="hi-avg w" x1="${L}" x2="${W - R}" y1="${yk(kA)}" y2="${yk(kA)}"/><text class="hi-ax" x="${W - R + 6}" y="${yk(kA) + 4}">${fmt(kA, 1)}</text>
        <polyline class="hi-wl" points="${pts.map(q => q.join(',')).join(' ')}"/>${pts.map(q => `<circle class="hi-wp" cx="${q[0]}" cy="${q[1]}" r="${B.length > 40 ? 1.6 : 3}"/>`).join('')}
        ${sel == null ? `<text class="hi-last" x="${last[0]}" y="${last[1] - 10}" text-anchor="middle">${fmt(lb.kg, 2)}</text>` : ''}${tag(yk(kA) < 40 ? yk(kA) + 22 : yk(kA), fmt(kA, 2), 'w')}
        ${sel != null && B[sel].kg != null ? `<circle class="hi-wp on" cx="${cx(sel)}" cy="${yk(B[sel].kg)}" r="5"/>` + bub(cx(sel), yk(B[sel].kg), fmt(B[sel].kg, 2) + ' kg', 'w') : ''}`);
    } else wSvg = h('p', { class: 'mp-say sm' }, 'Aucune pesée sur cette période.');
    // barres (pas, calories)
    const bars = (field, goal, cls) => {
      const vs = B.map(b => b[field]).filter(v => v != null), A = avg(B.filter(b => !b.part).map(b => b[field])) ?? avg(vs);
      const mx = Math.max(1, ...vs, ...B.map(b => b[goal] || 0)) * 1.08, y1 = 140, yv = v => y1 - v / mx * (y1 - 8);
      const step = mx > 15000 ? 10000 : mx > 4000 ? 1000 * Math.ceil(mx / 4000) : 500, grid = [];
      for (let v = 0; v < mx; v += step) grid.push(v);
      const g = grid.map(v => `<line class="hi-g" x1="${L}" x2="${W - R}" y1="${yv(v)}" y2="${yv(v)}"/><text class="hi-ax" x="${W - R + 6}" y="${yv(v) + 4}">${f0(v)}</text>`).join('');
      const bs = B.map((b, i) => { const v = b[field]; if (v == null) return ''; const dim = b.part || (field === 'kc' && b.est);
        return `<rect class="hi-b ${cls}${dim ? ' dim' : ''}${sel === i ? ' sel' : ''}" x="${cx(i) - bw / 2}" y="${yv(v)}" width="${bw}" height="${Math.max(0, y1 - yv(v))}" rx="${Math.min(5, bw / 4)}"/>`; }).join('');
      const gs = B.map((b, i) => b[goal] ? `<line class="hi-goal" x1="${cx(i) - bw / 2}" x2="${cx(i) + bw / 2}" y1="${yv(b[goal])}" y2="${yv(b[goal])}"/>` : '').join('');
      const sv = sel != null ? B[sel][field] : null;
      const s = svg(150, g + bs + gs + (A != null ? `<line class="hi-avg ${cls}" x1="${L}" x2="${W - R}" y1="${yv(A)}" y2="${yv(A)}"/>` + (sel == null ? tag(Math.max(14, yv(A)), String(Math.round(A)), cls) : '') : '')
        + (sv != null ? bub(cx(sel), yv(sv), String(Math.round(sv)) + (field === 'kc' ? ' kcal' : ' pas'), cls) : ''));
      return s;
    };
    // tap sur une colonne → détail
    const hit = s => { s.addEventListener('click', e => { const r = s.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, i = Math.floor((x - L) / cw); if (i >= 0 && i < B.length) { sel = sel === i ? null : i; draw(); } }); return s; };
    const lbl = b => unit === 'd' ? [['D', 'L', 'M', 'M', 'J', 'V', 'S'][new Date(b.k + 'T00:00:00').getDay()], String(+b.k.slice(8))] : unit === 'w' ? ['', `${+b.k.slice(8)}/${+b.k.slice(5, 7)}`] : ['', ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][+b.k.slice(5) - 1]];
    const every = Math.ceil(B.length / (unit === 'd' ? 10 : 7));
    const axis = h('div', { class: 'hi-x', style: `padding:0 ${R / W * 100}% 0 ${L / W * 100}%` }, B.map((b, i) => h('span', { class: sel === i ? 'on' : '', onclick: () => { sel = sel === i ? null : i; draw(); } }, i % every && i !== B.length - 1 ? '' : [h('small', {}, lbl(b)[0]), h('b', {}, lbl(b)[1])])));
    const MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], dt = s => { const [y, m, d] = s.split('-'); return `${+d} ${MC[+m - 1]} ${y}`; };
    const sb = sel != null ? B[sel] : null;
    const detail = !sb ? h('div', { class: 'hi-det hint' }, 'Touche un jour sur un graphique : je t’affiche son poids, ses pas et ses calories.') : h('div', { class: 'hi-det' }, h('b', {}, unit === 'd' ? longDate(sb.k) : `${dt(sb.days[0])} – ${dt(sb.days[sb.days.length - 1])} (moyenne)`),
      h('div', {}, h('span', {}, 'Poids ', h('b', { class: 'num' }, sb.kg != null ? fmt(sb.kg, 2) + ' kg' : '–')),
        h('span', { class: 'gold' }, 'Pas ', h('b', { class: 'num' }, sb.st != null ? String(Math.round(sb.st)) : '–')),
        h('span', { class: 'teal' }, 'Kcal ', h('b', { class: 'num' }, sb.kc != null ? String(Math.round(sb.kc)) : '–'), sb.est && sb.kc != null ? h('small', {}, ' estimé') : '')));
    ov.replaceChildren(h('div', { class: 'f-in hi' },
      h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Historique'), h('span', { class: 'circ-ph' })),
      h('div', { class: 'ctabs hi-tabs' }, P.map((x, i) => h('button', { type: 'button', class: i === HIST_P ? 'on' : '', onclick: () => { HIST_P = i; sel = null; draw(); } }, x[0]))),
      h('div', { class: 'hi-range' }, `${dt(start)} – ${dt(end)}`), detail,
      h('div', { class: 'hi-k' }, 'Poids'), typeof wSvg.addEventListener === 'function' && wSvg.tagName === 'svg' ? hit(wSvg) : wSvg,
      h('div', { class: 'hi-k gold' }, 'Pas'), hit(bars('st', 'sg', 'gold')),
      h('div', { class: 'hi-k teal' }, 'Calories'), hit(bars('kc', 'g', 'teal')),
      axis,
      h('div', { class: 'hi-leg' }, h('span', {}, h('i', { class: 'goal' }), 'objectif'), h('span', {}, h('i', { class: 'dim' }), 'estimé ou en cours'),
        h('span', {}, unit === 'd' ? 'une barre = un jour' : unit === 'w' ? 'une barre = une semaine' : 'une barre = un mois'))));
  };
  draw();
}
