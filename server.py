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

import base64
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import math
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
INLINE_AUDIO_MAX_BYTES = 12 * 1024 * 1024  # 12 MB raw (~16 MB base64, well under 20 MB inline limit)
CHUNK_THRESHOLD_SECONDS = 95.0  # Split files longer than 95s into parallel chunks
CHUNK_TARGET_SECONDS = 75.0     # 75s per chunk -> 3 chunks run concurrently for < 1 min total
MAX_PARALLEL_CHUNKS = 3

DB_LOCK = threading.Lock()
JOBS_LOCK = threading.Lock()
TRANSCRIBE_JOBS = {}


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


def format_mmss(seconds: float) -> str:
    sec = max(0, int(round(seconds or 0)))
    m, s = divmod(sec, 60)
    h, m = divmod(m, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def probe_media_duration(source_path: Path, client_hint: float = 0.0) -> float:
    """Measure real media duration in seconds using ffprobe, afinfo, mdls, or client hint."""
    ffprobe = shutil.which("ffprobe")
    if ffprobe:
        try:
            proc = subprocess.run(
                [
                    ffprobe,
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "default=noprint_wrappers=1:nokey=1",
                    str(source_path),
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=15,
                check=False,
            )
            val = float(proc.stdout.decode("utf-8", errors="ignore").strip())
            if math.isfinite(val) and val > 0.1:
                return val
        except Exception:
            pass

    afinfo = shutil.which("afinfo")
    if afinfo:
        try:
            proc = subprocess.run(
                [afinfo, str(source_path)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=15,
                check=False,
            )
            out = proc.stdout.decode("utf-8", errors="ignore")
            m = re.search(r"estimated duration:\s*([0-9]+(?:\.[0-9]+)?)", out)
            if m:
                val = float(m.group(1))
                if math.isfinite(val) and val > 0.1:
                    return val
        except Exception:
            pass

    mdls = shutil.which("mdls")
    if mdls:
        try:
            proc = subprocess.run(
                [mdls, "-name", "kMDItemDurationSeconds", "-raw", str(source_path)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=10,
                check=False,
            )
            val = float(proc.stdout.decode("utf-8", errors="ignore").strip())
            if math.isfinite(val) and val > 0.1:
                return val
        except Exception:
            pass

    if client_hint and math.isfinite(client_hint) and client_hint > 0.1:
        return float(client_hint)

    return 0.0


def prepare_and_split_audio(source_path: Path, total_duration: float, on_stage=None):
    """
    Convert video or large audio into compact speech audio (16kHz mono 32kbps MP3 via ffmpeg,
    or M4A via macOS avconvert) and split long files (>95s) into parallel chunks.
    Returns (tmp_dir_or_None, resolved_duration, chunks_list)
    where chunks_list = [(chunk_idx, start_offset_sec, chunk_duration_sec, file_path, mime_type, block_type)]
    """
    ext = source_path.suffix.lower()
    ffmpeg = shutil.which("ffmpeg")
    avconvert = shutil.which("avconvert")
    file_size = source_path.stat().st_size

    needs_convert = (
        ext in VIDEO_EXTENSIONS
        or ext in {".wav"}
        or file_size > 1.5 * 1024 * 1024
        or total_duration > CHUNK_THRESHOLD_SECONDS
    )

    tmp_dir = Path(tempfile.mkdtemp(prefix="autosub_fast_"))
    prepared_path = source_path
    prepared_mime, block_type = guess_mime_for_gemini(ext)

    if needs_convert and (ffmpeg or avconvert):
        if on_stage:
            on_stage(22, "กำลังสกัดเสียงความเร็วสูง (16kHz Mono)...")
        if ffmpeg:
            out_mp3 = tmp_dir / "speech.mp3"
            proc = subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-i",
                    str(source_path),
                    "-vn",
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "-b:a",
                    "32k",
                    "-f",
                    "mp3",
                    str(out_mp3),
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=120,
                check=False,
            )
            if proc.returncode == 0 and out_mp3.exists() and out_mp3.stat().st_size > 512:
                prepared_path = out_mp3
                prepared_mime = "audio/mp3"
                block_type = "audio"
                if total_duration <= 0.1:
                    # 32 kbps CBR MP3 = 4000 bytes/sec exact fallback
                    total_duration = max(1.0, out_mp3.stat().st_size / 4000.0)
        elif avconvert and (ext in VIDEO_EXTENSIONS or ext in {".wav"} or file_size > 3 * 1024 * 1024):
            out_m4a = tmp_dir / "speech.m4a"
            proc = subprocess.run(
                [
                    avconvert,
                    "--preset",
                    "PresetAppleM4A",
                    "--source",
                    str(source_path),
                    "--output",
                    str(out_m4a),
                    "--replace",
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=120,
                check=False,
            )
            if proc.returncode == 0 and out_m4a.exists() and out_m4a.stat().st_size > 512:
                prepared_path = out_m4a
                prepared_mime = "audio/mp4"
                block_type = "audio"
                if total_duration <= 0.1:
                    total_duration = probe_media_duration(out_m4a, 0.0)

    if total_duration <= 0.1:
        # Fallback estimate if media duration could not be read
        total_duration = max(10.0, prepared_path.stat().st_size / 16000.0)

    # Split into parallel chunks if file is longer than 95s and we have ffmpeg or avconvert
    if total_duration > CHUNK_THRESHOLD_SECONDS and block_type == "audio" and (ffmpeg or avconvert):
        boundaries = []
        cursor = 0.0
        while cursor < total_duration:
            rem = total_duration - cursor
            # Merge trailing tail < 20s into current chunk
            dur = rem if rem < CHUNK_TARGET_SECONDS + 20.0 else CHUNK_TARGET_SECONDS
            boundaries.append((cursor, dur))
            cursor += dur

        if len(boundaries) > 1:
            if on_stage:
                on_stage(25, f"แบ่งไฟล์เสียงเป็น {len(boundaries)} ช่วง เพื่อแกะเสียงพร้อมกันความเร็วสูง...")
            chunks = []
            split_ok = True
            for idx, (start_sec, dur_sec) in enumerate(boundaries):
                if ffmpeg and prepared_mime == "audio/mp3":
                    c_path = tmp_dir / f"chunk_{idx:03d}.mp3"
                    c_mime = "audio/mp3"
                    cmd = [
                        ffmpeg,
                        "-y",
                        "-ss",
                        f"{start_sec:.2f}",
                        "-t",
                        f"{dur_sec:.2f}",
                        "-i",
                        str(prepared_path),
                        "-acodec",
                        "copy",
                        str(c_path),
                    ]
                elif ffmpeg:
                    c_path = tmp_dir / f"chunk_{idx:03d}.mp3"
                    c_mime = "audio/mp3"
                    cmd = [
                        ffmpeg,
                        "-y",
                        "-ss",
                        f"{start_sec:.2f}",
                        "-t",
                        f"{dur_sec:.2f}",
                        "-i",
                        str(prepared_path),
                        "-vn",
                        "-ac",
                        "1",
                        "-ar",
                        "16000",
                        "-b:a",
                        "32k",
                        str(c_path),
                    ]
                else:
                    c_path = tmp_dir / f"chunk_{idx:03d}.m4a"
                    c_mime = "audio/mp4"
                    cmd = [
                        avconvert,
                        "--preset",
                        "PresetAppleM4A",
                        "--source",
                        str(prepared_path),
                        "--output",
                        str(c_path),
                        "--start",
                        f"{start_sec:.2f}",
                        "--duration",
                        f"{dur_sec:.2f}",
                        "--replace",
                    ]
                proc = subprocess.run(
                    cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    timeout=60,
                    check=False,
                )
                if proc.returncode == 0 and c_path.exists() and c_path.stat().st_size > 256:
                    chunks.append((idx, start_sec, dur_sec, c_path, c_mime, "audio"))
                else:
                    split_ok = False
                    break

            if split_ok and chunks:
                return tmp_dir, total_duration, chunks

    return tmp_dir, total_duration, [(0, 0.0, total_duration, prepared_path, prepared_mime, block_type)]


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
    waited = 0.0
    while state == "PROCESSING" and waited < 180:
        time.sleep(0.8)
        waited += 0.8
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


def parse_subtitles_json(raw_text: str, offset_sec: float = 0.0) -> dict:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)

    detected_lang = "th"
    raw_subs = []
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict):
            detected_lang = data.get("language", "th") or "th"
            raw_subs = data.get("subtitles", [])
        elif isinstance(data, list):
            raw_subs = data
    except Exception:
        # Resilient fallback: recover all complete cue objects from streamed JSON
        for m in re.finditer(
            r'\{\s*"start"\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*,\s*"end"\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*,\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}',
            cleaned,
        ):
            try:
                txt = json.loads(f'"{m.group(3)}"')
            except Exception:
                txt = m.group(3)
            raw_subs.append({"start": float(m.group(1)), "end": float(m.group(2)), "text": txt})

    subtitles = []
    last_end = max(0.0, float(offset_sec))
    for item in raw_subs:
        text = str(item.get("text", "")).strip()
        if not text:
            continue
        try:
            start = max(0.0, float(item.get("start", 0.0))) + offset_sec
        except (TypeError, ValueError):
            start = last_end
        try:
            end = max(0.0, float(item.get("end", 0.0))) + offset_sec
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
        "language": detected_lang,
        "subtitles": subtitles,
    }


def get_fast_generation_config(model_name: str) -> dict:
    """Use lowest-latency thinking_level supported by each model to finish in < 1 min."""
    if model_name in {"gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash"}:
        return {"thinking_level": "minimal"}
    # Gemini 4 Hydrogen / Neon default to 'high' (slow); 'low' reduces latency 4-6x
    return {"thinking_level": "low"}


END_FIELD_RE = re.compile(r'"end"\s*:\s*([0-9]+(?:\.[0-9]+)?)')
TEXT_FIELD_RE = re.compile(r'"text"\s*:\s*"((?:[^"\\]|\\.)*)"')


def build_subtitle_schema() -> dict:
    return {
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
                            "description": "Start timestamp in seconds relative to this audio clip",
                        },
                        "end": {
                            "type": "number",
                            "description": "End timestamp in seconds relative to this audio clip",
                        },
                        "text": {
                            "type": "string",
                            "description": "Natural readable subtitle phrase",
                        },
                    },
                    "required": ["start", "end", "text"],
                },
            },
        },
        "required": ["subtitles"],
    }


