#!/usr/bin/env python3
"""Coach FitTrack pour Claude Code : un connecteur MCP (stdio), sans dépendance.

Il se comporte comme un appareil de plus : il lit et écrit par la synchro du serveur
(/api/sync de app.py), jamais directement dans data/. Le serveur doit tourner (./run.sh).

Outils :
  fittrack_bilan            profil, phase, palier, jours (poids, pas, calories, macros), tendance, séances
  fittrack_repas            les aliments notés d'un jour, par repas
  fittrack_seances          les dernières séances (séries, charges, reps, RIR, durée)
  fittrack_aliments         mes aliments déjà utilisés (valeurs pour 100 g ou par portion)
  fittrack_ajouter_aliments ajouter des aliments à un repas (aujourd'hui, avant, ou jusqu'à 14 jours après)
  fittrack_supprimer_aliment retirer un aliment d'un jour
  fittrack_creer_aliment    créer un aliment dans « Mes aliments » (valeurs pour 100 g ou pour 1 portion), réutilisable ensuite

Adresse du serveur : FITTRACK_URL (par défaut http://127.0.0.1:8765).
"""
import datetime as dt
import json
import os
import secrets
import sys
import time
import uuid
import urllib.error
import urllib.request

URL = os.environ.get("FITTRACK_URL", "http://127.0.0.1:8765").rstrip("/")
NK = ["kcal", "P", "C", "L", "F", "salt", "sugar", "sat", "sodium", "calcium", "iron", "vitc", "potassium", "magnesium"]
MEALS = {"pdj": "Petit-déjeuner", "dej": "Déjeuner", "din": "Dîner"}
_code = None


# ---------------------------------------------------------------- serveur FitTrack
def _req(path, body=None):
    global _code
    if _code is None:
        with urllib.request.urlopen(URL + "/api/info", timeout=10) as r:  # réservé au PC : donne le code d'appairage
            _code = json.load(r)["code"]
    data = None if body is None else json.dumps(body).encode()
    rq = urllib.request.Request(URL + path, data=data, method="POST" if data else "GET",
                                headers={"X-Requested-With": "fittrack", "X-Token": _code, "Content-Type": "application/json"})
    with urllib.request.urlopen(rq, timeout=20) as r:
        return json.load(r)


def load():
    """Tous les documents vivants : {(kind, key): data}."""
    out = {}
    for c in _req("/api/sync", {"cursor": 0, "changes": []})["changes"]:
        if not c.get("deleted"):
            out[(c["kind"], c["key"])] = c["data"]
    return out


def push(kind, key, data):
    _req("/api/sync", {"cursor": 10 ** 12, "changes": [{"kind": kind, "key": key, "data": data, "updated": int(time.time() * 1000), "deleted": 0}]})


# ---------------------------------------------------------------- petits calculs
def today():
    return dt.date.today().isoformat()


def add_days(d, n):
    return (dt.date.fromisoformat(d) + dt.timedelta(days=n)).isoformat()


def num(x):
    try:
        return float(str(x).replace(",", "."))
    except (TypeError, ValueError):
        return None


def r1(x):
    return round((x or 0) * 10) / 10


def mean(xs):
    return sum(xs) / len(xs) if xs else None


def meal_of(e):
    if e.get("meal") in MEALS:
        return e["meal"]
    h = e.get("h")
    return "din" if h is None else "pdj" if h < 11 else "dej" if h < 16 else "din"


def food(db, d):
    f = db.get(("settings", "food:" + d)) or {}
    return {"entries": [], **f}


