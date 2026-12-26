"use strict";
/* ====== Séance en plein écran : un exercice à la fois ====== */
// plus de chrono de repos : il continuait après la fin de la séance et ne se voit pas écran verrouillé
startRest = () => {}; restTick = () => stopRest();
const ROW = 68;
function wheel(values, cur, label, onChange) {
  const el = h('div', { class: 'wh' }), list = h('div', { class: 'wh-l' });
  values.forEach((v, i) => list.append(h('div', { class: 'wh-i', onclick: () => { el.scrollTo({ top: i * ROW, behavior: 'smooth' }); } }, label(v))));
  el.append(list);
  let idx = Math.max(0, values.indexOf(cur)), t = null;
  const mark = () => [...list.children].forEach((c, i) => c.classList.toggle('on', i === idx));
  el.addEventListener('scroll', () => { const i = clamp(Math.round(el.scrollTop / ROW), 0, values.length - 1); if (i !== idx) { idx = i; mark(); }
    clearTimeout(t); t = setTimeout(() => onChange(values[idx]), 90); }, { passive: true });
  requestAnimationFrame(() => { el.scrollTop = idx * ROW; mark(); });
  el.set = v => { idx = Math.max(0, values.indexOf(v)); el.scrollTop = idx * ROW; mark(); };
  return el;
}
const REPS = [null, ...Array.from({ length: 50 }, (_, i) => i + 1)];
const KGS = Array.from({ length: 801 }, (_, i) => i / 2);
function prevSets(ex) { let last = null; for (const x of S.workouts) { if (x.id === draft.id || x.date > draft.date) continue; if (x.sets.some(t => t.exercise === ex.name.trim())) last = x; }
  return last ? last.sets.filter(t => t.exercise === ex.name.trim()) : []; }
