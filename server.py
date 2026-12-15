#!/usr/bin/env python3
"""
Auto Subtitle Studio — Zero-dependency Python 3 Backend
Features:
  - Serves 2-page Web App: '/' (Dynamic Living Welcome) & '/studio' (Auto Subtitle Studio)
  - Cross-device sync without login via SQLite (data/autosub.db) + LAN access
  - HTTP Range streaming (206 Partial Content) for iOS/iPadOS Safari media playback
  - Gemini Files API + Interactions API (gemini-4-hydrogen / gemini-3.5-flash-lite / gemini-4-neon)
  - Fast macOS avconvert audio extraction for .MOV / .HEVC / .MP4 files
"""

import json
import mimetypes
import os
import re
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR / "data"))).resolve()
MEDIA_DIR = DATA_DIR / "media"
DB_PATH = DATA_DIR / "autosub.db"

DATA_DIR.mkdir(parents=True, exist_ok=True)
MEDIA_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {".mp3", ".mp4", ".mov", ".hevc", ".m4a", ".wav", ".aac", ".webm"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".hevc", ".webm"}
ALLOWED_MODELS = {
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gemini-4-neon",
}
DEFAULT_MODEL = "gemini-4-hydrogen"
MAX_UPLOAD_BYTES = 350 * 1024 * 1024  # 350 MB

DB_LOCK = threading.Lock()


def load_dotenv():
    env_path = BASE_DIR / ".env"
    if not env_path.exists():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception:
        pass


load_dotenv()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db():
    conn = sqlite3.connect(str(DB_PATH), timeout=30.0)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with DB_LOCK:
        conn = get_db()
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    file_name TEXT NOT NULL,
                    file_size INTEGER DEFAULT 0,
                    media_type TEXT DEFAULT 'audio',
                    media_file TEXT DEFAULT '',
                    language TEXT DEFAULT 'auto',
                    subtitles_json TEXT NOT NULL,
                    style_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS downloads (
                    id TEXT PRIMARY KEY,
                    project_id TEXT DEFAULT '',
                    file_name TEXT NOT NULL,
                    format TEXT NOT NULL,
                    line_count INTEGER DEFAULT 0,
                    downloaded_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )
            conn.commit()
        finally:
            conn.close()


init_db()


def get_setting(key: str, default: str = "") -> str:
    with DB_LOCK:
        conn = get_db()
        try:
            row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
            return row["value"] if row else default
        finally:
            conn.close()


def set_setting(key: str, value: str):
    with DB_LOCK:
        conn = get_db()
        try:
            conn.execute(
                "INSERT INTO settings(key, value) VALUES(?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value),
            )
            conn.commit()
        finally:
            conn.close()


def get_effective_api_key(header_key: str = "") -> str:
    if header_key and header_key.strip():
        return header_key.strip()
    saved = get_setting("gemini_api_key", "").strip()
    if saved:
        return saved
    return os.environ.get("GEMINI_API_KEY", "").strip()


def mask_api_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 10:
        return "*" * len(key)
    return f"{key[:6]}...{key[-4:]}"


def get_storage_bytes() -> int:
    total = 0
    if DB_PATH.exists():
        total += DB_PATH.stat().st_size
    if MEDIA_DIR.exists():
        for entry in MEDIA_DIR.iterdir():
            if entry.is_file():
                try:
                    total += entry.stat().st_size
                except OSError:
                    pass
    return total


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def sanitize_filename(name: str) -> str:
    base = os.path.basename(name or "untitled.mp3")
    base = re.sub(r"[^\w\.\-\u0E00-\u0E7F ]+", "_", base).strip()
    return base or "untitled.mp3"


def guess_mime_for_gemini(ext: str) -> tuple:
    """Return (mime_type, content_block_type) suitable for Gemini Files & Interactions API."""
    ext = ext.lower()
    mapping = {
        ".mp3": ("audio/mp3", "audio"),
        ".wav": ("audio/wav", "audio"),
        ".m4a": ("audio/mp4", "audio"),
        ".aac": ("audio/aac", "audio"),
        ".mp4": ("video/mp4", "video"),
        ".mov": ("video/mov", "video"),
        ".hevc": ("video/mp4", "video"),
        ".webm": ("video/webm", "video"),
    }
    return mapping.get(ext, ("audio/mp3", "audio"))