def day_info(db, d):
    f, day, w = food(db, d), db.get(("settings", "day:" + d)) or {}, db.get(("weights", d)) or {}
    es = f["entries"]
    tot = {k: r1(sum(num(e.get(k)) or 0 for e in es)) for k in ["kcal", "P", "C", "L", "F"]}
    kcal = 0 if f.get("fast") else tot["kcal"] if es else day.get("kcal")
    steps = day.get("steps", w.get("steps"))
    return {"date": d, "poids_kg": w.get("kg"), "pas": steps, "kcal": kcal,
            "kcal_source": "jeûne" if f.get("fast") else "journal" if es else "saisie" if day.get("kcal") is not None else "rien de noté (l'app compte l'objectif respecté)",
            "proteines_g": tot["P"] if es else None, "glucides_g": tot["C"] if es else None, "lipides_g": tot["L"] if es else None, "aliments": len(es)}


def coach(db):
    return db.get(("settings", "coach:profile")) or {}


def trend(db, end):
    ig = coach(db).get("ignore") or {}

    def ignored(d):
        return bool(ig.get("from")) and d >= ig["from"] and (not ig.get("until") or d <= ig["until"])

    def win(e):
        return [w["kg"] for (k, d), w in db.items() if k == "weights" and add_days(e, -7) < d <= e and not ignored(d) and num(w.get("kg"))]
    a, b = win(end), win(add_days(end, -7))
    if len(a) < 3 or len(b) < 3:
        return {"lisible": False, "pourquoi": "il faut au moins 3 pesées sur chacune des deux périodes de 7 jours"}
    m1, m0 = mean(a), mean(b)
    return {"lisible": True, "moyenne_7j": round(m1, 2), "moyenne_7j_avant": round(m0, 2), "ecart_kg": round(m1 - m0, 2), "pourcent_par_semaine": round((m1 - m0) / m0 * 100, 2)}


def check_date(d, fut=14, past=60):
    try:
        dt.date.fromisoformat(d)
    except (TypeError, ValueError):
        raise ValueError("Date au format AAAA-MM-JJ")
    if d > add_days(today(), fut) or d < add_days(today(), -past):
        raise ValueError(f"Date entre {add_days(today(), -past)} et {add_days(today(), fut)}")
    return d


# ---------------------------------------------------------------- outils
def t_bilan(a):
    jours = max(1, min(60, int(a.get("jours") or 14)))
    db, t = load(), today()
    p = coach(db)
    pals = p.get("paliers") or []
    changed = next((pals[i]["date"] for i in range(len(pals) - 1, 0, -1) if pals[i]["kcal"] != pals[i - 1]["kcal"]), None)
    days = [day_info(db, add_days(t, -i)) for i in range(jours)]
    ws = sorted(((w.get("date") or k[1], w) for k, w in db.items() if k[0] == "workouts"), key=lambda x: x[0])
    seances = [{"date": d, "nom": w.get("name"), "duree_min": w.get("duration_min"), "series": len(w.get("sets", []))} for d, w in ws if d >= add_days(t, -jours)]
    return {
        "aujourd_hui": t,
        "regle_du_jour": "Ligne d'un jour J = poids du matin de J + pas de la veille (tapés le matin de J) + calories mangées le jour J.",
        "profil": {"phase": p.get("phase"), "palier_kcal": p.get("kcal"), "maintenance_kcal": p.get("maint"), "objectif_pas": p.get("steps"),
                   "proteines_g": p.get("P"), "lipides_g": p.get("L"), "debut_phase": p.get("phaseStart"),
                   "dernier_changement_de_palier": changed, "pause": p.get("pause"), "pesees_ignorees": p.get("ignore"),
                   "derniers_paliers": pals[-6:]},
        "tendance": trend(db, t),
        "jours": days,
        "seances": seances,
        "rappel": "Paliers de 200 kcal, toujours proposés, jamais appliqués sans accord ; 7 jours d'attente après un changement (28 en prise de masse). Je ne change pas de palier : c'est l'utilisateur qui valide dans l'app.",
    }