def transcribe_single_chunk_streaming(
    chunk_idx: int,
    offset_sec: float,
    chunk_dur: float,
    chunk_path: Path,
    mime_type: str,
    block_type: str,
    display_name: str,
    language: str,
    model_name: str,
    api_key: str,
    max_words: int,
    on_chunk_update=None,
) -> dict:
    """
    Transcribe one audio/video chunk with inline base64 (fast, zero Files API round-trips when < 12MB),
    low thinking_level, and real-time SSE streaming so progress updates follow actual timestamps!
    """
    file_info = None
    chunk_bytes = chunk_path.stat().st_size
    use_inline = block_type == "audio" and chunk_bytes <= INLINE_AUDIO_MAX_BYTES

    lang_hint = {
        "th": "ภาษาไทย (Thai)",
        "en": "English",
        "auto": "ตรวจจับภาษาอัตโนมัติ (รองรับทั้งไทย อังกฤษ และพูดปนกัน)",
    }.get(language, "ตรวจจับภาษาอัตโนมัติ")

    max_words = max(2, min(5, int(max_words or 4)))
    min_words = max(1, max_words - 1)

    prompt = (
        f"ถอดเสียงพูดทั้งหมดในคลิปเสียงนี้ (ความยาวประมาณ {chunk_dur:.1f} วินาที, ภาษา: {lang_hint}) เป็นคำบรรยาย (Subtitle)\n"
        "กฎสำคัญ:\n"
        "1. ระบุ start และ end เป็นวินาทีทศนิยม 2 ตำแหน่ง (เริ่มนับจาก 0.00 ของคลิปนี้) เรียงเวลาต่อเนื่องไม่ซ้อนกัน\n"
        f"2. แบ่งข้อความสั้นกระชับ อ่านง่าย รู้เรื่อง บรรทัดละ {min_words}–{max_words} คำ (ห้ามเกิน {max_words} คำต่อบรรทัด และห้ามตัดกลางคำ)\n"
        "3. ตอบเป็น JSON ตาม Schema เท่านั้น"
    )

    try:
        if use_inline:
            b64_data = base64.b64encode(chunk_path.read_bytes()).decode("ascii")
            media_block = {
                "type": "audio",
                "data": b64_data,
                "mime_type": mime_type,
            }
        else:
            file_info = gemini_upload_file(chunk_path, mime_type, display_name, api_key)
            media_block = {
                "type": block_type,
                "uri": file_info.get("uri"),
                "mime_type": file_info.get("mimeType") or file_info.get("mime_type") or mime_type,
            }

        if on_chunk_update:
            # Signal that audio has been delivered to Gemini and decoding is starting
            on_chunk_update(chunk_idx, min(chunk_dur * 0.06, 2.5), 0, "")

        base_payload = {
            "model": model_name,
            "input": [
                {"type": "text", "text": prompt},
                media_block,
            ],
            "generation_config": get_fast_generation_config(model_name),
            "response_format": {
                "type": "text",
                "mime_type": "application/json",
                "schema": build_subtitle_schema(),
            },
        }

        headers = {
            "x-goog-api-key": api_key,
            "Content-Type": "application/json",
            "Api-Revision": "2026-05-20",
        }

        last_error = None
        for attempt in range(2):
            try:
                stream_payload = dict(base_payload, stream=True)
                req = urllib.request.Request(
                    "https://generativelanguage.googleapis.com/v1beta/interactions",
                    data=json.dumps(stream_payload).encode("utf-8"),
                    headers=headers,
                    method="POST",
                )
                acc_parts = []
                scan_window = ""
                best_end = 0.0
                cues_seen = 0
                latest_phrase = ""

                with urllib.request.urlopen(req, timeout=180, context=make_ssl_context()) as resp:
                    for raw_line in resp:
                        line = raw_line.decode("utf-8", errors="replace").strip()
                        if not line or not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if not data_str or data_str == "[DONE]":
                            continue
                        try:
                            ev = json.loads(data_str)
                        except Exception:
                            continue

                        ev_type = ev.get("event_type", "")
                        if ev_type == "error":
                            err_obj = ev.get("error") or {}
                            raise RuntimeError(err_obj.get("message") or "Gemini streaming error")

                        if ev_type == "step.start" and on_chunk_update:
                            on_chunk_update(chunk_idx, max(best_end, min(chunk_dur * 0.1, 3.5)), cues_seen, latest_phrase)

                        elif ev_type == "step.delta":
                            delta = ev.get("delta") or {}
                            if delta.get("type") == "text" and delta.get("text"):
                                piece = delta["text"]
                                acc_parts.append(piece)
                                # Scan full accumulated tail cleanly for newly completed cues
                                full_so_far = "".join(acc_parts)
                                ends = END_FIELD_RE.findall(full_so_far)
                                if ends:
                                    cues_seen = len(ends)
                                    try:
                                        latest_val = float(ends[-1])
                                        if latest_val > best_end:
                                            best_end = min(chunk_dur, latest_val)
                                    except ValueError:
                                        pass
                                texts = TEXT_FIELD_RE.findall(full_so_far[-600:])
                                if texts:
                                    latest_phrase = texts[-1][:40]
                                if on_chunk_update:
                                    on_chunk_update(chunk_idx, best_end, cues_seen, latest_phrase)

                raw_json = "".join(acc_parts).strip()
                if not raw_json:
                    # Fallback to non-streaming if stream produced no text deltas
                    _, _, sync_resp = http_json_request(
                        "https://generativelanguage.googleapis.com/v1beta/interactions",
                        method="POST",
                        headers=headers,
                        body=base_payload,
                        timeout=180,
                    )
                    raw_json = extract_interaction_text(sync_resp)

                if not raw_json:
                    raise RuntimeError("Gemini ไม่ได้ส่งข้อความคำบรรยายกลับมา กรุณาลองใหม่อีกครั้ง")

                parsed = parse_subtitles_json(raw_json, offset_sec=offset_sec)
                if on_chunk_update:
                    on_chunk_update(chunk_idx, chunk_dur, len(parsed["subtitles"]), latest_phrase)
                return parsed

            except urllib.error.HTTPError as e:
                err_body = e.read().decode("utf-8", errors="replace")
                try:
                    err_msg = json.loads(err_body).get("error", {}).get("message") or err_body
                except Exception:
                    err_msg = err_body or str(e)
                last_error = RuntimeError(f"Gemini API error ({e.code}): {err_msg}")
                if e.code in (429, 503) and attempt == 0:
                    time.sleep(2.2)
                    continue
                raise last_error
            except urllib.error.URLError as e:
                last_error = RuntimeError(f"ไม่สามารถเชื่อมต่อ Gemini API ได้: {e.reason}")
                if attempt == 0:
                    time.sleep(1.5)
                    continue
                raise last_error
            except Exception as e:
                last_error = e
                if attempt == 0 and "429" in str(e):
                    time.sleep(2.2)
                    continue
                raise

        raise last_error or RuntimeError("ถอดเสียงไม่สำเร็จ")
    finally:
        if file_info and file_info.get("name"):
            gemini_delete_file(file_info["name"], api_key)