def extract_audio_fast(source_path: Path) -> Path:
    """Extract lightweight M4A/MP3 audio from MOV/HEVC/MP4 using macOS avconvert or Linux ffmpeg."""
    avconvert = shutil.which("avconvert")
    ffmpeg = shutil.which("ffmpeg")
    if not avconvert and not ffmpeg:
        return None

    tmp_dir = Path(tempfile.mkdtemp(prefix="autosub_audio_"))
    out_path = tmp_dir / "extracted.m4a"
    try:
        if avconvert:
            cmd = [
                avconvert,
                "--preset",
                "PresetAppleM4A",
                "--source",
                str(source_path),
                "--output",
                str(out_path),
                "--replace",
            ]
        else:
            cmd = [
                ffmpeg,
                "-y",
                "-i",
                str(source_path),
                "-vn",
                "-ac",
                "1",
                "-b:a",
                "64k",
                str(out_path),
            ]
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=120,
            check=False,
        )
        if proc.returncode == 0 and out_path.exists() and out_path.stat().st_size > 1024:
            return out_path
    except Exception:
        pass
    shutil.rmtree(tmp_dir, ignore_errors=True)
    return None


def make_ssl_context():
    ctx = ssl.create_default_context()
    return ctx


def http_json_request(url: str, method: str = "GET", headers=None, body=None, timeout: int = 180):
    req_headers = dict(headers or {})
    data = None
    if body is not None:
        if isinstance(body, (dict, list)):
            data = json.dumps(body).encode("utf-8")
            req_headers.setdefault("Content-Type", "application/json")
        elif isinstance(body, bytes):
            data = body
        else:
            data = str(body).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=make_ssl_context()) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        try:
            err_json = json.loads(err_body)
            err_msg = err_json.get("error", {}).get("message") or err_body
        except Exception:
            err_msg = err_body or str(e)
        raise RuntimeError(f"Gemini API error ({e.code}): {err_msg}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"ไม่สามารถเชื่อมต่อ Gemini API ได้: {e.reason}")


def gemini_upload_file(file_path: Path, mime_type: str, display_name: str, api_key: str) -> dict:
    num_bytes = file_path.stat().st_size
    start_url = "https://generativelanguage.googleapis.com/upload/v1beta/files"
    start_headers = {
        "x-goog-api-key": api_key,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": str(num_bytes),
        "X-Goog-Upload-Header-Content-Type": mime_type,
        "Content-Type": "application/json",
    }
    _, resp_headers, _ = http_json_request(
        start_url,
        method="POST",
        headers=start_headers,
        body={"file": {"display_name": display_name[:120]}},
        timeout=60,
    )
    upload_url = resp_headers.get("x-goog-upload-url")
    if not upload_url:
        raise RuntimeError("Gemini Files API ไม่ส่ง upload URL กลับมา")

    file_bytes = file_path.read_bytes()
    upload_headers = {
        "Content-Length": str(num_bytes),
        "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize",
        "Content-Type": mime_type,
    }
    _, _, file_resp = http_json_request(
        upload_url,
        method="POST",
        headers=upload_headers,
        body=file_bytes,
        timeout=300,
    )
    file_info = file_resp.get("file", file_resp)
    file_name = file_info.get("name", "")
    state = file_info.get("state", "ACTIVE")

    # Poll until ACTIVE for video/large audio processing
    waited = 0
    while state == "PROCESSING" and waited < 180:
        time.sleep(2.5)
        waited += 2.5
        check_url = f"https://generativelanguage.googleapis.com/v1beta/{file_name}"
        _, _, check_resp = http_json_request(
            check_url,
            method="GET",
            headers={"x-goog-api-key": api_key},
            timeout=30,
        )
        file_info = check_resp.get("file", check_resp)
        state = file_info.get("state", "ACTIVE")

    if state == "FAILED":
        raise RuntimeError("Gemini ไม่สามารถประมวลผลไฟล์สื่อนี้ได้ กรุณาลองแปลงไฟล์หรืออัปโหลดใหม่")

    return file_info


def gemini_delete_file(file_name: str, api_key: str):
    if not file_name:
        return
    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/{file_name}"
        http_json_request(url, method="DELETE", headers={"x-goog-api-key": api_key}, timeout=15)
    except Exception:
        pass


def extract_interaction_text(resp: dict) -> str:
    # Current Interactions API steps schema
    steps = resp.get("steps") or []
    text_parts = []
    for step in reversed(steps):
        if step.get("type") == "model_output":
            for item in step.get("content") or []:
                if item.get("type") == "text" and item.get("text"):
                    text_parts.append(item["text"])
            if text_parts:
                return "".join(text_parts)

    # Fallback: outputs array if returned
    outputs = resp.get("outputs") or []
    for item in outputs:
        if item.get("type") == "text" and item.get("text"):
            text_parts.append(item["text"])
    if text_parts:
        return "".join(text_parts)

    if resp.get("output_text"):
        return str(resp["output_text"])

    return ""


def parse_subtitles_json(raw_text: str) -> dict:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    data = json.loads(cleaned)
    raw_subs = data.get("subtitles", []) if isinstance(data, dict) else data
    subtitles = []
    last_end = 0.0
    for item in raw_subs:
        text = str(item.get("text", "")).strip()
        if not text:
            continue
        try:
            start = max(0.0, float(item.get("start", last_end)))
        except (TypeError, ValueError):
            start = last_end
        try:
            end = float(item.get("end", start + 1.5))
        except (TypeError, ValueError):
            end = start + 1.5
        if start < last_end:
            start = last_end
        if end <= start + 0.15:
            end = round(start + 1.2, 2)
        last_end = end
        subtitles.append(
            {
                "id": f"cue_{uuid.uuid4().hex[:8]}",
                "start": round(start, 2),
                "end": round(end, 2),
                "text": text,
            }
        )
    return {
        "language": data.get("language", "th") if isinstance(data, dict) else "th",
        "subtitles": subtitles,
    }


def transcribe_with_gemini(
    media_path: Path,
    original_name: str,
    language: str,
    model: str,
    api_key: str,
    max_words: int = 4,
) -> dict:
    ext = media_path.suffix.lower()
    upload_path = media_path
    temp_audio = None
    mime_type, block_type = guess_mime_for_gemini(ext)

    # Optimize video files (MOV/HEVC/MP4) by extracting lightweight M4A audio when avconvert/ffmpeg is available
    if ext in VIDEO_EXTENSIONS:
        extracted = extract_audio_fast(media_path)
        if extracted is not None:
            temp_audio = extracted
            upload_path = extracted
            mime_type = "audio/mp4"
            block_type = "audio"

    file_info = None
    try:
        file_info = gemini_upload_file(upload_path, mime_type, original_name, api_key)
        file_uri = file_info.get("uri")
        actual_mime = file_info.get("mimeType") or file_info.get("mime_type") or mime_type

        lang_hint = {
            "th": "ภาษาไทย (Thai)",
            "en": "English",
            "auto": "ตรวจจับภาษาอัตโนมัติ (รองรับทั้งไทย อังกฤษ และพูดปนกัน)",
        }.get(language, "ตรวจจับภาษาอัตโนมัติ")

        max_words = max(2, min(5, int(max_words or 4)))
        min_words = max(1, max_words - 1)

        prompt = (
            "คุณคือผู้เชี่ยวชาญด้านการทำคำบรรยาย (Subtitle) สไตล์โซเชียลมีเดียระดับมืออาชีพ\n"
            f"ภาษาเป้าหมาย: {lang_hint}\n\n"
            "งานของคุณ:\n"
            "1. ถอดเสียงพูดทั้งหมดในไฟล์นี้อย่างแม่นยำตามเสียงจริง พร้อมระบุเวลาเริ่มต้น (start) และเวลาสิ้นสุด (end) เป็นวินาทีทศนิยม 2 ตำแหน่ง\n"
            f"2. แบ่งแต่ละบรรทัดซับให้สั้น กระชับ อ่านง่าย รู้เรื่อง โดยจำกัด **บรรทัดละประมาณ {min_words}–{max_words} คำ (ไม่เกิน {max_words} คำต่อบรรทัด)** (แบ่งตามกลุ่มคำความหมายสมบูรณ์ ห้ามตัดกลางคำ และไม่ปล่อยคำลอยที่อ่านไม่รู้เรื่อง)\n"
            "3. เรียงเวลาจากน้อยไปมาก ไม่ให้เวลาซ้อนทับกัน และครอบคลุมตั้งแต่คำแรกจนจบเสียง\n"
            "4. ตอบกลับเป็น JSON ตาม Schema เท่านั้น ห้ามเพิ่มข้อความอธิบายอื่น"
        )

        payload = {
            "model": model if model in ALLOWED_MODELS else DEFAULT_MODEL,
            "input": [
                {"type": "text", "text": prompt},
                {
                    "type": block_type,
                    "uri": file_uri,
                    "mime_type": actual_mime,
                },
            ],
            "response_format": {
                "type": "text",
                "mime_type": "application/json",
                "schema": {
                    "type": "object",
                    "properties": {
                        "language": {
                            "type": "string",
                            "description": "Detected primary language code such as th or en",
                        },
                        "subtitles": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "start": {
                                        "type": "number",
                                        "description": "Start timestamp in seconds",
                                    },
                                    "end": {
                                        "type": "number",
                                        "description": "End timestamp in seconds",
                                    },
                                    "text": {
                                        "type": "string",
                                        "description": "Natural readable subtitle phrase with max 3-4 words",
                                    },
                                },
                                "required": ["start", "end", "text"],
                            },
                        },
                    },
                    "required": ["subtitles"],
                },
            },
        }

        _, _, resp = http_json_request(
            "https://generativelanguage.googleapis.com/v1beta/interactions",
            method="POST",
            headers={
                "x-goog-api-key": api_key,
                "Content-Type": "application/json",
                "Api-Revision": "2026-05-20",
            },
            body=payload,
            timeout=300,
        )

        raw_text = extract_interaction_text(resp)
        if not raw_text:
            raise RuntimeError("Gemini ไม่ได้ส่งข้อความคำบรรยายกลับมา กรุณาลองใหม่อีกครั้ง")
        return parse_subtitles_json(raw_text)
    finally:
        if file_info and file_info.get("name"):
            gemini_delete_file(file_info["name"], api_key)
        if temp_audio is not None:
            shutil.rmtree(temp_audio.parent, ignore_errors=True)


class AutoSubHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        ts = datetime.now().strftime("%H:%M:%S")
        sys.stdout.write(f"[{ts}] {self.address_string()} - {format % args}\n")
        sys.stdout.flush()

    def send_json(self, data, status=HTTPStatus.OK):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, message: str, status=HTTPStatus.BAD_REQUEST):
        self.send_json({"ok": False, "error": message}, status=status)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        if length > 25 * 1024 * 1024:
            raise ValueError("Payload too large")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, X-File-Name, X-Language, X-Model, X-Api-Key, X-Max-Words",
        )
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            return self.handle_health()
        if path == "/api/state":
            return self.handle_get_state()
        if path.startswith("/media/"):
            return self.handle_serve_media(path[len("/media/") :])

        # Two-page routing
        if path in ("/", "/index.html"):
            return self.serve_static_file(PUBLIC_DIR / "index.html")
        if path in ("/studio", "/studio/", "/studio.html"):
            return self.serve_static_file(PUBLIC_DIR / "studio.html")

        # Static assets inside public/
        rel = path.lstrip("/")
        target = (PUBLIC_DIR / rel).resolve()
        if str(target).startswith(str(PUBLIC_DIR.resolve())) and target.is_file():
            return self.serve_static_file(target)

        self.send_error_json("Not found", HTTPStatus.NOT_FOUND)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/settings":
            return self.handle_save_settings()
        if path == "/api/projects":
            return self.handle_save_project()
        if path == "/api/downloads":
            return self.handle_record_download()
        if path == "/api/transcribe":
            return self.handle_transcribe()
        if path == "/api/upload-media":
            return self.handle_upload_media_only()

        self.send_error_json("Not found", HTTPStatus.NOT_FOUND)

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/clear-all":
            return self.handle_clear_all()
        if path.startswith("/api/projects/"):
            project_id = urllib.parse.unquote(path[len("/api/projects/") :]).strip("/")
            return self.handle_delete_project(project_id)

        self.send_error_json("Not found", HTTPStatus.NOT_FOUND)

    def get_lan_url(self) -> str:
        render_url = os.environ.get("RENDER_EXTERNAL_URL", "").strip().rstrip("/")
        if render_url:
            return render_url
        railway_domain = os.environ.get("RAILWAY_PUBLIC_DOMAIN", "").strip().rstrip("/")
        if railway_domain:
            return f"https://{railway_domain}"
        req_host = (self.headers.get("Host") or "").strip()
        if req_host and not req_host.startswith(("localhost", "127.0.0.1")):
            proto = (self.headers.get("X-Forwarded-Proto") or "http").split(",")[0].strip()
            return f"{proto}://{req_host}"
        port = self.server.server_port
        ip = get_lan_ip()
        return f"http://{ip}:{port}"

    def handle_health(self):
        key = get_effective_api_key()
        self.send_json(
            {
                "ok": True,
                "hasApiKey": bool(key),
                "apiKeyMasked": mask_api_key(key),
                "lanUrl": self.get_lan_url(),
                "storageBytes": get_storage_bytes(),
                "avconvertAvailable": bool(shutil.which("avconvert")),
                "ffmpegAvailable": bool(shutil.which("ffmpeg")),
            }
        )

    def handle_get_state(self):
        with DB_LOCK:
            conn = get_db()
            try:
                proj_rows = conn.execute(
                    "SELECT * FROM projects ORDER BY updated_at DESC"
                ).fetchall()
                dl_rows = conn.execute(
                    "SELECT * FROM downloads ORDER BY downloaded_at DESC LIMIT 30"
                ).fetchall()
            finally:
                conn.close()

        projects = []
        for r in proj_rows:
            try:
                subs = json.loads(r["subtitles_json"])
            except Exception:
                subs = []
            try:
                style = json.loads(r["style_json"])
            except Exception:
                style = {}
            media_file = r["media_file"] or ""
            media_exists = bool(media_file and (MEDIA_DIR / media_file).is_file())
            projects.append(
                {
                    "id": r["id"],
                    "fileName": r["file_name"],
                    "fileSize": r["file_size"],
                    "mediaType": r["media_type"],
                    "mediaFile": media_file if media_exists else "",
                    "mediaUrl": f"/media/{urllib.parse.quote(media_file)}" if media_exists else "",
                    "language": r["language"],
                    "subtitles": subs,
                    "style": style,
                    "createdAt": r["created_at"],
                    "updatedAt": r["updated_at"],
                }
            )

        downloads = [
            {
                "id": d["id"],
                "projectId": d["project_id"],
                "fileName": d["file_name"],
                "format": d["format"],
                "lineCount": d["line_count"],
                "downloadedAt": d["downloaded_at"],
            }
            for d in dl_rows
        ]

        key = get_effective_api_key()
        self.send_json(
            {
                "ok": True,
                "projects": projects,
                "downloads": downloads,
                "latestDownload": downloads[0] if downloads else None,
                "storageBytes": get_storage_bytes(),
                "hasApiKey": bool(key),
                "apiKeyMasked": mask_api_key(key),
                "defaultModel": get_setting("default_model", DEFAULT_MODEL),
                "lanUrl": self.get_lan_url(),
            }
        )

    def handle_save_settings(self):
        try:
            body = self.read_json_body()
        except Exception as e:
            return self.send_error_json(f"ข้อมูลไม่ถูกต้อง: {e}")

        if "geminiApiKey" in body:
            api_key = str(body.get("geminiApiKey") or "").strip()
            set_setting("gemini_api_key", api_key)

        if "defaultModel" in body:
            model = str(body.get("defaultModel") or DEFAULT_MODEL).strip()
            if model in ALLOWED_MODELS:
                set_setting("default_model", model)

        key = get_effective_api_key()
        self.send_json(
            {
                "ok": True,
                "hasApiKey": bool(key),
                "apiKeyMasked": mask_api_key(key),
                "defaultModel": get_setting("default_model", DEFAULT_MODEL),
            }
        )

    def handle_save_project(self):
        try:
            body = self.read_json_body()
        except Exception as e:
            return self.send_error_json(f"ข้อมูลโปรเจกต์ไม่ถูกต้อง: {e}")

        project_id = str(body.get("id") or f"proj_{uuid.uuid4().hex[:10]}")
        file_name = sanitize_filename(body.get("fileName") or "untitled_audio.mp3")
        file_size = int(body.get("fileSize") or 0)
        media_type = str(body.get("mediaType") or "audio")
        media_file = os.path.basename(str(body.get("mediaFile") or ""))
        language = str(body.get("language") or "auto")
        subtitles = body.get("subtitles") or []
        style = body.get("style") or {}
        ts = now_iso()

        with DB_LOCK:
            conn = get_db()
            try:
                existing = conn.execute(
                    "SELECT created_at FROM projects WHERE id = ?", (project_id,)
                ).fetchone()
                created_at = existing["created_at"] if existing else ts
                conn.execute(
                    """
                    INSERT INTO projects
                      (id, file_name, file_size, media_type, media_file, language,
                       subtitles_json, style_json, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                      file_name = excluded.file_name,
                      file_size = excluded.file_size,
                      media_type = excluded.media_type,
                      media_file = CASE WHEN excluded.media_file != '' THEN excluded.media_file ELSE projects.media_file END,
                      language = excluded.language,
                      subtitles_json = excluded.subtitles_json,
                      style_json = excluded.style_json,
                      updated_at = excluded.updated_at
                    """,
                    (
                        project_id,
                        file_name,
                        file_size,
                        media_type,
                        media_file,
                        language,
                        json.dumps(subtitles, ensure_ascii=False),
                        json.dumps(style, ensure_ascii=False),
                        created_at,
                        ts,
                    ),
                )
                conn.commit()
            finally:
                conn.close()

        self.send_json(
            {
                "ok": True,
                "id": project_id,
                "updatedAt": ts,
                "storageBytes": get_storage_bytes(),
            }
        )

    def handle_record_download(self):
        try:
            body = self.read_json_body()
        except Exception as e:
            return self.send_error_json(f"ข้อมูลไม่ถูกต้อง: {e}")

        dl_id = f"dl_{uuid.uuid4().hex[:10]}"
        project_id = str(body.get("projectId") or "")
        file_name = sanitize_filename(body.get("fileName") or "untitled.mp3")
        fmt = str(body.get("format") or "srt").lower()
        line_count = int(body.get("lineCount") or 0)
        ts = now_iso()

        with DB_LOCK:
            conn = get_db()
            try:
                conn.execute(
                    """
                    INSERT INTO downloads (id, project_id, file_name, format, line_count, downloaded_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (dl_id, project_id, file_name, fmt, line_count, ts),
                )
                conn.commit()
            finally:
                conn.close()

        self.send_json(
            {
                "ok": True,
                "download": {
                    "id": dl_id,
                    "projectId": project_id,
                    "fileName": file_name,
                    "format": fmt,
                    "lineCount": line_count,
                    "downloadedAt": ts,
                },
            }
        )

    def handle_delete_project(self, project_id: str):
        if not project_id:
            return self.send_error_json("ไม่พบรหัสโปรเจกต์")

        media_file = ""
        with DB_LOCK:
            conn = get_db()
            try:
                row = conn.execute(
                    "SELECT media_file FROM projects WHERE id = ?", (project_id,)
                ).fetchone()
                if row:
                    media_file = row["media_file"] or ""
                conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
                conn.commit()
            finally:
                conn.close()

        if media_file:
            target = (MEDIA_DIR / os.path.basename(media_file)).resolve()
            if str(target).startswith(str(MEDIA_DIR.resolve())) and target.is_file():
                try:
                    target.unlink()
                except OSError:
                    pass

        self.send_json({"ok": True, "deletedId": project_id, "storageBytes": get_storage_bytes()})

    def handle_clear_all(self):
        with DB_LOCK:
            conn = get_db()
            try:
                conn.execute("DELETE FROM projects")
                conn.execute("DELETE FROM downloads")
                conn.commit()
                conn.execute("VACUUM")
            finally:
                conn.close()

        if MEDIA_DIR.exists():
            for entry in MEDIA_DIR.iterdir():
                if entry.is_file():
                    try:
                        entry.unlink()
                    except OSError:
                        pass

        self.send_json({"ok": True, "storageBytes": get_storage_bytes()})

    def save_uploaded_stream(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            raise ValueError("ไม่พบไฟล์ที่อัปโหลด")
        if length > MAX_UPLOAD_BYTES:
            raise ValueError("ไฟล์มีขนาดใหญ่เกิน 350 MB")

        raw_name = urllib.parse.unquote(self.headers.get("X-File-Name", "upload.mp3"))
        safe_name = sanitize_filename(raw_name)
        ext = Path(safe_name).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise ValueError(
                f"ไม่รองรับไฟล์นามสกุล {ext or '(ไม่ระบุ)'} รองรับเฉพาะ .mp3, .mp4, .MOV, .HEVC"
            )

        stored_name = f"{uuid.uuid4().hex[:12]}_{safe_name}"
        dest_path = MEDIA_DIR / stored_name

        remaining = length
        with open(dest_path, "wb") as out:
            while remaining > 0:
                chunk = self.rfile.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                out.write(chunk)
                remaining -= len(chunk)

        media_type = "video" if ext in VIDEO_EXTENSIONS else "audio"
        return dest_path, safe_name, stored_name, length, media_type

    def handle_upload_media_only(self):
        try:
            _, safe_name, stored_name, length, media_type = self.save_uploaded_stream()
        except ValueError as e:
            return self.send_error_json(str(e), HTTPStatus.BAD_REQUEST)
        except Exception as e:
            return self.send_error_json(f"อัปโหลดไฟล์ไม่สำเร็จ: {e}", HTTPStatus.INTERNAL_SERVER_ERROR)

        self.send_json(
            {
                "ok": True,
                "fileName": safe_name,
                "fileSize": length,
                "mediaType": media_type,
                "mediaFile": stored_name,
                "mediaUrl": f"/media/{urllib.parse.quote(stored_name)}",
                "storageBytes": get_storage_bytes(),
            }
        )

    def handle_transcribe(self):
        api_key = get_effective_api_key(self.headers.get("X-Api-Key", ""))
        language = (self.headers.get("X-Language") or "auto").strip()
        model = (self.headers.get("X-Model") or get_setting("default_model", DEFAULT_MODEL)).strip()
        try:
            max_words = max(2, min(5, int(self.headers.get("X-Max-Words") or 4)))
        except (TypeError, ValueError):
            max_words = 4

        try:
            dest_path, safe_name, stored_name, length, media_type = self.save_uploaded_stream()
        except ValueError as e:
            return self.send_error_json(str(e), HTTPStatus.BAD_REQUEST)
        except Exception as e:
            return self.send_error_json(f"รับไฟล์ไม่สำเร็จ: {e}", HTTPStatus.INTERNAL_SERVER_ERROR)

        if not api_key:
            return self.send_json(
                {
                    "ok": False,
                    "needsApiKey": True,
                    "error": "ยังไม่ได้ตั้งค่า Gemini API Key กรุณาใส่ API Key ที่ปุ่ม 'ตั้งค่า AI' ด้านบนก่อนสร้างซับอัตโนมัติ",
                    "mediaFile": stored_name,
                    "mediaUrl": f"/media/{urllib.parse.quote(stored_name)}",
                    "mediaType": media_type,
                    "fileName": safe_name,
                    "fileSize": length,
                },
                status=HTTPStatus.BAD_REQUEST,
            )

        try:
            result = transcribe_with_gemini(dest_path, safe_name, language, model, api_key, max_words)
        except Exception as e:
            return self.send_json(
                {
                    "ok": False,
                    "error": str(e),
                    "mediaFile": stored_name,
                    "mediaUrl": f"/media/{urllib.parse.quote(stored_name)}",
                    "mediaType": media_type,
                    "fileName": safe_name,
                    "fileSize": length,
                },
                status=HTTPStatus.BAD_GATEWAY,
            )

        self.send_json(
            {
                "ok": True,
                "fileName": safe_name,
                "fileSize": length,
                "mediaType": media_type,
                "mediaFile": stored_name,
                "mediaUrl": f"/media/{urllib.parse.quote(stored_name)}",
                "language": result.get("language", language),
                "modelUsed": model if model in ALLOWED_MODELS else DEFAULT_MODEL,
                "subtitles": result.get("subtitles", []),
                "storageBytes": get_storage_bytes(),
            }
        )

    def handle_serve_media(self, raw_filename: str):
        filename = os.path.basename(urllib.parse.unquote(raw_filename))
        target = (MEDIA_DIR / filename).resolve()
        if not str(target).startswith(str(MEDIA_DIR.resolve())) or not target.is_file():
            return self.send_error_json("ไม่พบไฟล์สื่อ", HTTPStatus.NOT_FOUND)

        file_size = target.stat().st_size
        ext = target.suffix.lower()
        content_type = {
            ".mp3": "audio/mpeg",
            ".m4a": "audio/mp4",
            ".wav": "audio/wav",
            ".aac": "audio/aac",
            ".mp4": "video/mp4",
            ".mov": "video/quicktime",
            ".hevc": "video/mp4",
            ".webm": "video/webm",
        }.get(ext, mimetypes.guess_type(str(target))[0] or "application/octet-stream")

        range_header = self.headers.get("Range")
        start = 0
        end = file_size - 1
        status = HTTPStatus.OK

        if range_header and range_header.startswith("bytes="):
            match = re.match(r"bytes=(\d*)-(\d*)", range_header)
            if match:
                if match.group(1):
                    start = int(match.group(1))
                if match.group(2):
                    end = min(int(match.group(2)), file_size - 1)
                if start >= file_size:
                    self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                status = HTTPStatus.PARTIAL_CONTENT

        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == HTTPStatus.PARTIAL_CONTENT:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()

        with open(target, "rb") as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(256 * 1024, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except BrokenPipeError:
                    break
                remaining -= len(chunk)

    def serve_static_file(self, filepath: Path):
        if not filepath.is_file():
            return self.send_error_json("File not found", HTTPStatus.NOT_FOUND)
        ext = filepath.suffix.lower()
        content_type = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".ico": "image/x-icon",
        }.get(ext, "application/octet-stream")
        body = filepath.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)


def main():
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer((host, port), AutoSubHandler)
    lan_ip = get_lan_ip()
    print("\n✨ Auto Subtitle Studio พร้อมใช้งานแล้ว!")
    print(f"   💻 คอมพิวเตอร์ : http://localhost:{port}")
    print(f"   📱 iPad/มือถือ : http://{lan_ip}:{port}  (เชื่อมต่อ Wi-Fi เดียวกันเพื่อซิงก์ข้อมูลทันที)")
    print("   กด Ctrl+C เพื่อหยุดเซิร์ฟเวอร์\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nกำลังปิดเซิร์ฟเวอร์...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