def t_repas(a):
    d = check_date(a.get("date") or today(), past=3650)
    db = load()
    f = food(db, d)
    out = {m: [] for m in MEALS}
    for e in f["entries"]:
        out[meal_of(e)].append({"id": e.get("id"), "nom": e.get("name"), "grammes": e.get("g"), "portions": e.get("portions") or e.get("pq"),
                                **{k: e.get(k) for k in ["kcal", "P", "C", "L", "F", "sugar", "salt"]}})
    tot = {k: r1(sum(num(e.get(k)) or 0 for e in f["entries"])) for k in ["kcal", "P", "C", "L"]}
    return {"date": d, "jeune": bool(f.get("fast")), "total": tot, "repas": {MEALS[m]: v for m, v in out.items()}}


def t_seances(a):
    n = max(1, min(30, int(a.get("nombre") or 5)))
    ex = (a.get("exercice") or "").strip().lower()
    db = load()
    ws = sorted((w for (k, _), w in db.items() if k == "workouts"), key=lambda w: (w.get("date", ""), w.get("created", 0)))
    out = []
    for w in reversed(ws):
        sets = [s for s in w.get("sets", []) if not ex or ex in s.get("exercise", "").lower()]
        if not sets:
            continue
        out.append({"date": w.get("date"), "nom": w.get("name"), "duree_min": w.get("duration_min"),
                    "series": [{"exercice": s["exercise"], "kg": s.get("weight"), "reps": s.get("reps"), "rir": None if s.get("rpe") is None else 10 - s["rpe"]} for s in sets]})
        if len(out) >= n:
            break
    return {"seances": out}


def t_aliments(a):
    q = (a.get("recherche") or "").strip().lower()
    db = load()
    items = []
    for (k, key), v in db.items():
        if k != "settings" or not key.startswith("foodlib:"):
            continue
        it = v.get("item") or {}
        if q and q not in (it.get("name", "") + " " + it.get("brand", "")).lower():
            continue
        items.append({"cle": it.get("key"), "nom": it.get("name"), "marque": it.get("brand"), "utilise": v.get("n", 0),
                      "pour_100g": {k2: it["per100"].get(k2) for k2 in ["kcal", "P", "C", "L"]} if it.get("per100") else None,
                      "par_portion": {k2: it["per"].get(k2) for k2 in ["kcal", "P", "C", "L"]} if it.get("per") else None,
                      "portion_g": it.get("serving"), "nom_portion": it.get("servingName")})
    items.sort(key=lambda x: -x["utilise"])
    return {"aliments": items[:40], "note": "Pour ajouter un de ces aliments, passe sa « cle » et des grammes (ou des portions) : je calcule moi-même ses valeurs."}


def t_ajouter(a):
    d = check_date(a.get("date") or today())
    m = a.get("repas")
    if m not in MEALS:
        raise ValueError("repas : pdj, dej ou din")
    lst = a.get("aliments") or []
    if not lst or len(lst) > 30:
        raise ValueError("Entre 1 et 30 aliments")
    db = load()
    lib = {v["item"]["key"]: v["item"] for (k, key), v in db.items() if k == "settings" and key.startswith("foodlib:") and v.get("item")}
    new = []
    for x in lst:
        it = lib.get(x.get("cle")) if x.get("cle") else None
        g, por = num(x.get("grammes")), num(x.get("portions"))
        if it and it.get("per100") and (g or (por and it.get("serving"))):
            grams = g or por * num(it["serving"])
            vals = {k: (num(it["per100"].get(k)) or 0) * grams / 100 for k in NK}
            e = {"key": it["key"], "name": it["name"], "g": r1(grams), **({"pq": por, "pn": it.get("servingName") or "portion"} if por and not g else {})}
        elif it and it.get("per") and por:
            vals = {k: (num(it["per"].get(k)) or 0) * por for k in NK}
            e = {"key": it["key"], "name": it["name"], "portions": por}
        else:
            name = str(x.get("nom") or "").strip()[:80]
            kcal = num(x.get("kcal"))
            if not name or kcal is None or not 0 <= kcal <= 5000:
                raise ValueError("Chaque aliment : une « cle » de mes aliments, ou un « nom » et des « kcal »")
            vals = {"kcal": kcal, "P": num(x.get("proteines")) or 0, "C": num(x.get("glucides")) or 0, "L": num(x.get("lipides")) or 0,
                    "F": num(x.get("fibres")) or 0, "sugar": num(x.get("sucres")) or 0, "salt": num(x.get("sel")) or 0}
            e = {"key": "claude", "name": name, **({"g": r1(g)} if g else {})}
        new.append({"id": secrets.token_hex(8), "h": {"pdj": 8, "dej": 12, "din": 19}[m], "meal": m, **e, **{k: r1(vals.get(k, 0)) for k in NK}})
    f = food(db, d)
    push("settings", "food:" + d, {**f, "fast": False, "entries": f["entries"] + new})
    return {"ajoute": [{"nom": e["name"], "kcal": e["kcal"], "P": e["P"], "C": e["C"], "L": e["L"]} for e in new], "date": d, "repas": MEALS[m],
            "total_du_jour_kcal": r1(sum(num(e.get("kcal")) or 0 for e in f["entries"] + new)),
            "note": "Enregistré sur le PC : le téléphone le verra à sa prochaine synchro."}


