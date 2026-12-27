#!/usr/bin/env python3
"""FitTrack — suivi musculation hors ligne + synchro PC <-> téléphone.

Zéro dépendance : Python 3 (stdlib) + SQLite (+ openssl pour le HTTPS local).
    python3 app.py
Le PC garde la copie de référence ; chaque appareil (PC, téléphone) a sa copie locale
(IndexedDB) et se synchronise ici quand il le peut. Données : ./data
"""
import base64
import argparse
import hmac
import json
import os
import re
import secrets
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("FITTRACK_DATA", os.path.join(BASE, "data"))
PHOTOS = os.path.join(DATA, "photos")
CERTS = os.path.join(DATA, "certs")
DB = os.path.join(DATA, "fittrack.db")
STATIC = os.path.join(BASE, "static")
MAX_UPLOAD = 30 * 1024 * 1024
MAX_JSON = 20 * 1024 * 1024
KINDS = {"weights", "nutrition", "measures", "workouts", "exercises", "photos", "settings"}
IMG_EXTS = ("jpg", "png", "webp", "gif")
UID_RE = re.compile(r"^[0-9a-zA-Z-]{8,64}$")

STATIC_FILES = {
    "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
    "/media.js": ("media.js", "text/javascript; charset=utf-8"),
    "/zxing-browser.min.js": ("zxing-browser.min.js", "text/javascript; charset=utf-8"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/icon.svg": ("icon.svg", "image/svg+xml"),
    "/icon-192.png": ("icon-192.png", "image/png"),
    "/icon-512.png": ("icon-512.png", "image/png"),
    "/apple-touch-icon.png": ("apple-touch-icon.png", "image/png"),
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS docs(kind TEXT NOT NULL, key TEXT NOT NULL, data TEXT,
  updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL,
  PRIMARY KEY(kind, key));
CREATE INDEX IF NOT EXISTS idx_docs_seq ON docs(seq);
"""


# ---------------------------------------------------------------- base de données
def db():
    c = sqlite3.connect(DB, timeout=15)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    os.makedirs(PHOTOS, exist_ok=True)
    os.makedirs(CERTS, exist_ok=True)
    c = db()
    try:
        with c:
            c.executescript(SCHEMA)
            migrate_v1(c)
    finally:
        c.close()


def migrate_v1(c):
    """Importe les données de la version 1 (tables à plat) si la base de synchro est vide."""
    if c.execute("SELECT COUNT(*) FROM docs").fetchone()[0]:
        return
    have = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not have & {"weights", "nutrition", "workouts", "photos", "measures", "settings", "exercises"}:
        return
    now = int(time.time() * 1000)
    seq = [0]

    def add(kind, key, data):
        seq[0] += 1
        c.execute("INSERT OR REPLACE INTO docs(kind,key,data,updated,deleted,seq) VALUES(?,?,?,?,0,?)",
                  (kind, key, json.dumps(data, ensure_ascii=False), now, seq[0]))

    def rows(sql):
        return [dict(r) for r in c.execute(sql)]

    if "weights" in have:
        for r in rows("SELECT * FROM weights"):
            add("weights", r["date"], {"kg": r["kg"], "steps": r["steps"]})
    if "nutrition" in have:
        for r in rows("SELECT * FROM nutrition"):
            add("nutrition", r["date"], {k: r[k] for k in ("kcal", "protein", "carbs", "fat")})
    if "measures" in have:
        for r in rows("SELECT * FROM measures"):
            add("measures", f"{r['date']}|{r['name'].lower()}", {"date": r["date"], "name": r["name"], "cm": r["cm"]})
    if "workouts" in have and "sets" in have:
        sets = {}
        for s in rows("SELECT * FROM sets ORDER BY workout_id, ord, set_no"):
            sets.setdefault(s["workout_id"], []).append(
                {k: s[k] for k in ("exercise", "ord", "set_no", "weight", "reps", "rpe")})
        for w in rows("SELECT * FROM workouts ORDER BY date, id"):
            add("workouts", f"m{w['id']}", {"date": w["date"], "name": w["name"], "notes": w["notes"] or "",
                                            "duration_min": w["duration_min"], "created": w["id"],
                                            "sets": sets.get(w["id"], [])})
    if "exercises" in have:
        for r in rows("SELECT * FROM exercises"):
            add("exercises", r["name"], {k: r[k] for k in ("rep_min", "rep_max", "increment")})
    if "photos" in have:
        for r in rows("SELECT * FROM photos"):
            uid = r["file"].rsplit(".", 1)[0]
            add("photos", uid, {"date": r["date"], "pose": r["pose"], "note": r["note"] or ""})
    if "settings" in have:
        for r in rows("SELECT * FROM settings"):
            add("settings", r["key"], {"value": r["value"]})


# ---------------------------------------------------------------- synchro
def photo_path(uid):
    for ext in IMG_EXTS:
        p = os.path.join(PHOTOS, f"{uid}.{ext}")
        if os.path.exists(p):
            return p, ext
    return None, None


def api_sync(body):
    cursor = int(body.get("cursor") or 0)
    changes = body.get("changes") or []
    if not isinstance(changes, list) or len(changes) > 20000:
        raise ValueError("Synchro invalide")
    deleted_photos = []
    c = db()
    c.isolation_level = None
    try:
        c.execute("BEGIN IMMEDIATE")
        seq = c.execute("SELECT COALESCE(MAX(seq),0) FROM docs").fetchone()[0]
        for ch in changes:
            kind, key = ch.get("kind"), ch.get("key")
            if kind not in KINDS or not isinstance(key, str) or not key or len(key) > 200:
                raise ValueError("Changement invalide")
            try:
                upd = int(ch.get("updated"))
            except (TypeError, ValueError):
                raise ValueError("Horodatage invalide")
            data = ch.get("data")
            dele = 1 if ch.get("deleted") else 0
            blob = None if data is None else json.dumps(data, ensure_ascii=False)
            if blob is not None and len(blob) > 300000:
                raise ValueError("Document trop gros")
            row = c.execute("SELECT updated FROM docs WHERE kind=? AND key=?", (kind, key)).fetchone()
            if row and row[0] > upd:
                continue
            seq += 1
            c.execute(
                "INSERT INTO docs(kind,key,data,updated,deleted,seq) VALUES(?,?,?,?,?,?) "
                "ON CONFLICT(kind,key) DO UPDATE SET data=excluded.data, updated=excluded.updated, "
                "deleted=excluded.deleted, seq=excluded.seq", (kind, key, blob, upd, dele, seq))
            if kind == "photos" and dele and UID_RE.match(key):
                deleted_photos.append(key)
        out = [{"kind": r["kind"], "key": r["key"], "data": json.loads(r["data"]) if r["data"] else None,
                "updated": r["updated"], "deleted": r["deleted"]}
               for r in c.execute("SELECT * FROM docs WHERE seq>? ORDER BY seq", (cursor,))]
        top = c.execute("SELECT COALESCE(MAX(seq),0) FROM docs").fetchone()[0]
        c.execute("COMMIT")
    except Exception:
        if c.in_transaction:
            c.execute("ROLLBACK")
        raise
    finally:
        c.close()
    for uid in deleted_photos:
        p, _ = photo_path(uid)
        if p:
            try:
                os.remove(p)
            except OSError:
                pass
    return {"cursor": top, "now": int(time.time() * 1000), "changes": out}


# ---------------------------------------------------------------- coach IA (Claude Code sur ce PC)
# Le chat de l'app envoie un message ; je lance Claude Code en mode non interactif (`claude -p`), avec l'abonnement
# connecté sur ce PC, et SEULEMENT les outils de lecture de FitTrack (coach_mcp.py). Il n'écrit rien : quand il veut
# ajouter des aliments ou noter le poids et les pas, il propose un bloc « fittrack » que l'app affiche, et c'est
# l'utilisateur qui valide d'un bouton.
COACH_LOCK = threading.Lock()
COACH_DIR = os.path.join(BASE, "coach")          # dossier de travail de Claude (ses conversations y sont rattachées)
COACH_READ = ["mcp__fittrack__fittrack_bilan", "mcp__fittrack__fittrack_repas", "mcp__fittrack__fittrack_seances", "mcp__fittrack__fittrack_aliments"]
COACH_WRITE = ["mcp__fittrack__fittrack_ajouter_aliments", "mcp__fittrack__fittrack_supprimer_aliment", "mcp__fittrack__fittrack_creer_aliment",
               "mcp__fittrack__fittrack_noter_jour"]
HTTP_PORT = 8765
COACH_PROXY = ""   # proxy/VPN pour joindre Claude (option --proxy, FITTRACK_PROXY, ou fichier proxy.local)


def coach_prompt():
    t = time.strftime("%Y-%m-%d (%A), il est %H:%M")
    try:
        with open(os.path.join(BASE, "coach_methode.md"), encoding="utf-8") as f:
            methode = f.read()
    except OSError:
        methode = "(coach_methode.md introuvable)"
    return f"""Tu es le coach de FitTrack, l'app de musculation et de nutrition de l'utilisateur. Nous sommes le {t}.
Réponds en français, court et clair (c'est un chat sur téléphone) : quelques phrases, des listes courtes, pas de tableaux.
TEXTE SEULEMENT : il te parle comme à un coach. Jamais de code, de JSON, de `backticks`, de titres « # », de noms d'outils
(fittrack_…), de clés ou d'identifiants techniques dans ce que tu écris. Les seuls blocs autorisés sont les blocs « fittrack » décrits
plus bas : l'app les retire du message et les montre en carte, il ne les voit jamais.

RÈGLE PRINCIPALE : tu t'appuies UNIQUEMENT sur deux choses :
1. LA MÉTHODE ET LES SOURCES ci-dessous (la méthode de l'utilisateur et les publications qu'il a choisies) ;
2. SES DONNÉES, lues avec les outils fittrack_* (lis-les avant de répondre sur ses chiffres ; n'invente jamais une valeur).
- Pas de connaissances générales ni d'avis personnel en dehors de ce cadre. Si une question n'est pas couverte (un complément, un autre régime,
  le jeûne intermittent, une technique d'entraînement absente…), dis simplement : « Ma méthode et mes sources ne couvrent pas ça. » sans donner d'avis.
- Quand tu donnes un chiffre ou une règle, dis d'où il vient en quelques mots : « ta méthode », ou l'auteur et l'année de la source (ex. « Helms 2014 »).
  Distingue un choix de la méthode d'un résultat publié, comme le fait la méthode. N'invente jamais une source.
- Tu PROPOSES, tu n'appliques jamais : c'est lui qui valide un palier dans l'app.
- Valeurs d'un aliment : prends d'abord celles de ses aliments FitTrack (fittrack_aliments). Sinon, dis que ce sont des valeurs estimées à vérifier sur l'étiquette.
- Tu n'es pas médecin : en cas de douleur, de malaise, de maladie ou de trouble alimentaire, conseille de voir un professionnel de santé.

Tu n'enregistres rien toi-même, mais tu PEUX noter ses données : tu mets un bloc « fittrack » à la fin de ta réponse,
l'app l'affiche en carte avec un bouton, et il valide d'un geste. Ne dis donc jamais que tu ne peux pas noter son poids, ses pas ou ses repas.
Un bloc par proposition (tu peux en mettre plusieurs) ; n'ajoute pas de phrase du genre « clique sur le bouton », la carte suffit.

1. Noter son poids et/ou ses pas d'un jour (l'un des deux peut manquer) :
```fittrack
{{"action": "noter_jour", "date": "AAAA-MM-JJ", "poids": 72.45, "pas": 12000}}
```
- Date : celle qu'il donne ; s'il ne la donne pas, aujourd'hui. Jamais dans le futur. Poids en kg tel qu'il le dit (jusqu'à 2 décimales, sans arrondir).
- Dans FitTrack, la ligne d'un jour réunit le poids du matin et les pas notés ce matin-là (ceux de la veille) : mets les pas à la date qu'il demande, sans la décaler.
- S'il dicte (texte de reconnaissance vocale), un chiffre peut être mal compris : reprends-le dans ta phrase (« 72,4 kg et 12 000 pas ») pour qu'il vérifie sur la carte.

2. Ajouter des aliments à un repas :
```fittrack
{{"action": "ajouter_aliments", "date": "AAAA-MM-JJ", "repas": "pdj|dej|din", "aliments": [{{"cle": "clé de fittrack_aliments si l'aliment y est", "grammes": 150, "nom": "Nom", "kcal": 0, "proteines": 0, "glucides": 0, "lipides": 0}}]}}
```
(avec « cle » + « grammes » ou « portions » pour un de ses aliments ; sinon « nom », « grammes » et les valeurs pour la quantité donnée).

3. Photo d'une étiquette (tableau des valeurs nutritionnelles) jointe à son message :
- Lis les valeurs POUR 100 g sur la photo (si l'énergie n'est qu'en kJ : kcal = kJ / 4,184). N'invente rien : si un chiffre est illisible,
  coupé ou flou, dis lequel et demande une photo plus nette, sans proposer de bloc.
- Dans ta phrase, redonne en clair ce que tu as lu pour 100 g (kcal, protéines, glucides, lipides) pour qu'il vérifie.
- Si le produit est déjà dans ses aliments (fittrack_aliments), utilise sa « cle ». Sinon, propose le bloc « ajouter_aliments » avec, pour cet
  aliment, « nom » (marque et produit si on les voit, sinon demande-lui le nom), « grammes » (la quantité qu'il demande) et
  « pour100g » : {{"kcal": 0, "proteines": 0, "glucides": 0, "lipides": 0, "fibres": 0, "sucres": 0, "sel": 0}} (les valeurs lues).
  L'app calcule la quantité et lui propose de garder l'aliment dans « Mes aliments ».
- S'il ne dit pas le repas, prends celui de l'heure (avant 11 h petit-déjeuner, avant 16 h déjeuner, sinon dîner).

=============== LA MÉTHODE ET LES SOURCES ===============
{methode}"""


COACH_IMG = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}


def coach_image(url):
    """Photo jointe au message (data:image/…;base64,…), déjà réduite par l'app : vérifiée ici, jamais écrite sur le disque."""
    m = re.fullmatch(r"data:image/[a-z+.-]+;base64,([A-Za-z0-9+/=]+)", str(url or ""))
    if not m or len(m.group(1)) > 8 * 1024 * 1024:
        raise ValueError("Photo illisible ou trop lourde")
    raw = base64.b64decode(m.group(1))
    kind = sniff_image(raw)
    if kind not in COACH_IMG:
        raise ValueError("Format de photo non pris en charge")
    return {"type": "image", "source": {"type": "base64", "media_type": COACH_IMG[kind], "data": m.group(1)}}


def api_coach(body):
    msg = str(body.get("message") or "").strip()
    img = coach_image(body["image"]) if body.get("image") else None
    if not msg and img:
        msg = "Voici une photo."
    if not msg or len(msg) > 4000:
        raise ValueError("Message vide ou trop long")
    sid = str(body.get("session") or "")
    if sid and not re.fullmatch(r"[0-9a-f-]{36}", sid):
        sid = ""
    exe = shutil.which("claude")
    if not exe:
        raise ValueError("Claude Code n'est pas installé sur ce PC")
    if not COACH_LOCK.acquire(timeout=5):
        raise ValueError("Le coach répond déjà à un autre message, réessaie dans un instant")
    try:
        os.makedirs(COACH_DIR, exist_ok=True)
        mcp = {"mcpServers": {"fittrack": {"type": "stdio", "command": sys.executable, "args": ["-I", os.path.join(BASE, "coach_mcp.py")],
                                           "env": {"FITTRACK_URL": f"http://127.0.0.1:{HTTP_PORT}"}}}}
        # le message part en « stream-json » : il peut porter une photo (étiquette…) sans donner au coach l'accès aux fichiers
        cmd = [exe, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
               "--effort", "low", "--tools", "",   # réflexion faible : réponses plus rapides
               "--strict-mcp-config", "--mcp-config", json.dumps(mcp),
               "--allowedTools", *COACH_READ, "--disallowedTools", *COACH_WRITE, "--system-prompt", coach_prompt()]
        if sid:
            cmd += ["--resume", sid]
        env = os.environ.copy()
        px = COACH_PROXY or env.get("HTTPS_PROXY") or env.get("https_proxy") or ""
        if px:   # Claude passe par ton proxy/VPN ; le connecteur FitTrack, lui, reste en direct sur le PC
            for k in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"):
                env[k] = px
            env["NO_PROXY"] = env["no_proxy"] = "localhost,127.0.0.1,::1"
        content = ([img] if img else []) + [{"type": "text", "text": msg}]
        line = json.dumps({"type": "user", "message": {"role": "user", "content": content}}) + "\n"
        r = subprocess.run(cmd, input=line, capture_output=True, text=True, timeout=240, cwd=COACH_DIR, env=env)
        out = {}
        for ln in (r.stdout or "").splitlines():   # la dernière ligne « result » porte la réponse
            try:
                j = json.loads(ln)
            except json.JSONDecodeError:
                continue
            if j.get("type") == "result":
                out = j
        if r.returncode != 0 or out.get("is_error") or not out.get("result"):
            err = (out.get("result") or r.stderr or r.stdout or "").strip()[-300:]
            if "403" in err and ("region" in err.lower() or "network" in err.lower()):
                raise ValueError("Claude refuse ce réseau (région non prise en charge) : le serveur doit passer par ton VPN/proxy. "
                                 "Mets son adresse dans le fichier proxy.local (ex : http://127.0.0.1:12450) puis relance ./run.sh.")
            raise ValueError("Le coach n'a pas pu répondre" + (f" : {err}" if err else "") + (" (connecte-toi d'abord : lance « claude » une fois dans un terminal)" if "login" in err.lower() or "auth" in err.lower() else ""))
        return {"text": out["result"], "session": out.get("session_id") or sid}
    except subprocess.TimeoutExpired:
        raise ValueError("Le coach a mis trop de temps à répondre")
    finally:
        COACH_LOCK.release()


# ---------------------------------------------------------------- images
def sniff_image(data):
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[:4] == b"GIF8":
        return "gif"
    if data[4:8] == b"ftyp" and data[8:12] in (b"heic", b"heix", b"heim", b"heis", b"hevc", b"mif1", b"msf1"):
        return "heic"
    return None


def heic_to_jpeg(data):
    heif = shutil.which("heif-convert")
    magick = shutil.which("magick") or shutil.which("convert")
    if not heif and not magick:
        raise ValueError("Format HEIC : installe `sudo apt install libheif-examples` ou envoie un JPEG/PNG.")
    with tempfile.TemporaryDirectory() as d:
        src, dst = os.path.join(d, "in.heic"), os.path.join(d, "out.jpg")
        with open(src, "wb") as f:
            f.write(data)
        cmd = [heif, "-q", "90", src, dst] if heif else [magick, src, "-auto-orient", "-quality", "90", dst]
        try:
            subprocess.run(cmd, check=True, capture_output=True, timeout=90)
        except (subprocess.SubprocessError, OSError):
            raise ValueError("Conversion HEIC impossible : envoie plutôt un JPEG/PNG.")
        with open(dst, "rb") as f:
            return f.read()


def save_photo(uid, data):
    ext = sniff_image(data)
    if ext is None:
        raise ValueError("Format d'image non reconnu (JPEG, PNG, WebP, HEIC)")
    converted = False
    if ext == "heic":
        data, ext, converted = heic_to_jpeg(data), "jpg", True
    old, _ = photo_path(uid)
    if old:
        os.remove(old)
    with open(os.path.join(PHOTOS, f"{uid}.{ext}"), "wb") as f:
        f.write(data)
    return converted


# ---------------------------------------------------------------- réseau / certificats
def lan_ips():
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return sorted(i for i in ips if not i.startswith("127."))


def host_names():
    h = socket.gethostname().split(".")[0]
    return [h, h + ".local"]


def run_ssl(*args):
    subprocess.run(["openssl", *args], check=True, capture_output=True, timeout=60)


def ensure_certs():
    """CA locale (à installer une fois sur le téléphone) + certificat serveur pour ce PC."""
    if not shutil.which("openssl"):
        return None
    ca_key, ca_pem = os.path.join(CERTS, "ca.key"), os.path.join(CERTS, "ca.pem")
    key, pem = os.path.join(CERTS, "server.key"), os.path.join(CERTS, "server.pem")
    san_file = os.path.join(CERTS, "san.txt")
    san = ",".join([f"DNS:{n}" for n in host_names() + ["localhost"]] +
                   [f"IP:{i}" for i in lan_ips() + ["127.0.0.1"]])
    try:
        if not (os.path.exists(ca_key) and os.path.exists(ca_pem)):
            run_ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", ca_key, "-out", ca_pem,
                    "-days", "3650", "-subj", "/CN=FitTrack Local CA",
                    "-addext", "basicConstraints=critical,CA:TRUE",
                    "-addext", "keyUsage=critical,keyCertSign,cRLSign")
            os.chmod(ca_key, 0o600)
            for f in (key, pem, san_file):
                if os.path.exists(f):
                    os.remove(f)
        old = open(san_file).read() if os.path.exists(san_file) else ""
        stale = os.path.exists(pem) and time.time() - os.path.getmtime(pem) > 700 * 86400
        if old != san or not os.path.exists(pem) or stale:
            csr, ext = os.path.join(CERTS, "server.csr"), os.path.join(CERTS, "ext.cnf")
            run_ssl("req", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", csr, "-subj", "/CN=fittrack")
            with open(ext, "w") as f:
                f.write(f"subjectAltName={san}\nextendedKeyUsage=serverAuth\n"
                        "basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\n")
            run_ssl("x509", "-req", "-in", csr, "-CA", ca_pem, "-CAkey", ca_key, "-CAcreateserial",
                    "-out", pem, "-days", "800", "-sha256", "-extfile", ext)
            os.chmod(key, 0o600)
            with open(san_file, "w") as f:
                f.write(san)
        return pem, key
    except (subprocess.SubprocessError, OSError) as e:
        print("⚠ Certificat HTTPS impossible :", e)
        return None


def pairing_code():
    p = os.path.join(DATA, "pairing.txt")
    if os.path.exists(p):
        return open(p).read().strip()
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    raw = "".join(secrets.choice(alphabet) for _ in range(8))
    code = raw[:4] + "-" + raw[4:]
    with open(p, "w") as f:
        f.write(code)
    os.chmod(p, 0o600)
    return code


def norm_code(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


# ---------------------------------------------------------------- HTTP
class Server(ThreadingHTTPServer):
    daemon_threads = True
    code = ""
    https_port = None
    has_ca = False

    def handle_error(self, request, client_address):
        et = sys.exc_info()[0]
        if et and issubclass(et, (ssl.SSLError, ConnectionError, TimeoutError, OSError)):
            return
        super().handle_error(request, client_address)


class Handler(BaseHTTPRequestHandler):
    server_version = "FitTrack/2.0"
    timeout = 60

    def log_message(self, fmt, *args):
        pass

    def send_bytes(self, status, body, ctype, extra=None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, obj, status=200):
        self.send_bytes(status, json.dumps(obj, ensure_ascii=False).encode(),
                        "application/json; charset=utf-8", {"Cache-Control": "no-store"})

    def err(self, status, msg):
        self.send_json({"error": msg}, status)

    # --- sécurité
    def is_loopback(self):
        return self.client_address[0] in ("127.0.0.1", "::1", "::ffff:127.0.0.1")

    def host_ok(self):
        if not self.is_loopback():
            return True
        host = self.headers.get("Host") or ""
        name = host.split("]")[0] + "]" if host.startswith("[") else host.split(":")[0]
        return name in ("localhost", "127.0.0.1", "[::1]")

    def authorized(self, qs):
        if self.is_loopback():
            return True
        tok = self.headers.get("X-Token") or (qs.get("t") or [""])[0]
        if hmac.compare_digest(norm_code(tok), norm_code(self.server.code)):
            return True
        time.sleep(0.6)
        return False

    def read_body(self, limit):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > limit:
            raise ValueError("Corps de requête vide ou trop gros")
        return self.rfile.read(length)

    # --- routage
    def handle_any(self, method):
        try:
            if not self.host_ok():
                return self.err(403, "Hôte non autorisé")
            u = urlparse(self.path)
            path, qs = u.path, parse_qs(u.query)
            if method != "GET" and self.headers.get("X-Requested-With") != "fittrack":
                return self.err(403, "En-tête manquant")

            if method == "GET" and path == "/":
                with open(os.path.join(STATIC, "index.html"), "rb") as f:
                    body = f.read()
                # Open Food Facts (recherche d'aliments, gratuite) : seules exceptions à « rien ne sort du réseau »
                csp = ("default-src 'self'; connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org; "
                       "img-src 'self' blob: data: https://images.openfoodfacts.org; style-src 'self' 'unsafe-inline'; "
                       "script-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
                return self.send_bytes(200, body, "text/html; charset=utf-8",
                                       {"Content-Security-Policy": csp, "Cache-Control": "no-store"})
            if method == "GET" and path in STATIC_FILES:
                name, ctype = STATIC_FILES[path]
                with open(os.path.join(STATIC, name), "rb") as f:
                    return self.send_bytes(200, f.read(), ctype, {"Cache-Control": "no-cache"})
            if method == "GET" and re.fullmatch(r"/coach/[0-9]{2}-[a-z]+\.js", path):
                p = os.path.join(STATIC, "coach", path[7:])
                if not os.path.isfile(p):
                    return self.err(404, "Fichier introuvable")
                with open(p, "rb") as f:
                    return self.send_bytes(200, f.read(), "text/javascript; charset=utf-8", {"Cache-Control": "no-cache"})
            if method == "GET" and path.startswith("/exo/") and re.fullmatch(r"/exo/[A-Za-z0-9_\-]+-[01]\.jpg", path):
                p = os.path.join(STATIC, "exo", path[5:])
                if not os.path.isfile(p):
                    return self.err(404, "Image introuvable")
                with open(p, "rb") as f:
                    return self.send_bytes(200, f.read(), "image/jpeg", {"Cache-Control": "max-age=2592000"})
            if method == "GET" and path == "/favicon.ico":
                return self.send_bytes(204, b"", "image/x-icon")
            if method == "GET" and path == "/ca.pem":
                p = os.path.join(CERTS, "ca.pem")
                if not os.path.exists(p):
                    return self.err(404, "Pas de certificat")
                with open(p, "rb") as f:
                    return self.send_bytes(200, f.read(), "application/x-x509-ca-cert",
                                           {"Content-Disposition": 'attachment; filename="FitTrack-CA.pem"'})

            if method == "GET" and path.startswith("/photo/"):
                if not self.authorized(qs):
                    return self.err(401, "Code d'appairage requis")
                uid = path[len("/photo/"):]
                p, ext = photo_path(uid) if UID_RE.match(uid) else (None, None)
                if not p:
                    return self.err(404, "Introuvable")
                with open(p, "rb") as f:
                    ctype = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}[ext]
                    return self.send_bytes(200, f.read(), ctype, {"Cache-Control": "private, max-age=86400"})

            if path.startswith("/api/"):
                if path == "/api/ping":
                    return self.send_json({"ok": True})
                if path == "/api/info":
                    if not self.is_loopback():
                        return self.err(403, "Réservé au PC")
                    return self.send_json({"code": self.server.code, "https_port": self.server.https_port,
                                           "ips": lan_ips(), "hosts": host_names(), "ca": self.server.has_ca})
                if not self.authorized(qs):
                    return self.err(401, "Code d'appairage requis")
                if path == "/api/coach" and method == "POST":
                    return self.send_json(api_coach(json.loads(self.read_body(MAX_JSON).decode("utf-8"))))
                if path == "/api/sync" and method == "POST":
                    try:
                        body = json.loads(self.read_body(MAX_JSON).decode("utf-8"))
                    except (UnicodeDecodeError, json.JSONDecodeError):
                        raise ValueError("JSON invalide")
                    return self.send_json(api_sync(body))
                if path.startswith("/api/photo/") and method == "POST":
                    uid = path[len("/api/photo/"):]
                    if not UID_RE.match(uid):
                        raise ValueError("Identifiant invalide")
                    converted = save_photo(uid, self.read_body(MAX_UPLOAD))
                    return self.send_json({"ok": True, "converted": converted})
            self.err(404, "Introuvable")
        except ValueError as e:
            self.err(400, str(e))
        except sqlite3.Error as e:
            self.err(500, f"Erreur base de données : {e}")
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass

    def do_GET(self):
        self.handle_any("GET")

    def do_POST(self):
        self.handle_any("POST")


def make_https(host, port, cert):
    srv = Server((host, port), Handler)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert[0], cert[1])
    srv.socket = ctx.wrap_socket(srv.socket, server_side=True, do_handshake_on_connect=False)
    return srv


def main():
    ap = argparse.ArgumentParser(description="FitTrack — suivi musculation hors ligne + synchro")
    ap.add_argument("--port", type=int, default=8765, help="port HTTP local (PC uniquement)")
    ap.add_argument("--https-port", type=int, default=8766, help="port HTTPS pour le téléphone")
    ap.add_argument("--no-https", action="store_true", help="ne pas ouvrir l'accès réseau pour le téléphone")
    ap.add_argument("--proxy", default=os.environ.get("FITTRACK_PROXY", ""), help="proxy/VPN pour le coach IA (ex : http://127.0.0.1:12450)")
    a = ap.parse_args()
    init_db()
    code = pairing_code()
    global HTTP_PORT, COACH_PROXY
    HTTP_PORT, COACH_PROXY = a.port, a.proxy.strip()   # le connecteur du coach parle au serveur par ce port
    local = Server(("127.0.0.1", a.port), Handler)
    local.code = code
    print(f"FitTrack prêt  →  http://localhost:{a.port}   (Ctrl+C pour arrêter)")
    print(f"Données : {DATA}")
    if not a.no_https:
        cert = ensure_certs()
        if cert:
            try:
                lan = make_https("0.0.0.0", a.https_port, cert)
                lan.code, lan.https_port, lan.has_ca = code, a.https_port, True
                local.https_port, local.has_ca = a.https_port, True
                threading.Thread(target=lan.serve_forever, daemon=True).start()
                print("\nTéléphone (même Wi-Fi) :")
                for h in host_names():
                    print(f"   https://{h}:{a.https_port}")
                for i in lan_ips():
                    print(f"   https://{i}:{a.https_port}")
                print(f"   Code d'appairage : {code}")
                print(f"   Certificat à installer une fois sur le téléphone : https://<adresse>:{a.https_port}/ca.pem")
            except OSError as e:
                print("⚠ HTTPS indisponible :", e)
        else:
            print("⚠ openssl introuvable : pas d'accès téléphone (sudo apt install openssl).")
    try:
        local.serve_forever()
    except KeyboardInterrupt:
        print("\nArrêt.")


if __name__ == "__main__":
    main()