function focusView() {
  if (!draft.started) draft.started = Date.now();
  if (draft.cur == null) { draft.cur = 0; draft.curSet = 0; }
  if (!draft.exercises.length) { draft.list = true; return sessionView(); }
  draft.cur = clamp(draft.cur, 0, draft.exercises.length - 1);
  const ex = draft.exercises[draft.cur]; draft.curSet = clamp(draft.curSet, 0, ex.sets.length - 1);
  const s = ex.sets[draft.curSet], prev = prevSets(ex), p0 = prev[draft.curSet] || prev[prev.length - 1];
  const w = h('div', { class: 'fo' });
  const redraw = () => render();
  // en-tête : fermer · nom + durée de la séance · liste · terminer
  const clock = h('div', { class: 'fo-clock num' }), tick = () => { clock.textContent = fmtDur((Date.now() - draft.started) / 60000); };
  clearInterval(window.FOCUS_T); window.FOCUS_T = setInterval(() => { if (!draft || !document.body.contains(clock)) return clearInterval(window.FOCUS_T); tick(); }, 20000); tick();
  const doneN = draft.exercises.flatMap(e => e.sets).filter(t => t.done).length;
  w.append(h('div', { class: 'fo-head' },
    circBtn('close', () => { if (doneN && !draft.id && !confirm('Abandonner cette séance ? Rien ne sera enregistré.')) return; draft = null; stopRest(); render(); }, 'Abandonner'),
    h('div', { class: 'fo-tt' }, h('div', { class: 'f-title' }, draft.name || 'Séance libre'), clock),
    h('div', { class: 'fo-hr' }, h('button', { type: 'button', class: 'circ', 'aria-label': 'Modifier la séance', onclick: () => { draft.list = true; render(); } }, SVG('<path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M17.5 3.5l3 3L12 15l-4 1 1-4z"/>')),
      h('button', { type: 'button', class: 'circ', 'aria-label': 'Terminer la séance', onclick: () => { if (!doneN) return msg('Valide au moins une série'); if (!draft.name.trim()) draft.name = 'Séance libre'; saveSession(); } }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>')))));
  // vignettes des exercices
  const strip = h('div', { class: 'fo-strip' });
  draft.exercises.forEach((e, i) => strip.append(h('button', { type: 'button', class: 'fo-th' + (i === draft.cur ? ' on' : '') + (exoImgs(e.name).length ? ' img' : ''), onclick: () => { draft.cur = i; const k = e.sets.findIndex(t => !t.done); draft.curSet = k < 0 ? 0 : k; redraw(); } },
    exoImgs(e.name).length ? h('img', { class: 'th-img', src: '/exo/' + exoImgs(e.name)[0], alt: '' }) : '', h('span', { class: 'th-n num' }, pad(i + 1)), h('span', { class: 'th-x' }, e.name || 'Exercice'), h('span', { class: 'th-b' }, e.sets.map(t => h('i', { class: t.done ? 'd' : '' }))))));
  strip.append(h('button', { type: 'button', class: 'fo-th add', 'aria-label': 'Ajouter un exercice', onclick: () => pickExos(es => { es.forEach(e => draft.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: '', reps: '', done: false })) })); draft.cur = draft.exercises.length - es.length; draft.curSet = 0; render(); }) }, '+'));
  w.append(strip);
  requestAnimationFrame(() => { const on = strip.querySelector('.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  // l'exercice
  const mus = typeof muscleOf === 'function' ? muscleOf(ex.name.trim()) : null, cfg = exCfg(ex.name.trim()), sg = suggest(ex.name.trim(), draft.id, draft.date);
  w.append(exoHero(h('div', { class: 'fo-hero', onclick: ev => { if (!ev.target.closest('button') && ex.name) exoDetail(ex.name.trim()); } }, h('div', { class: 'fo-hero-in' }, h('h2', { class: 'fo-name' }, ex.name || 'Exercice'),
      h('button', { type: 'button', class: 'circ', 'aria-label': 'Options', onclick: () => actions(ex.name || 'Exercice', [
        ['Ajouter une série', () => { const l = ex.sets[ex.sets.length - 1]; ex.sets.push({ weight: l ? l.weight : '', reps: '', done: false }); draft.curSet = ex.sets.length - 1; redraw(); }],
        ['Retirer cette série', () => { if (ex.sets.length > 1) { ex.sets.splice(draft.curSet, 1); draft.curSet = Math.max(0, draft.curSet - 1); redraw(); } }],
        ['Réglage de la machine', () => sheet('Réglage · ' + ex.name, ex.setup ?? cfg.setup ?? '', '', v => { ex.setup = v; ex.touched = true; redraw(); }, { text: true, ph: 'Niveau de poulie, siège, repères…' })],
        ['Modifier la séance', () => { draft.list = true; render(); }]]) }, SVG('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>', 'dots')))), ex.name),
    h('div', { class: 'fo-mus' }, mus || `${cfg.rep_min}–${cfg.rep_max} reps`),
    sg ? h('p', { class: 'fo-last' }, `Dernière fois : ${sg.text}`, h('br'), h('span', {}, '→ ' + sg.goal)) : h('p', { class: 'fo-last' }, 'Première fois sur cet exercice.'),
    (ex.setup ?? cfg.setup) ? h('p', { class: 'fo-setup' }, ex.setup ?? cfg.setup) : '', (((progMeta(draft.name) || {}).ex || {})[ex.name] || {}).notes ? h('p', { class: 'fo-setup' }, progMeta(draft.name).ex[ex.name].notes) : '');
  // onglets des séries
  w.append(h('div', { class: 'fo-sets' }, ex.sets.map((t, j) => h('button', { type: 'button', class: (j === draft.curSet ? 'on ' : '') + (t.done ? 'd' : ''), onclick: () => { draft.curSet = j; redraw(); } },
    t.done ? `${t.reps}×${fmt(t.weight, 2)}` : `Série ${j + 1}`))));
  // molettes reps × kg
  if (s.weight === '' || s.weight == null) s.weight = p0 ? p0.weight : s.tw ?? (ex.sets[draft.curSet - 1] || {}).weight ?? 0; // la dernière séance d'abord, le programme seulement la première fois
  const kgv = Math.round((parseFloat(s.weight) || 0) * 2) / 2, repv = s.reps === '' || s.reps == null ? null : Math.round(parseFloat(s.reps));
  const go = h('button', { type: 'button', class: 'cta fo-go' });
  const paintGo = () => { const ok = s.reps !== '' && s.reps != null; go.disabled = !ok;
    const last = draft.curSet === ex.sets.length - 1 && draft.cur === draft.exercises.length - 1;
    go.textContent = !ok ? 'Choisis tes reps' : s.done ? 'Mettre à jour la série' : last ? 'Valider et terminer' : 'Valider la série'; };
  const wr = wheel(REPS, repv, v => v === null ? h('i', { class: 'dash' }) : String(v), v => { s.reps = v === null ? '' : v; paintGo(); });
  const wk = wheel(KGS, kgv, v => fmt(v, 1), v => { s.weight = v; });
  const typeKg = () => sheet('Charge', String(s.weight).replace('.', ','), 'kg', v => { if (v === null) return; s.weight = v; wk.set(Math.round(v * 2) / 2); }, { min: 0, max: 1000 });
  w.append(h('div', { class: 'fo-pick' }, h('div', { class: 'fp-band' }),
    h('div', { class: 'fp-col' }, wr, h('span', { class: 'fp-u' }, 'reps')), h('div', { class: 'fp-x' }, '×'),
    h('div', { class: 'fp-col kg' }, wk, h('button', { type: 'button', class: 'fp-u', onclick: typeKg }, 'kg'))));
  if (p0 || s.tr != null) w.append(h('p', { class: 'fo-hint' }, `Avant : ${p0 ? `${p0.reps} × ${fmt(p0.weight, 2)} kg` : ''}${!p0 && s.tr != null ? ` · prévu ${s.tr} reps` : ''}`));
  // RIR ressenti
  const rirs = [[0, '0'], [1, '1'], [2, '2'], ['w', 'Échauffement']];
  w.append(h('div', { class: 'fo-k' }, 'RIR ressenti'), h('div', { class: 'fo-rir' }, rirs.map(([v, t]) => h('button', { type: 'button', class: `r${v}` + (s.rir === v ? ' on' : ''), onclick: e => { s.rir = s.rir === v ? undefined : v; [...e.currentTarget.parentNode.children].forEach((b, i) => b.classList.toggle('on', rirs[i][0] === s.rir)); } }, t))));
  go.onclick = () => {
    if (s.reps === '' || s.reps == null) return;
    const was = s.done; s.done = true; if (!was) startRest(ex.name);
    const c = exCfg(ex.name.trim()), sv = ex.sets.filter(t => t.done && t.rir !== 'w');
    if (!ex.reached && ex.sets.every(t => t.done) && sv.length && sv.every(t => t.reps >= c.rep_max)) { ex.reached = true; ding(); msg(`${ex.name} : la prochaine fois, passe à ${fmt(Math.max(...sv.map(t => +t.weight)) + c.increment, 2)} kg`); }
    const pm = (progMeta(draft.name) || {}).ex || {}, nxt = draft.exercises[draft.cur + 1], prv = draft.exercises[draft.cur - 1];
    if ((pm[ex.name] || {}).superset && nxt && nxt.sets[draft.curSet] && !nxt.sets[draft.curSet].done) { draft.cur++; stopRest(); redraw(); return scrollTo(0, 0); }
    if (prv && (pm[prv.name] || {}).superset) { const k = prv.sets.findIndex(t => !t.done); if (k >= 0) { draft.cur--; draft.curSet = k; redraw(); return scrollTo(0, 0); } }
    const nx = ex.sets.findIndex((t, j) => j > draft.curSet && !t.done);
    if (nx >= 0) draft.curSet = nx;
    else { const ne = draft.exercises.findIndex((e, i) => i > draft.cur && e.sets.some(t => !t.done));
      if (ne >= 0) { draft.cur = ne; draft.curSet = draft.exercises[ne].sets.findIndex(t => !t.done); }
      else if (!was) { if (!draft.name.trim()) draft.name = 'Séance libre'; return saveSession(); } }
    redraw(); scrollTo(0, 0);
  };
  paintGo(); w.append(go);
  return w;
}

// une photo qui ne charge pas : je réessaie 2 fois, puis je la masque (plus d'icône « ? »)
document.addEventListener('error', ev => {
  const im = ev.target; if (!(im instanceof HTMLImageElement) || !/\/exo\//.test(im.src)) return;
  const n = +(im.dataset.retry || 0);
  if (n < 2) { im.dataset.retry = n + 1; setTimeout(() => { im.src = im.src.split('?')[0] + '?r=' + (n + 1) + Date.now() % 1000; }, 600 * (n + 1)); }
  else im.style.visibility = 'hidden';
}, true);