def t_creer(a):
    """Comme « Mon aliment » dans l'app (createFood, 08-nutrition.js) : clé « my: », rangé dans foodlib."""
    name = str(a.get("nom") or "").strip()[:80]
    if not name:
        raise ValueError("Donne un « nom » à l'aliment")
    base = a.get("base") or "100g"
    if base not in ("100g", "portion"):
        raise ValueError("base : 100g ou portion")
    P, C, L = (num(a.get(k)) for k in ("proteines", "glucides", "lipides"))
    kcal = num(a.get("kcal"))
    if kcal is None and (P or C or L):
        kcal = 4 * (P or 0) + 4 * (C or 0) + 9 * (L or 0)
    if kcal is None or not 0 <= kcal <= (900 if base == "100g" else 5000):
        raise ValueError("Indique les « kcal » " + ("pour 100 g (0 à 900)" if base == "100g" else "pour 1 portion (0 à 5000)"))
    db = load()
    for (k, key), v in db.items():
        it = v.get("item") or {}
        if k == "settings" and key.startswith("foodlib:") and it.get("name", "").strip().lower() == name.lower():
            raise ValueError(f"« {it.get('name')} » existe déjà dans mes aliments (clé {it.get('key')})")
    vals = {"kcal": r1(kcal), "P": P or 0, "C": C or 0, "L": L or 0, "F": num(a.get("fibres")), "salt": num(a.get("sel")),
            "sugar": num(a.get("sucres")), "sat": None, "sodium": None, "calcium": None, "iron": None, "vitc": None,
            "potassium": None, "magnesium": None}
    item = {"key": "my:" + str(uuid.uuid4()), "name": name, "brand": str(a.get("marque") or "").strip()[:40], "img": "", "mine": True,
            **({"serving": num(a.get("portion_g")) or None, "per100": vals} if base == "100g" else {"per": vals})}
    push("settings", "foodlib:" + item["key"], {"item": item, "n": 0, "last": int(time.time() * 1000), "fav": False, "hours": {}})
    return {"cree": {"cle": item["key"], "nom": name, ("pour_100g" if base == "100g" else "par_portion"): {k: vals[k] for k in ("kcal", "P", "C", "L")}},
            "note": "Rangé dans « Mes aliments » : le téléphone le verra à sa prochaine synchro. Pour le noter dans un repas, passe sa « cle » à fittrack_ajouter_aliments."}


def t_supprimer(a):
    d = check_date(a.get("date") or today())
    db = load()
    f = food(db, d)
    left = [e for e in f["entries"] if e.get("id") != a.get("id")]
    if len(left) == len(f["entries"]):
        raise ValueError("Aliment introuvable ce jour-là (utilise fittrack_repas pour voir les id)")
    push("settings", "food:" + d, {**f, "entries": left})
    return {"supprime": a.get("id"), "date": d}


