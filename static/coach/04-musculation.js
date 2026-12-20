"use strict";
/* ====== Musculation ====== */
function actions(title, list) {
  const ov = h('div', { class: 'sh-ov', onclick: e => { if (e.target === ov) ov.remove(); } },
    h('div', { class: 'sh' }, h('div', { class: 'sh-t' }, title), ...list.map(([t, fn, cls]) => cta(t, () => { ov.remove(); fn(); }, 'ghost ' + (cls || ''))), cta('Fermer', () => ov.remove())));
  document.body.append(ov);
}
const progList = () => { const ps = []; for (const x of S.workouts) if (!ps.includes(x.name)) ps.push(x.name); for (const r of S.routines) if (!ps.includes(r.name)) ps.push(r.name);
  for (const d of live('settings')) if (d.key.startsWith('progmeta:') && !ps.includes(d.key.slice(9))) ps.push(d.key.slice(9));
  const hid = hiddenProgs(), o = n => { const m = progMeta(n); return m ? [m.day ?? 9, m.order ?? 0] : [9, 1e15]; };
  return ps.filter(n => !hid.has(n)).map((n, i) => [n, i]).sort((a, b) => { const x = o(a[0]), y = o(b[0]); return x[0] - y[0] || (x[1] === y[1] ? a[1] - b[1] : x[1] - y[1]); }).map(x => x[0]); };
const progExs = name => { const r = routineOf(name), last = S.workouts.filter(x => x.name === name).pop();
  return r ? r.exercises.map(e => ({ name: e.name, sets: e.sets.map(t => ({ ...t })) })) : last ? groupSets(last.sets).map(([n, ss]) => ({ name: n, sets: ss.map(t => ({ weight: t.weight, reps: t.reps })) })) : []; };
