// Régénère coach_methode.md (la seule base de connaissances du coach IA) depuis « Mes sources » de l'app.
// Usage : node outils/methode.js   (à relancer après chaque changement de SRC dans static/coach/02-reglages.js)
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'static/coach/02-reglages.js'), 'utf8');
const a = src.indexOf('const SRC = ['), b = src.indexOf('];\nfunction sourcesBody');
const SRC = eval(src.slice(a + 12, b + 1));
const txt = x => typeof x === 'string' ? x : Array.isArray(x[0]) ? x.map(([b, t]) => '**' + b + '**' + t).join('') : '**' + x[0] + '**' + x[1];
const head = fs.readFileSync(path.join(__dirname, 'methode-entete.md'), 'utf8');
let out = head + '\n# Mes sources (texte de l\'app)\n';
for (const [t, ps, refs] of SRC) { if (/images/i.test(t)) continue;
  out += '\n## ' + t + '\n\n' + ps.map(txt).join('\n\n') + '\n\nSources :\n' + refs.map(r => '- ' + r[0] + (r[1] ? ' (' + r[1] + ')' : '')).join('\n') + '\n'; }
fs.writeFileSync(path.join(root, 'coach_methode.md'), out);
console.log('coach_methode.md :', out.length, 'caractères');