S = {"type": "string"}
def t_noter_jour(a):
    d = check_date(a.get("date") or today(), fut=0)
    kg, pas = num(a.get("poids")), num(a.get("pas"))
    if kg is None and pas is None:
        raise ValueError("Donne le poids, les pas, ou les deux")
    if kg is not None and not 20 <= kg <= 400:
        raise ValueError("Poids hors limites (20 à 400 kg)")
    if pas is not None and not 0 <= pas <= 200000:
        raise ValueError("Nombre de pas hors limites")
    pas = None if pas is None else int(round(pas))
    db = load()
    w, day = dict(db.get(("weights", d)) or {}), dict(db.get(("settings", "day:" + d)) or {})
    steps = pas if pas is not None else day.get("steps", w.get("steps"))
    if kg is not None or w.get("kg") is not None:   # la pesée garde aussi les pas du jour, comme dans l'app
        push("weights", d, {**w, "kg": round(kg, 2) if kg is not None else w["kg"], "steps": steps})
    if pas is not None:
        push("settings", "day:" + d, {**day, "steps": pas})
        if d == today():
            push("settings", "nutri:steps", {"date": d, "steps": pas})
    return {"date": d, "poids_kg": round(kg, 2) if kg is not None else w.get("kg"), "pas": steps}


TOOLS = [
    ("fittrack_bilan", "Bilan FitTrack : phase, palier, objectifs, et pour chaque jour poids, pas, calories et macros ; tendance du poids (7 jours contre 7 d'avant) ; séances. À lire avant de conseiller.",
     {"jours": {"type": "integer", "description": "nombre de jours (1 à 60, 14 par défaut)"}}, t_bilan, False),
    ("fittrack_repas", "Les aliments notés un jour donné, par repas (petit-déjeuner, déjeuner, dîner), avec leur id.",
     {"date": {**S, "description": "AAAA-MM-JJ, aujourd'hui par défaut"}}, t_repas, False),
    ("fittrack_seances", "Les dernières séances de musculation : séries (exercice, kg, reps, RIR) et durée.",
     {"nombre": {"type": "integer", "description": "1 à 30, 5 par défaut"}, "exercice": {**S, "description": "filtrer sur un exercice (facultatif)"}}, t_seances, False),
    ("fittrack_aliments", "Mes aliments déjà utilisés dans FitTrack, avec leurs valeurs (pour 100 g ou par portion) et leur clé.",
     {"recherche": {**S, "description": "mot à chercher dans le nom ou la marque (facultatif)"}}, t_aliments, False),
    ("fittrack_ajouter_aliments", "Ajouter des aliments à un repas d'un jour (jusqu'à 14 jours à l'avance). Demande toujours l'accord de l'utilisateur sur la liste avant d'appeler.",
     {"date": {**S, "description": "AAAA-MM-JJ, aujourd'hui par défaut"}, "repas": {"type": "string", "enum": ["pdj", "dej", "din"]},
      "aliments": {"type": "array", "items": {"type": "object", "properties": {
          "cle": {**S, "description": "clé d'un de mes aliments (fittrack_aliments) : valeurs calculées par FitTrack"},
          "grammes": {"type": "number"}, "portions": {"type": "number"},
          "nom": S, "kcal": {"type": "number"}, "proteines": {"type": "number"}, "glucides": {"type": "number"}, "lipides": {"type": "number"},
          "fibres": {"type": "number"}, "sucres": {"type": "number"}, "sel": {"type": "number"}}}}}, t_ajouter, True),
    ("fittrack_noter_jour", "Noter le poids (kg) et/ou les pas d'un jour (aujourd'hui par défaut, jamais dans le futur). Les pas vont à la date donnée, sans décalage. Montre les valeurs à l'utilisateur et attends son accord avant.",
     {"date": {**S, "description": "AAAA-MM-JJ, aujourd'hui par défaut"}, "poids": {"type": "number", "description": "kg, jusqu'à 2 décimales"},
      "pas": {"type": "integer"}}, t_noter_jour, True),
    ("fittrack_supprimer_aliment", "Retirer un aliment noté (son id vient de fittrack_repas). Demande l'accord de l'utilisateur avant.",
     {"date": S, "id": S}, t_supprimer, True),
    ("fittrack_creer_aliment", "Créer un aliment dans « Mes aliments » pour le retrouver ensuite (comme « Mon aliment » dans l'app). Valeurs pour 100 g, ou pour 1 portion avec base=portion. Demande l'accord de l'utilisateur sur les valeurs avant.",
     {"nom": S, "marque": S, "base": {"type": "string", "enum": ["100g", "portion"], "description": "valeurs pour 100 g (par défaut) ou pour 1 portion"},
      "kcal": {"type": "number"}, "proteines": {"type": "number"}, "glucides": {"type": "number"}, "lipides": {"type": "number"},
      "fibres": {"type": "number"}, "sucres": {"type": "number"}, "sel": {"type": "number"},
      "portion_g": {"type": "number", "description": "poids d'une portion en grammes (facultatif, avec base=100g)"}}, t_creer, True),
]
REQ = {"fittrack_ajouter_aliments": ["repas", "aliments"], "fittrack_supprimer_aliment": ["date", "id"], "fittrack_creer_aliment": ["nom"]}