def cleanup_old_jobs():
    cutoff = time.time() - 1800  # 30 minutes
    with JOBS_LOCK:
        stale = [jid for jid, j in TRANSCRIBE_JOBS.items() if j.get("createdAt", 0) < cutoff]
        for jid in stale:
            TRANSCRIBE_JOBS.pop(jid, None)


def update_job(job_id: str, **fields):
    if not job_id:
        return
    with JOBS_LOCK:
        job = TRANSCRIBE_JOBS.get(job_id)
        if not job:
            return
        if "percent" in fields:
            fields["percent"] = max(job.get("percent", 0), min(100, int(fields["percent"])))
        job.update(fields)


def transcribe_with_gemini(
    media_path: Path,
    original_name: str,
    language: str,
    model: str,
    api_key: str,
    max_words: int = 4,
    client_duration: float = 0.0,
    job_id: str = "",
) -> dict:
    effective_model = model if model in ALLOWED_MODELS else DEFAULT_MODEL
    tmp_dir = None

    try:
        update_job(job_id, phase="extracting", percent=19, stageText="กำลังตรวจสอบความยาวไฟล์จริง...")
        probed_dur = probe_media_duration(media_path, client_hint=client_duration)

        def on_prep_stage(pct, msg):
            update_job(job_id, phase="extracting", percent=pct, stageText=msg)

        tmp_dir, total_duration, chunks = prepare_and_split_audio(
            media_path, probed_dur, on_stage=on_prep_stage
        )
        total_duration = max(1.0, float(total_duration))
        num_chunks = len(chunks)

        update_job(
            job_id,
            phase="transcribing",
            percent=26,
            totalSeconds=round(total_duration, 2),
            transcribedSeconds=0.0,
            chunksTotal=num_chunks,
            chunksDone=0,
            stageText=f"เริ่มแกะเสียงด้วย AI (ความยาว {format_mmss(total_duration)} นาที)...",
        )

        progress_lock = threading.Lock()
        chunk_sec_done = {c[0]: 0.0 for c in chunks}
        chunk_cues_done = {c[0]: 0 for c in chunks}
        chunks_finished = [0]

        def on_chunk_progress(c_idx: int, sec_in_chunk: float, cues_in_chunk: int, phrase: str):
            with progress_lock:
                if sec_in_chunk > chunk_sec_done[c_idx]:
                    chunk_sec_done[c_idx] = sec_in_chunk
                chunk_cues_done[c_idx] = max(chunk_cues_done[c_idx], cues_in_chunk)
                transcribed_total = min(total_duration, sum(chunk_sec_done.values()))
                cues_total = sum(chunk_cues_done.values())
                ratio = min(1.0, transcribed_total / total_duration)
                pct = 26 + int(round(ratio * 72))  # 26% -> 98% strictly by real audio seconds
                snippet_part = f' • "{phrase}"' if phrase else ""
                stage_msg = (
                    f"แกะเสียงแล้ว {format_mmss(transcribed_total)} / {format_mmss(total_duration)} นาที"
                    f" • ได้ {cues_total} บรรทัด{snippet_part}"
                )
            update_job(
                job_id,
                phase="transcribing",
                percent=min(98, pct),
                transcribedSeconds=round(transcribed_total, 2),
                cuesCount=cues_total,
                latestText=phrase,
                stageText=stage_msg,
            )

        results_by_idx = {}
        workers = min(MAX_PARALLEL_CHUNKS, num_chunks)

        if workers <= 1:
            c_idx, start_off, c_dur, c_path, c_mime, b_type = chunks[0]
            results_by_idx[c_idx] = transcribe_single_chunk_streaming(
                c_idx,
                start_off,
                c_dur,
                c_path,
                c_mime,
                b_type,
                original_name,
                language,
                effective_model,
                api_key,
                max_words,
                on_chunk_update=on_chunk_progress,
            )
            update_job(job_id, chunksDone=1)
        else:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                future_map = {
                    pool.submit(
                        transcribe_single_chunk_streaming,
                        c_idx,
                        start_off,
                        c_dur,
                        c_path,
                        c_mime,
                        b_type,
                        f"{original_name}_part{c_idx + 1}",
                        language,
                        effective_model,
                        api_key,
                        max_words,
                        on_chunk_progress,
                    ): c_idx
                    for (c_idx, start_off, c_dur, c_path, c_mime, b_type) in chunks
                }
                for fut in as_completed(future_map):
                    idx_done = future_map[fut]
                    res = fut.result()
                    results_by_idx[idx_done] = res
                    with progress_lock:
                        chunks_finished[0] += 1
                        done_now = chunks_finished[0]
                    update_job(job_id, chunksDone=done_now)

        update_job(job_id, phase="finalizing", percent=99, stageText="กำลังรวมบรรทัดและจัดเรียงเวลา...")

        merged_subs = []
        detected_language = language if language != "auto" else "th"
        last_end = 0.0

        for idx in sorted(results_by_idx.keys()):
            part = results_by_idx[idx]
            if part.get("language"):
                detected_language = part["language"]
            for cue in part.get("subtitles", []):
                start = max(last_end, float(cue["start"]))
                end = max(round(start + 0.2, 2), float(cue["end"]))
                last_end = end
                merged_subs.append(
                    {
                        "id": cue["id"],
                        "start": round(start, 2),
                        "end": round(end, 2),
                        "text": cue["text"],
                    }
                )

        return {
            "language": detected_language,
            "subtitles": merged_subs,
            "duration": round(total_duration, 2),
        }
    finally:
        if tmp_dir is not None:
            shutil.rmtree(tmp_dir, ignore_errors=True)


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
            "Content-Type, X-File-Name, X-Language, X-Model, X-Api-Key, X-Max-Words, X-Media-Duration",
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
        if path.startswith("/api/transcribe/status/"):
            job_id = urllib.parse.unquote(path[len("/api/transcribe/status/") :]).strip("/")
            return self.handle_transcribe_status(job_id)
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

    def handle_transcribe_status(self, job_id: str):
        with JOBS_LOCK:
            job = TRANSCRIBE_JOBS.get(job_id)
            if not job:
                return self.send_error_json("ไม่พบสถานะงานถอดเสียงนี้", HTTPStatus.NOT_FOUND)
            snapshot = dict(job)
        self.send_json({"ok": True, **snapshot})

    def handle_transcribe(self):
        cleanup_old_jobs()
        parsed_url = urllib.parse.urlparse(self.path)
        query_params = urllib.parse.parse_qs(parsed_url.query)
        is_async = query_params.get("async", ["0"])[0] == "1"

        api_key = get_effective_api_key(self.headers.get("X-Api-Key", ""))
        language = (self.headers.get("X-Language") or "auto").strip()
        model = (self.headers.get("X-Model") or get_setting("default_model", DEFAULT_MODEL)).strip()
        try:
            max_words = max(2, min(5, int(self.headers.get("X-Max-Words") or 4)))
        except (TypeError, ValueError):
            max_words = 4
        try:
            client_duration = max(0.0, float(self.headers.get("X-Media-Duration") or 0.0))
        except (TypeError, ValueError):
            client_duration = 0.0

        try:
            dest_path, safe_name, stored_name, length, media_type = self.save_uploaded_stream()
        except ValueError as e:
            return self.send_error_json(str(e), HTTPStatus.BAD_REQUEST)
        except Exception as e:
            return self.send_error_json(f"รับไฟล์ไม่สำเร็จ: {e}", HTTPStatus.INTERNAL_SERVER_ERROR)

        media_url = f"/media/{urllib.parse.quote(stored_name)}"

        if not api_key:
            return self.send_json(
                {
                    "ok": False,
                    "needsApiKey": True,
                    "error": "ยังไม่ได้ตั้งค่า Gemini API Key กรุณาใส่ API Key ที่ปุ่ม 'ตั้งค่า Gemini API' ด้านบนก่อนสร้างซับอัตโนมัติ",
                    "mediaFile": stored_name,
                    "mediaUrl": media_url,
                    "mediaType": media_type,
                    "fileName": safe_name,
                    "fileSize": length,
                },
                status=HTTPStatus.BAD_REQUEST,
            )

        if is_async:
            job_id = f"job_{uuid.uuid4().hex[:12]}"
            with JOBS_LOCK:
                TRANSCRIBE_JOBS[job_id] = {
                    "jobId": job_id,
                    "status": "processing",
                    "phase": "extracting",
                    "percent": 19,
                    "totalSeconds": round(client_duration, 2),
                    "transcribedSeconds": 0.0,
                    "cuesCount": 0,
                    "chunksTotal": 1,
                    "chunksDone": 0,
                    "latestText": "",
                    "stageText": "อัปโหลดสำเร็จ กำลังเตรียมสกัดเสียง...",
                    "result": None,
                    "error": "",
                    "createdAt": time.time(),
                }

            def run_bg_job():
                try:
                    res = transcribe_with_gemini(
                        dest_path,
                        safe_name,
                        language,
                        model,
                        api_key,
                        max_words=max_words,
                        client_duration=client_duration,
                        job_id=job_id,
                    )
                    final_payload = {
                        "ok": True,
                        "fileName": safe_name,
                        "fileSize": length,
                        "mediaType": media_type,
                        "mediaFile": stored_name,
                        "mediaUrl": media_url,
                        "language": res.get("language", language),
                        "modelUsed": model if model in ALLOWED_MODELS else DEFAULT_MODEL,
                        "subtitles": res.get("subtitles", []),
                        "duration": res.get("duration", 0),
                        "storageBytes": get_storage_bytes(),
                    }
                    update_job(
                        job_id,
                        status="completed",
                        phase="done",
                        percent=100,
                        transcribedSeconds=res.get("duration", 0),
                        cuesCount=len(res.get("subtitles", [])),
                        stageText=f"เสร็จสมบูรณ์ 100%! ได้ทั้งหมด {len(res.get('subtitles', []))} บรรทัด",
                        result=final_payload,
                    )
                except Exception as exc:
                    update_job(
                        job_id,
                        status="failed",
                        phase="error",
                        error=str(exc),
                        stageText=f"เกิดข้อผิดพลาด: {exc}",
                        result={
                            "ok": False,
                            "error": str(exc),
                            "mediaFile": stored_name,
                            "mediaUrl": media_url,
                            "mediaType": media_type,
                            "fileName": safe_name,
                            "fileSize": length,
                        },
                    )

            threading.Thread(target=run_bg_job, daemon=True).start()
            return self.send_json(
                {
                    "ok": True,
                    "jobId": job_id,
                    "mediaFile": stored_name,
                    "mediaUrl": media_url,
                    "mediaType": media_type,
                    "fileName": safe_name,
                    "fileSize": length,
                }
            )

        # Synchronous fallback
        try:
            result = transcribe_with_gemini(
                dest_path,
                safe_name,
                language,
                model,
                api_key,
                max_words=max_words,
                client_duration=client_duration,
            )
        except Exception as e:
            return self.send_json(
                {
                    "ok": False,
                    "error": str(e),
                    "mediaFile": stored_name,
                    "mediaUrl": media_url,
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
                "mediaUrl": media_url,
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