function startProg(name) {
  if (!progExs(name).length) return openProgram(name);
  const r = routineOf(name), last = S.workouts.filter(x => x.name === name).pop();
  draft = { id: null, date: today(), name, notes: '', duration: '',
    exercises: r ? r.exercises.map(e => ({ name: e.name, sets: e.sets.map(t => ({ weight: '', reps: '', done: false, tw: t.weight, tr: t.reps })) })) : last ? exsOf(last, false) : [] };
  render(); scrollTo(0, 0);
}
function muscuHome() {
  const w = h('div', { class: 'mu' }), progs = progList();
  w.append(h('p', { class: 'say' }, 'Quelle séance fais-tu aujourd’hui ?'));
  const list = h('div', { class: 'mu-list' });
  progs.forEach(n => {
    const exs = progExs(n), last = S.workouts.filter(x => x.name === n).pop(), nSets = sum(exs.map(e => e.sets.length));
    const menu = () => actions(n, [
      ['Modifier la séance', () => openProgram(n)],
      ['Dupliquer', () => { let nn = n + ' (copie)', k = 2; while (progs.includes(nn)) nn = `${n} (copie ${k++})`;
        act(async () => { if (progExs(n).length) await api('POST', '/api/routines', { name: nn, exercises: progExs(n) }); await putDoc('settings', 'progmeta:' + nn, { ...(progMeta(n) || {}), order: Date.now() }); }, 'Séance dupliquée').then(() => openProgram(nn)); }],
      ['Supprimer', () => { if (confirm(`Supprimer le programme « ${n} » ? Tes séances passées restent dans l’historique.`)) deleteProg(n); }, 'danger']]);
    list.append(h('div', { class: 'mu-card' },
      h('button', { type: 'button', class: 'mu-main', onclick: () => startProg(n) },
        h('div', { class: 'mu-n' }, n, (progMeta(n) || {}).day != null ? h('span', { class: 'mu-day' }, DAYS[progMeta(n).day]) : ''), h('div', { class: 'mu-e' }, exs.length ? exs.map(e => e.name).join(' · ') : 'Aucun exercice'),
        h('div', { class: 'mu-meta' }, `${exs.length} exercices · ${nSets} séries` + (last ? ` · dernière fois le ${fmtDate(last.date).slice(0, 5)}` : ''))),
      h('div', { class: 'mu-side' }, h('button', { type: 'button', class: 'mu-go', onclick: () => startProg(n), 'aria-label': 'Commencer' }, SVG('<path d="M8 5l11 7-11 7z"/>')),
        h('button', { type: 'button', class: 'mu-more', onclick: menu, 'aria-label': 'Options' }, '•••'))));
  });
  if (!progs.length) list.append(h('p', { class: 'note' }, 'Crée ton premier programme : je le rouvrirai avec tes derniers poids à chaque séance.'));
  w.append(list,
    h('div', { class: 'mu-actions' }, cta('+ Nouvelle séance', newProgramsFlow, 'ghost'),
      cta('+ Séance libre', () => { draft = newDraft(); render(); }, 'ghost')),
    h('div', { class: 'rows' }, h('a', { class: 'row link', href: '#library' }, h('div', {}, h('b', {}, 'Bibliothèque d’exercices'), h('small', {}, `${LIBX.length} exercices par muscle · mes exos`)), SVG(I.chev, 'chev')), h('a', { class: 'row link', href: '#progress' }, h('div', {}, h('b', {}, 'Progression'), h('small', {}, 'tes records et tes courbes')), SVG(I.chev, 'chev'))));
  if (S.workouts.length) {
    const hist = h('details', { class: 'fold' }, h('summary', {}, 'Historique'));
    for (const x of S.workouts.slice().reverse().slice(0, 60)) {
      const g = groupSets(x.sets);
      hist.append(h('button', { type: 'button', class: 'row link', onclick: () => actions(`${x.name} · ${fmtDate(x.date)}`, [
        ['Modifier cette séance', () => { draft = { id: x.id, date: x.date, name: x.name, notes: x.notes || '', duration: x.duration_min ?? '', exercises: exsOf(x) }; render(); scrollTo(0, 0); }],
        ['Supprimer cette séance', () => { if (confirm('Supprimer cette séance ?')) act(() => api('DELETE', '/api/workouts/' + x.id)); }, 'danger']]) },
        h('div', {}, h('b', {}, x.name), h('small', {}, `${longDate(x.date)} · ${g.length} exercices · ${x.sets.length} séries`)), SVG(I.chev, 'chev')));
    }
    w.append(hist);
  }
  return w;
}
function sessionView() {
  const w = h('div', { class: 'mu ses' }), host = h('div');
  const draw = () => {
    host.replaceChildren();
    const orig = draft.id ? S.workouts.find(x => x.id === draft.id) : null;
    const done = () => draft.exercises.flatMap(e => e.sets.filter(t => t.done));
    const vSets = h('b', { class: 'num' }), vVol = h('b', { class: 'num' });
    const upd = () => { const ds = done(); vSets.textContent = `${ds.length}/${sum(draft.exercises.map(e => e.sets.length))}`; vVol.textContent = fmt(sum(ds.map(t => (parseFloat(t.weight) || 0) * (parseFloat(t.reps) || 0))), 0); };
    host.append(h('datalist', { id: 'exlist' }, S.exercises.map(e => h('option', { value: e.name }))),
      h('div', { class: 'ses-top' }, h('input', { class: 'ses-name', value: draft.name, placeholder: 'Nom de la séance', oninput: e => { draft.name = e.target.value; } }),
        h('input', { class: 'ses-date', type: 'date', value: draft.date, oninput: e => { draft.date = e.target.value; }, onchange: draw })),
      draft.id ? h('p', { class: 'note' }, `Tu modifies la séance du ${fmtDate(orig ? orig.date : draft.date)} : tes changements remplaceront l’ancienne version.`) : '',
      h('div', { class: 'ses-stats' }, h('div', {}, h('div', { class: 'cs-k' }, 'Séries'), vSets), h('div', {}, h('div', { class: 'cs-k' }, 'Volume'), vVol, h('span', {}, ' kg')), h('div', {}, h('div', { class: 'cs-k' }, 'Exercices'), h('b', { class: 'num' }, String(draft.exercises.length)))));
    draft.exercises.forEach((ex, i) => {
      const box = h('section', { class: 'ex' });
      const sg = () => suggest(ex.name.trim(), draft.id, draft.date);
      const hint = h('p', { class: 'ex-hint' }); const setHint = () => { const s = sg(); hint.textContent = s ? `Dernière fois : ${s.text}` : 'Première fois sur cet exercice.'; goal.textContent = s ? '→ ' + s.goal : ''; };
      const goal = h('p', { class: 'ex-goal' });
      const nameIn = h('input', { class: 'ex-name', list: 'exlist', placeholder: 'Exercice', value: ex.name, oninput: e => { ex.name = e.target.value; setHint(); if (!ex.touched) { ex.setup = exCfg(ex.name.trim()).setup || ''; setupIn.value = ex.setup; } } });
      if (ex.setup === undefined) ex.setup = exCfg(ex.name.trim()).setup || '';
      const setupIn = h('textarea', { rows: 2, placeholder: 'Niveau de poulie, siège, repères…', oninput: e => { ex.setup = e.target.value; ex.touched = true; } }); setupIn.value = ex.setup;
      const move = d => { const j = i + d; if (j < 0 || j >= draft.exercises.length) return; [draft.exercises[i], draft.exercises[j]] = [draft.exercises[j], draft.exercises[i]]; draw(); };
      const r = restDur(ex.name);
      box.append(h('div', { class: 'ex-head' }, h('span', { class: 'ex-no num' }, pad(i + 1)), nameIn,
        h('button', { type: 'button', class: 'mu-more', 'aria-label': 'Options de l’exercice', onclick: () => actions(ex.name || 'Exercice', [['Monter', () => move(-1)], ['Descendre', () => move(1)], ['Retirer de la séance', () => { draft.exercises.splice(i, 1); draw(); }, 'danger']]) }, '•••')),
        hint, goal, h('div', { class: 'ex-tags' }, h('span', {}, `Repos ${Math.floor(r / 60)} min${r % 60 ? ' ' + pad(r % 60) : ''}`), h('span', {}, `${exCfg(ex.name.trim()).rep_min}–${exCfg(ex.name.trim()).rep_max} reps`)),
        h('details', { class: 'ex-setup' }, h('summary', {}, 'Réglage de la machine'), setupIn));
      setHint();
      const prev = (() => { let last = null; for (const x of S.workouts) { if (x.id === draft.id || x.date > draft.date) continue; if (x.sets.some(t => t.exercise === ex.name.trim())) last = x; } return last ? last.sets.filter(t => t.exercise === ex.name.trim()) : []; })();
      const up = h('p', { class: 'ex-up', hidden: true });
      let built = false;
      const chk = () => { const sv = ex.sets.filter(t => t.weight !== '' && t.reps !== ''), c = exCfg(ex.name.trim());
        const ok = sv.length && ex.sets.every(t => t.done) && sv.every(t => parseFloat(t.reps) >= c.rep_max) && Math.max(...sv.map(t => parseFloat(t.weight))) > 0;
        if (ok) { const top = Math.max(...sv.map(t => parseFloat(t.weight))); up.hidden = false; up.textContent = `Objectif atteint : la prochaine fois, passe à ${fmt(top + c.increment, 2)} kg.`; if (built && !ex.reached) ding(); } else up.hidden = true; ex.reached = !!ok; };
      const sets = h('div', { class: 'sets2' }, h('div', { class: 'st-h' }, h('span', {}, '#'), h('span', {}, 'Avant'), h('span', {}, 'kg'), h('span', {}, 'reps'), h('span', {})));
      ex.sets.forEach((s, j) => {
        const p0 = prev[j], q = (s.tw != null || s.tr != null) ? { weight: s.tw ?? (p0 ? p0.weight : ''), reps: s.tr ?? (p0 ? p0.reps : '') } : p0;
        const row = h('div', { class: 'st-r' }), ck = h('button', { type: 'button', class: 'ck', 'aria-label': 'Valider la série' }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'));
        const paint = () => { row.classList.toggle('done', !!s.done); upd(); chk(); };
        const wIn = h('input', { inputmode: 'decimal', placeholder: q && q.weight !== '' ? String(q.weight) : '–', value: s.weight, oninput: e => { s.weight = e.target.value.replace(',', '.'); s.done = s.weight !== '' && s.reps !== ''; paint(); } });
        const rIn = h('input', { inputmode: 'numeric', placeholder: q && q.reps !== '' ? String(q.reps) : '–', value: s.reps, oninput: e => { s.reps = e.target.value; s.done = s.weight !== '' && s.reps !== ''; paint(); } });
        ck.onclick = () => { if (!s.done) { if (s.weight === '' && q) s.weight = q.weight; if (s.reps === '' && q) s.reps = q.reps; wIn.value = s.weight; rIn.value = s.reps; s.done = s.weight !== '' && s.reps !== ''; if (s.done) startRest(ex.name); } else s.done = false; paint(); };
        row.append(h('span', { class: 'st-no num' }, String(j + 1)), h('span', { class: 'st-prev' }, p0 ? `${fmt(p0.weight, 2)}×${p0.reps}` : '–'),
          h('label', { class: 'slant' }, wIn), h('label', { class: 'slant' }, rIn), ck);
        let tx = 0; row.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
        row.addEventListener('touchend', e => { if (tx - e.changedTouches[0].clientX > 90 && confirm(`Retirer la série ${j + 1} ?`)) { ex.sets.splice(j, 1); draw(); } });
        sets.append(row); paint();
      });
      built = true; chk();
      box.append(up, sets, h('div', { class: 'ex-foot' },
        h('button', { type: 'button', class: 'lnk', onclick: () => { ex.sets.push({ weight: '', reps: '', done: false }); draw(); } }, '+ Ajouter une série'),
        ex.sets.length > 1 ? h('button', { type: 'button', class: 'lnk muted', onclick: () => { ex.sets.pop(); draw(); } }, '− Retirer la dernière') : ''));
      host.append(box);
    });
    upd();
    host.append(cta('+ Depuis la bibliothèque', () => pickExos(es => { es.forEach(e => draft.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: '', reps: '', done: false })) })); render(); }), 'ghost'));
    if (draft.exercises.length) host.append(cta('Reprendre la séance', () => { draft.list = false; render(); scrollTo(0, 0); }));
    host.append(cta('+ Ajouter un exercice', () => { draft.exercises.push({ name: '', sets: [{ weight: '', reps: '', done: false }] }); draw(); }, 'ghost'),
      cta(draft.id ? 'Enregistrer les modifications' : 'Enregistrer la séance', saveSession),
      cta('Annuler', () => { if (done().length && !draft.id && !confirm('Abandonner cette séance ? Rien ne sera enregistré.')) return; draft = null; render(); scrollTo(0, 0); }, 'ghost'));
  };
  w.append(host); draw(); return w;
}
function saveSession() {
  const sets = [];
  for (const ex of draft.exercises) for (const s of ex.sets) if (s.done && s.rir !== 'w') sets.push({ exercise: ex.name.trim(), weight: s.weight === '' ? 0 : s.weight, reps: s.reps, rpe: typeof s.rir === 'number' ? 10 - s.rir : null });
  if (!draft.name.trim()) return msg('Donne un nom à la séance');
  act(async () => { if (D.settings.get('hideprog:' + draft.name.trim())) await delDoc('settings', 'hideprog:' + draft.name.trim());
    await api('POST', '/api/workouts', { id: draft.id, date: draft.date, name: draft.name.trim(), notes: draft.notes, duration_min: draft.duration, sets });
    for (const ex of draft.exercises) { const n = ex.name.trim(), e = D.exercises.get(n); if (!n || ex.setup === undefined || (ex.setup || '') === ((e && !e.deleted && e.data.setup) || '')) continue;
      const base = e && !e.deleted ? { ...e.data } : { rep_min: 6, rep_max: 12, increment: 2.5 }; if (ex.setup.trim()) base.setup = ex.setup.trim().slice(0, 500); else delete base.setup; await putDoc('exercises', n, base); }
    draft = null; }, draft.id ? 'Modifications enregistrées' : 'Séance enregistrée');
}

