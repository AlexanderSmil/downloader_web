"""Persistent storage for Video Downloader: settings, unfinished queue, history.

Everything lives in one folder (APPDATA on Windows, ~/.config elsewhere).
A missing or corrupted file never raises: defaults are returned instead.
"""
from __future__ import annotations

import json
import logging
import logging.handlers
import os
import tempfile
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

APP_DIR_NAME = "VideoDownloader"
MAX_HISTORY = 500
COOKIE_BROWSERS = ("", "chrome", "firefox", "edge", "brave", "opera", "vivaldi", "chromium", "safari")

DEFAULT_SETTINGS: dict[str, Any] = {
    "folder": str(Path.home() / "Downloads" / "VideoDownloader"),
    "preset": "Best",
    "rate_limit_kbps": 0,  # 0 = unlimited
    "max_parallel": 1,
    "cookies_browser": "",
    "cookies_file": "",  # Netscape cookies.txt; wins over cookies_browser
    "watch_clipboard": False,
    "choose_from_playlist": False,
}


def setup_logging(directory: Path) -> Path | None:
    """Log to video_downloader.log (3 files x 1 MB). Returns the path, or None if the disk refuses."""
    logger = logging.getLogger("videodownloader")
    logger.setLevel(logging.INFO)
    path = directory / "video_downloader.log"
    for handler in list(logger.handlers):
        if getattr(handler, "_vd_handler", False):
            logger.removeHandler(handler)
            handler.close()
    try:
        directory.mkdir(parents=True, exist_ok=True)
        handler = logging.handlers.RotatingFileHandler(
            path, maxBytes=1_000_000, backupCount=2, encoding="utf-8", errors="replace")
    except OSError:
        return None
    handler._vd_handler = True  # type: ignore[attr-defined]
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    logger.addHandler(handler)
    logger.propagate = False
    return path


def default_config_dir() -> Path:
    if os.name == "nt":
        base = Path(os.environ.get("APPDATA") or Path.home())
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base / APP_DIR_NAME


class Storage:
    def __init__(self, directory: Path | None = None) -> None:
        self.dir = directory or default_config_dir()
        self._lock = threading.Lock()

    # -- helpers -------------------------------------------------------------
    @property
    def settings_path(self) -> Path:
        return self.dir / "settings.json"

    @property
    def queue_path(self) -> Path:
        return self.dir / "queue.json"

    @property
    def history_path(self) -> Path:
        return self.dir / "history.jsonl"

    def _read_json(self, path: Path) -> Any:
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def _write_json(self, path: Path, data: Any) -> bool:
        """Atomic write (temp file + replace). Returns False if the disk refuses."""
        try:
            self.dir.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=self.dir, suffix=".tmp",
                                             delete=False) as tmp:
                json.dump(data, tmp, ensure_ascii=False, indent=2)
            os.replace(tmp.name, path)
            return True
        except OSError:
            return False

    # -- settings ------------------------------------------------------------
    def load_settings(self) -> dict[str, Any]:
        settings = dict(DEFAULT_SETTINGS)
        raw = self._read_json(self.settings_path)
        if isinstance(raw, dict):
            for key, default in DEFAULT_SETTINGS.items():
                value = raw.get(key, default)
                # keep only values of the right type (bool is an int subclass: check it first)
                if isinstance(default, bool) != isinstance(value, bool) or not isinstance(value, type(default)):
                    continue
                settings[key] = value
        settings["max_parallel"] = min(4, max(1, settings["max_parallel"]))
        settings["rate_limit_kbps"] = max(0, settings["rate_limit_kbps"])
        if settings["cookies_browser"] not in COOKIE_BROWSERS:
            settings["cookies_browser"] = ""
        if settings["cookies_file"] and not Path(settings["cookies_file"]).is_file():
            settings["cookies_file"] = ""  # file moved or deleted since last run
        return settings

    def save_settings(self, settings: dict[str, Any]) -> bool:
        return self._write_json(self.settings_path, {k: settings.get(k, v) for k, v in DEFAULT_SETTINGS.items()})

    # -- unfinished queue ----------------------------------------------------
    def load_queue(self) -> list[dict[str, str]]:
        raw = self._read_json(self.queue_path)
        items = raw.get("items") if isinstance(raw, dict) else None
        if not isinstance(items, list):
            return []
        valid = []
        for entry in items:
            if isinstance(entry, dict) and all(isinstance(entry.get(k), str) for k in ("url", "preset", "out_dir")):
                valid.append({"url": entry["url"], "title": str(entry.get("title", "")),
                              "preset": entry["preset"], "out_dir": entry["out_dir"]})
        return valid

    def save_queue(self, items: list[dict[str, str]]) -> bool:
        return self._write_json(self.queue_path, {"items": items})

    # -- history -------------------------------------------------------------
    def append_history(self, title: str, url: str, preset: str, filepath: str) -> None:
        record = {
            "time": datetime.now().isoformat(timespec="seconds"),
            "title": title, "url": url, "preset": preset, "filepath": filepath,
        }
        with self._lock:
            try:
                self.dir.mkdir(parents=True, exist_ok=True)
                with self.history_path.open("a", encoding="utf-8") as fh:
                    fh.write(json.dumps(record, ensure_ascii=True) + "\n")  # ASCII-safe: no encode errors
            except OSError:
                pass

    def load_history(self) -> list[dict[str, str]]:
        """Newest first, at most MAX_HISTORY records; bad lines are skipped."""
        try:
            lines = self.history_path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return []
        records = []
        for line in lines[-MAX_HISTORY:]:
            try:
                rec = json.loads(line)
            except ValueError:
                continue
            if isinstance(rec, dict):
                records.append({k: str(rec.get(k, "")) for k in ("time", "title", "url", "preset", "filepath")})
        return records[::-1]

    def clear_history(self) -> None:
        with self._lock:
            try:
                self.history_path.unlink()
            except OSError:
                pass