def handle(msg):
    m, mid = msg.get("method"), msg.get("id")
    if m == "initialize":
        return {"protocolVersion": (msg.get("params") or {}).get("protocolVersion", "2025-06-18"),
                "capabilities": {"tools": {}}, "serverInfo": {"name": "fittrack", "version": "1.0"},
                "instructions": "Coach FitTrack. Réponds en français. Appuie-toi UNIQUEMENT sur la méthode et les sources de coach_methode.md (à la racine du projet) et sur les données des outils ; sinon dis que la méthode ne couvre pas la question (seul le skill coach-musculation permet d'ajouter un conseil général, clairement signalé comme hors méthode). Lis fittrack_bilan avant de conseiller. Règles : paliers de 200 kcal proposés, jamais appliqués à la place de l'utilisateur ; ne modifie jamais les séries enregistrées ; demande l'accord avant d'ajouter, de créer ou de retirer un aliment."}
    if m == "tools/list":
        return {"tools": [{"name": n, "description": d, "inputSchema": {"type": "object", "properties": p, "required": REQ.get(n, [])},
                           "annotations": {"readOnlyHint": not w, "destructiveHint": n == "fittrack_supprimer_aliment"}} for n, d, p, _, w in TOOLS]}
    if m == "tools/call":
        prm = msg.get("params") or {}
        fn = next((t[3] for t in TOOLS if t[0] == prm.get("name")), None)
        if not fn:
            return {"content": [{"type": "text", "text": "Outil inconnu"}], "isError": True}
        try:
            res = fn(prm.get("arguments") or {})
            return {"content": [{"type": "text", "text": json.dumps(res, ensure_ascii=False, indent=1)}]}
        except urllib.error.URLError as e:
            return {"content": [{"type": "text", "text": f"Le serveur FitTrack ne répond pas ({URL}) : lance ./run.sh. ({e})"}], "isError": True}
        except Exception as e:  # erreur lisible pour Claude
            return {"content": [{"type": "text", "text": f"Erreur : {e}"}], "isError": True}
    if m == "ping":
        return {}
    if mid is not None:
        raise LookupError(m)
    return None


def main():
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        mid = msg.get("id")
        try:
            res = handle(msg)
            if mid is None:
                continue
            out = {"jsonrpc": "2.0", "id": mid, "result": res}
        except LookupError as e:
            out = {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Méthode inconnue : {e}"}}
        sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