/* ====== Profil ====== */
function viewProfil() {
  const p = coach(), w = h('div', { class: 'profil' });
  const row = (t, s, fn) => h('button', { type: 'button', class: 'row link', onclick: fn }, h('div', {}, h('b', {}, t), s ? h('small', {}, s) : ''), SVG(I.chev, 'chev'));
  const goTo = k => () => { location.hash = k; };
  w.append(h('div', { class: 'p-id' }, h('div', { class: 'avatar xl' }, initials(p.name)), h('div', {}, h('b', {}, p.name || 'Toi'), h('small', {}, phaseOf(p.phase)[1]))),
    h('h4', { class: 'p-h' }, 'Suivi'), h('div', { class: 'rows' }, row('Calories selon les pas', 'le détail du bonus de pas', goTo('steps')), row('Progression', 'tes exercices', goTo('progress')), row('Photos', 'avant / après', goTo('photos'))),
    h('h4', { class: 'p-h' }, 'Alimentation'), h('div', { class: 'rows' }, row('Phase', phaseOf(p.phase)[1], phasePicker), row('Objectifs', `${kcalOf(p) || '–'} kcal · ${num(p.steps) || 15000} pas`, () => nutritionFlow(render, 4)),
      row('Refaire mes réglages', 'les six étapes', () => nutritionFlow(render, 0)), row('Eau', `${fmt(num(p.water) || 2, 1)} L par jour`, () => sheet('Eau par jour', String(num(p.water) || 2).replace('.', ','), 'L', v => v && saveCoach({ ...coach(), water: v }).then(render), { min: 0.5, max: 8 })),
      row('Mon concept de l’alimentation', '', () => nutritionConcept())),
    h('h4', { class: 'p-h' }, 'Mes repères'), bodyMarks(),
    (coach().paliers || []).length ? h('details', { class: 'fold' }, h('summary', {}, 'Mes paliers'), ...(coach().paliers || []).slice().reverse().map(x => h('div', { class: 'cb-r' }, h('span', {}, `${fmtDate(x.date).slice(0, 5)} · ${phaseOf(x.phase)[1]}`), h('b', {}, x.kcal + ' kcal')))) : '',
    h('h4', { class: 'p-h' }, 'Musculation'), h('div', { class: 'rows' }, row('Animation de record', RECORDS.find(r => r[0] === p.record)[1], () => recordFlow(render)), row('Mon concept d’entraînement', '', () => trainingConcept())),
    h('h4', { class: 'p-h' }, 'Appli'), h('div', { class: 'rows' }, row('Synchronisation', document.getElementById('sync').textContent, goTo('sync')), row('Mes sources', 'formules et publications', openSources),
      row('Tout refaire à zéro', 'reprendre les réglages du début', () => { if (!confirm('Refaire tous tes réglages depuis le début ? Tes pesées et tes séances restent.')) return; saveCoach({ ...coach(), nutriDone: false, trainDone: false }).then(() => nutritionFlow(() => nutritionConcept(render), 0)); })));
  return w;
}
