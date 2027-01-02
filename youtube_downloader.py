#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
YouTube Downloader — unified GUI + CLI single-file app (PyQt6 + yt-dlp)

Run as GUI:
    python youtube_downloader.py --gui

Run as CLI:
    python youtube_downloader.py -o /out -q 720p URL1 URL2
    python youtube_downloader.py -f list.txt

Features (shared)
- Quality presets: best / 1080p / 720p / 480p / audio / worst
- Optional: resume partial downloads, allow playlists, concurrent fragment downloads
- Optional: extract MP3 (requires ffmpeg), custom ffmpeg path

GUI
- Paste multiple URLs (one per line) or import from .txt
- Parallel downloads (bounded by "workers")
- Per-item progress bars + log panel
- Pause / Resume per item (one QThread per active download)

CLI
- Batch download URLs from args or file, configurable quality and threading
- Ctrl+C actually interrupts in-flight downloads (shared cancellation flag
  checked from the yt-dlp progress hook)

Design note
- There is no separate "Stop" action in the GUI: pausing an item and simply
  not clicking "Resume" is functionally equivalent to stopping it, and the
  partial file is kept on disk (resumable later). This avoids two overlapping
  cancellation concepts with subtly different semantics.
"""

from __future__ import annotations

import os
import sys
import signal
import threading
from dataclasses import dataclass
from pathlib import Path
from argparse import ArgumentParser
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from typing import Dict, List, Optional

import yt_dlp  # type: ignore


# ---------------------------------------------------------------------------
# Shared helpers (used by both CLI and GUI)
# ---------------------------------------------------------------------------

def normalize_quality_token(s: str) -> str:
    """Normalize a quality preset token (handles Cyrillic 'р'/'Р')."""
    if not s:
        return ""
    return s.replace("р", "p").replace("Р", "p").strip().lower()


def quality_to_format(quality: str) -> str:
    """Map a quality preset to a yt-dlp format string."""
    q = normalize_quality_token(quality)
    quality_map = {
        "best": "bestvideo+bestaudio/best",
        "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
        "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]",
        "480p": "bestvideo[height<=480]+bestaudio/best[height<=480]",
        "audio": "bestaudio/best",
        "worst": "worst",
    }
    if q not in quality_map:
        raise ValueError(
            f"Unsupported quality: {quality!r}. Choose from: {', '.join(quality_map.keys())}"
        )
    return quality_map[q]


def format_bytes(n: Optional[float]) -> str:
    """Human-readable byte size."""
    if n is None:
        return "?"
    try:
        n = float(n)
    except Exception:
        return "?"
    units = ["B", "KB", "MB", "GB", "TB"]
    i = 0
    while n >= 1024 and i < len(units) - 1:
        n /= 1024.0
        i += 1
    return f"{int(n)} {units[i]}" if i == 0 else f"{n:.1f} {units[i]}"


@dataclass(frozen=True)
class DownloadConfig:
    output_dir: str
    quality: str
    workers: int
    fragment_threads: int
    resume: bool
    allow_playlist: bool
    ffmpeg_path: Optional[str]
    extract_mp3: bool


def build_ydl_opts(
    cfg: DownloadConfig,
    progress_hook,
    resume: bool,
    quiet: bool = True,
    no_warnings: bool = True,
) -> Dict:
    """Build shared yt-dlp options dict. Hook is CLI or GUI specific.

    GUI passes the default quiet/no_warnings; CLI passes quiet=False,
    no_warnings=False so progress is streamed to stdout.
    """
    format_str = quality_to_format(cfg.quality)
    if cfg.extract_mp3:
        format_str = "bestaudio/best"
    outtmpl = os.path.join(cfg.output_dir.replace("%", "%%"), "%(title)s [%(id)s].%(ext)s")

    opts: Dict = {
        "outtmpl": outtmpl,
        "windowsfilenames": True,
        "format": format_str,
        "noplaylist": not cfg.allow_playlist,
        "progress_hooks": [progress_hook],
        "quiet": quiet,
        "no_warnings": no_warnings,
    }

    if "+" in format_str or format_str.startswith("bestvideo"):
        opts["merge_output_format"] = "mp4"
    if cfg.ffmpeg_path:
        opts["ffmpeg_location"] = cfg.ffmpeg_path
    opts["continuedl"] = bool(resume)
    if cfg.fragment_threads and cfg.fragment_threads > 0:
        opts["concurrent_fragment_downloads"] = int(cfg.fragment_threads)
    if cfg.extract_mp3:
        opts.setdefault("postprocessors", []).append(
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": "192",
            }
        )
    return opts


# ---------------------------------------------------------------------------
# GUI
# ---------------------------------------------------------------------------

try:
    from PyQt6.QtCore import QThread, pyqtSignal
    from PyQt6.QtWidgets import (
        QApplication,
        QWidget,
        QVBoxLayout,
        QHBoxLayout,
        QLabel,
        QTextEdit,
        QPushButton,
        QLineEdit,
        QFileDialog,
        QMessageBox,
        QComboBox,
        QSpinBox,
        QCheckBox,
        QTableWidget,
        QTableWidgetItem,
        QProgressBar,
        QHeaderView,
        QAbstractItemView,
        QGroupBox,
    )
    _QT_IMPORT_ERROR = None
except ImportError as exc:  # The CLI works without PyQt6.
    _QT_IMPORT_ERROR = exc
    QThread = QWidget = object

    def pyqtSignal(*_args):
        return None


class PauseRequested(Exception):
    pass


class DownloadWorker(QThread):
    progress = pyqtSignal(str, int, str)
    log = pyqtSignal(str, str)
    completed = pyqtSignal(str, str)
    paused = pyqtSignal(str, str)
    failed = pyqtSignal(str, str)

    def __init__(self, url: str, cfg: DownloadConfig, force_resume: bool = False):
        super().__init__()
        self.url = url
        self.cfg = cfg
        self.force_resume = force_resume
        self._pause_requested = False

    def request_pause(self) -> None:
        self._pause_requested = True

    def _make_ydl_opts(self) -> Dict:
        state: Dict[str, Optional[int]] = {"total": None, "downloaded": 0}

        def hook(d: Dict) -> None:
            if self._pause_requested:
                raise PauseRequested("Paused by user")

            status = d.get("status")
            if status == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                downloaded = d.get("downloaded_bytes")
                if total is not None:
                    state["total"] = int(total)
                if downloaded is not None:
                    state["downloaded"] = int(downloaded)

                percent = 0
                if state["total"] and state["downloaded"] is not None:
                    percent = int(min(100, (state["downloaded"] / state["total"]) * 100))

                speed = d.get("speed")
                eta = d.get("eta")
                extra = []
                if speed:
                    extra.append(f"{format_bytes(speed)}/s")
                if eta is not None:
                    extra.append(f"eta={eta}s")
                suffix = f" ({', '.join(extra)})" if extra else ""
                self.progress.emit(self.url, percent, f"downloading{suffix}")
            elif status == "finished":
                self.progress.emit(self.url, 100, "post-processing...")

        return build_ydl_opts(
            self.cfg,
            progress_hook=hook,
            resume=bool(self.cfg.resume or self.force_resume),
        )

    def run(self) -> None:
        try:
            self.log.emit(self.url, "starting")
            if self._pause_requested:
                raise PauseRequested("Paused by user")
            with yt_dlp.YoutubeDL(self._make_ydl_opts()) as ydl:
                ydl.download([self.url])
            self.completed.emit(self.url, "done")
        except Exception as e:
            if isinstance(e, PauseRequested) or self._pause_requested:
                self.paused.emit(self.url, "Paused by user")
                return
            msg = str(e).strip() or repr(e)
            self.log.emit(self.url, f"ERROR: {msg}")
            self.failed.emit(self.url, msg)


class YouTubeDownloaderGUI(QWidget):
    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("YouTube Downloader (yt-dlp) — GUI")
        self.resize(1180, 760)

        self._row_by_url: Dict[str, int] = {}
        self._workers_by_url: Dict[str, DownloadWorker] = {}
        self._state_by_url: Dict[str, str] = {}
        # Remembers that a queued (not-yet-started) item was queued via
        # "Resume", so _schedule_next() doesn't silently drop force_resume
        # when all worker slots were busy at the moment Resume was clicked.
        self._force_resume_by_url: Dict[str, bool] = {}
        self._cfg: Optional[DownloadConfig] = None
        self._batch_active = False
        self._closing = False

        self._build_ui()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)

        url_box = QGroupBox("URLs (one per line)")
        url_layout = QVBoxLayout(url_box)
        self.url_text = QTextEdit()
        self.url_text.setPlaceholderText("Paste YouTube URLs here (one per line).")
        self.url_text.setFixedHeight(120)
        url_layout.addWidget(self.url_text)

        btns = QHBoxLayout()
        self.btn_import = QPushButton("Import .txt")
        self.btn_import.clicked.connect(self.import_urls)
        self.btn_clear = QPushButton("Clear")
        self.btn_clear.clicked.connect(lambda: self.url_text.setPlainText(""))
        btns.addWidget(self.btn_import)
        btns.addWidget(self.btn_clear)
        btns.addStretch(1)
        url_layout.addLayout(btns)
        root.addWidget(url_box)

        opt_box = QGroupBox("Options")
        opt_layout = QHBoxLayout(opt_box)

        self.quality_combo = QComboBox()
        self.quality_combo.addItems(["best", "1080p", "720p", "480p", "audio", "worst"])

        self.workers_spin = QSpinBox()
        self.workers_spin.setRange(1, 16)
        self.workers_spin.setValue(4)

        self.frag_spin = QSpinBox()
        self.frag_spin.setRange(0, 32)
        self.frag_spin.setValue(0)

        self.chk_resume = QCheckBox("Resume")
        self.chk_resume.setChecked(True)
        self.chk_allow_playlist = QCheckBox("Allow playlists")
        self.chk_extract_mp3 = QCheckBox("Extract MP3 (ffmpeg)")

        opt_layout.addWidget(QLabel("Quality:"))
        opt_layout.addWidget(self.quality_combo)
        opt_layout.addSpacing(10)
        opt_layout.addWidget(QLabel("Workers:"))
        opt_layout.addWidget(self.workers_spin)
        opt_layout.addSpacing(10)
        opt_layout.addWidget(QLabel("Fragment threads:"))
        opt_layout.addWidget(self.frag_spin)
        opt_layout.addSpacing(10)
        opt_layout.addWidget(self.chk_resume)
        opt_layout.addWidget(self.chk_allow_playlist)
        opt_layout.addWidget(self.chk_extract_mp3)
        opt_layout.addStretch(1)
        root.addWidget(opt_box)

        path_box = QGroupBox("Paths")
        path_layout = QVBoxLayout(path_box)

        out_row = QHBoxLayout()
        self.outdir_edit = QLineEdit()
        self.outdir_edit.setPlaceholderText("Choose output folder...")
        self.btn_outdir = QPushButton("Choose output folder")
        self.btn_outdir.clicked.connect(self.choose_outdir)
        out_row.addWidget(QLabel("Output:"))
        out_row.addWidget(self.outdir_edit, 1)
        out_row.addWidget(self.btn_outdir)
        path_layout.addLayout(out_row)

        ff_row = QHBoxLayout()
        self.ffmpeg_edit = QLineEdit()
        self.ffmpeg_edit.setPlaceholderText("Optional: path to ffmpeg.exe")
        self.btn_ffmpeg = QPushButton("Choose ffmpeg")
        self.btn_ffmpeg.clicked.connect(self.choose_ffmpeg)
        ff_row.addWidget(QLabel("FFmpeg:"))
        ff_row.addWidget(self.ffmpeg_edit, 1)
        ff_row.addWidget(self.btn_ffmpeg)
        path_layout.addLayout(ff_row)

        root.addWidget(path_box)

        self.table = QTableWidget(0, 4)
        self.table.setHorizontalHeaderLabels(["URL", "Status", "Progress", "Action"])
        self.table.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeMode.Stretch)
        self.table.horizontalHeader().setSectionResizeMode(1, QHeaderView.ResizeMode.ResizeToContents)
        self.table.horizontalHeader().setSectionResizeMode(2, QHeaderView.ResizeMode.ResizeToContents)
        self.table.horizontalHeader().setSectionResizeMode(3, QHeaderView.ResizeMode.ResizeToContents)
        self.table.setSelectionBehavior(QAbstractItemView.SelectionBehavior.SelectRows)
        self.table.setEditTriggers(QAbstractItemView.EditTrigger.NoEditTriggers)
        root.addWidget(self.table, 1)

        controls = QHBoxLayout()
        self.btn_start = QPushButton("Start batch")
        self.btn_start.clicked.connect(self.start_download)
        self.btn_pause_all = QPushButton("Pause all")
        self.btn_pause_all.clicked.connect(self.pause_all_running)
        self.btn_pause_all.setEnabled(False)
        controls.addWidget(self.btn_start)
        controls.addWidget(self.btn_pause_all)
        controls.addStretch(1)
        root.addLayout(controls)

        self.log_text = QTextEdit()
        self.log_text.setReadOnly(True)
        self.log_text.setFixedHeight(180)
        self.log_text.setPlaceholderText("Logs...")
        root.addWidget(self.log_text)

    def import_urls(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self, "Select URL list (.txt)", filter="Text files (*.txt);;All files (*.*)"
        )
        if not path:
            return
        try:
            with open(path, "r", encoding="utf-8-sig") as f:
                lines = []
                for line in f:
                    s = line.strip()
                    if not s or s.startswith("#"):
                        continue
                    lines.append(s)
            self.url_text.setPlainText("\n".join(lines))
        except Exception as e:
            QMessageBox.critical(self, "Error", f"Failed to read file:\n{e}")

    def choose_outdir(self) -> None:
        directory = QFileDialog.getExistingDirectory(self, "Choose output folder")
        if directory:
            self.outdir_edit.setText(directory)

    def choose_ffmpeg(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self, "Select ffmpeg executable", filter="ffmpeg (ffmpeg.exe);;All files (*.*)"
        )
        if path:
            self.ffmpeg_edit.setText(path)

    def _parse_urls(self) -> List[str]:
        urls = []
        for line in self.url_text.toPlainText().splitlines():
            s = line.strip()
            if s and not s.startswith("#"):
                urls.append(s)
        seen, out = set(), []
        for u in urls:
            if u not in seen:
                seen.add(u)
                out.append(u)
        return out

    def _append_log(self, text: str) -> None:
        self.log_text.append(text)

    def _set_controls_running(self, running: bool) -> None:
        self.btn_start.setEnabled(not running)
        self.btn_import.setEnabled(not running)
        self.btn_clear.setEnabled(not running)
        self.btn_outdir.setEnabled(not running)
        self.btn_ffmpeg.setEnabled(not running)
        self.btn_pause_all.setEnabled(running)

    def _set_row_status(self, url: str, text: str) -> None:
        row = self._row_by_url.get(url)
        if row is not None and self.table.item(row, 1) is not None:
            self.table.item(row, 1).setText(text)

    def _set_row_progress(self, url: str, percent: int) -> None:
        row = self._row_by_url.get(url)
        if row is not None:
            bar = self.table.cellWidget(row, 2)
            if isinstance(bar, QProgressBar):
                bar.setValue(max(0, min(100, int(percent))))

    def _update_action_button(self, url: str) -> None:
        row = self._row_by_url.get(url)
        if row is None:
            return
        btn = self.table.cellWidget(row, 3)
        if not isinstance(btn, QPushButton):
            return
        state = self._state_by_url.get(url, "queued")
        if state == "running":
            btn.setText("Pause")
            btn.setEnabled(True)
        elif state in {"paused", "failed"}:
            btn.setText("Resume")
            btn.setEnabled(True)
        elif state == "queued":
            btn.setText("Queued")
            btn.setEnabled(False)
        else:
            btn.setText("Done")
            btn.setEnabled(False)

    def _reset_table(self, urls: List[str]) -> None:
        self.table.setRowCount(0)
        self._row_by_url.clear()
        self._workers_by_url.clear()
        self._state_by_url.clear()
        self._force_resume_by_url.clear()
        for url in urls:
            row = self.table.rowCount()
            self.table.insertRow(row)
            self.table.setItem(row, 0, QTableWidgetItem(url))
            self.table.setItem(row, 1, QTableWidgetItem("queued"))
            bar = QProgressBar()
            bar.setRange(0, 100)
            bar.setValue(0)
            self.table.setCellWidget(row, 2, bar)
            btn = QPushButton("Queued")
            btn.setEnabled(False)
            btn.clicked.connect(lambda _checked=False, u=url: self.toggle_pause_resume(u))
            self.table.setCellWidget(row, 3, btn)
            self._row_by_url[url] = row
            self._state_by_url[url] = "queued"

    def _running_count(self) -> int:
        return sum(1 for s in self._state_by_url.values() if s == "running")

    def _release_worker(self, url: str) -> None:
        # The result signal is emitted just before run() returns; wait so the
        # QThread is never destroyed while still running.
        worker = self._workers_by_url.pop(url, None)
        if worker is not None:
            worker.wait()

    def _check_batch_done(self) -> None:
        if not self._batch_active or self._closing:
            return
        if self._running_count() > 0:
            return
        if any(s == "queued" for s in self._state_by_url.values()):
            return

        self._batch_active = False
        self._set_controls_running(False)
        successes = sum(1 for s in self._state_by_url.values() if s == "completed")
        paused = sum(1 for s in self._state_by_url.values() if s == "paused")
        failures = sum(1 for s in self._state_by_url.values() if s == "failed")
        msg = f"Success: {successes}\nPaused: {paused}\nFailed: {failures}"
        if failures == 0 and paused == 0:
            QMessageBox.information(self, "Done", msg)
        else:
            QMessageBox.warning(self, "Batch stopped / finished", msg)

    def _start_worker_for_url(self, url: str, force_resume: bool) -> None:
        if self._cfg is None or self._state_by_url.get(url) == "running":
            return
        worker = DownloadWorker(url, self._cfg, force_resume=force_resume)
        worker.progress.connect(self.on_progress)
        worker.log.connect(self.on_log)
        worker.completed.connect(self.on_completed)
        worker.paused.connect(self.on_paused)
        worker.failed.connect(self.on_failed)
        self._workers_by_url[url] = worker
        self._state_by_url[url] = "running"
        self._force_resume_by_url.pop(url, None)
        self._set_row_status(url, "starting")
        self._update_action_button(url)
        worker.start()

    def _schedule_next(self) -> None:
        if not self._batch_active or self._cfg is None or self._closing:
            return
        capacity = max(0, self._cfg.workers - self._running_count())
        if capacity <= 0:
            return
        queued = [u for u, s in self._state_by_url.items() if s == "queued"]
        for url in queued[:capacity]:
            self._start_worker_for_url(url, force_resume=self._force_resume_by_url.get(url, False))

    def _resume_url(self, url: str) -> None:
        if self._cfg is None:
            return
        if not self._batch_active:
            self._batch_active = True
            self._set_controls_running(True)
        if self._running_count() >= self._cfg.workers:
            self._state_by_url[url] = "queued"
            self._force_resume_by_url[url] = True
            self._set_row_status(url, "queued for resume")
            self._update_action_button(url)
            return
        self._start_worker_for_url(url, force_resume=True)

    def start_download(self) -> None:
        urls = self._parse_urls()
        if not urls:
            QMessageBox.critical(self, "Error", "Provide at least one URL.")
            return

        outdir = self.outdir_edit.text().strip()
        if not outdir:
            QMessageBox.critical(self, "Error", "Choose an output folder.")
            return

        quality = self.quality_combo.currentText()
        try:
            quality_to_format(quality)
        except Exception as e:
            QMessageBox.critical(self, "Error", str(e))
            return

        ffmpeg_path = self.ffmpeg_edit.text().strip() or None
        if ffmpeg_path and not os.path.exists(ffmpeg_path):
            QMessageBox.critical(self, "Error", f"ffmpeg path does not exist:\n{ffmpeg_path}")
            return

        self._cfg = DownloadConfig(
            output_dir=outdir,
            quality=quality,
            workers=int(self.workers_spin.value()),
            fragment_threads=int(self.frag_spin.value()),
            resume=bool(self.chk_resume.isChecked()),
            allow_playlist=bool(self.chk_allow_playlist.isChecked()),
            ffmpeg_path=ffmpeg_path,
            extract_mp3=bool(self.chk_extract_mp3.isChecked()),
        )
        try:
            os.makedirs(self._cfg.output_dir, exist_ok=True)
        except OSError as e:
            QMessageBox.critical(self, "Error", f"Cannot create output folder:\n{e}")
            return

        self._batch_active = True
        self.log_text.clear()
        self._reset_table(urls)
        self._set_controls_running(True)
        self._append_log(
            f"[GLOBAL] Started batch: {len(urls)} url(s), workers={self._cfg.workers}, quality={self._cfg.quality}"
        )
        self._schedule_next()

    def pause_all_running(self) -> None:
        for url, state in list(self._state_by_url.items()):
            if state == "queued":
                self._state_by_url[url] = "paused"
                self._set_row_status(url, "PAUSED: Paused while queued")
                self._update_action_button(url)
        for url, worker in list(self._workers_by_url.items()):
            if self._state_by_url.get(url) == "running":
                worker.request_pause()
                self._set_row_status(url, "pausing...")
        self._append_log("[GLOBAL] Pause requested for all items")
        self._check_batch_done()

    def toggle_pause_resume(self, url: str) -> None:
        state = self._state_by_url.get(url)
        if state == "running":
            worker = self._workers_by_url.get(url)
            if worker is not None:
                worker.request_pause()
                self._set_row_status(url, "pausing...")
        elif state in {"paused", "failed"}:
            self._append_log(f"[{url}] resume requested")
            self._resume_url(url)

    def on_progress(self, url: str, percent: int, status: str) -> None:
        self._set_row_status(url, status)
        self._set_row_progress(url, percent)

    def on_log(self, url: str, message: str) -> None:
        self._append_log(f"[{url}] {message}")

    def on_completed(self, url: str, message: str) -> None:
        self._state_by_url[url] = "completed"
        self._set_row_status(url, f"OK: {message}")
        self._set_row_progress(url, 100)
        self._update_action_button(url)
        self._release_worker(url)
        self._schedule_next()
        self._check_batch_done()

    def on_paused(self, url: str, message: str) -> None:
        self._state_by_url[url] = "paused"
        self._set_row_status(url, f"PAUSED: {message}")
        self._update_action_button(url)
        self._release_worker(url)
        self._schedule_next()
        self._check_batch_done()

    def on_failed(self, url: str, message: str) -> None:
        self._state_by_url[url] = "failed"
        self._set_row_status(url, f"FAIL: {message}")
        self._update_action_button(url)
        self._release_worker(url)
        self._schedule_next()
        self._check_batch_done()

    def closeEvent(self, event) -> None:
        self._closing = True
        workers = list(self._workers_by_url.values())
        for worker in workers:
            worker.request_pause()
        for worker in workers:
            worker.wait(5000)
        busy = [w for w in workers if w.isRunning()]
        if busy:
            # Destroying a running QThread aborts the process, so keep the
            # window disabled and close for real once the workers have stopped.
            if self.isEnabled():
                self.setEnabled(False)
                self.setWindowTitle("YouTube Downloader — stopping downloads...")
            for worker in busy:
                worker.finished.connect(self.close)
            if not any(w.isRunning() for w in busy):
                super().closeEvent(event)
                return
            event.ignore()
            return
        super().closeEvent(event)


def gui_main(argv: Optional[List[str]] = None) -> int:
    if _QT_IMPORT_ERROR is not None:
        print(f"Error: GUI requires PyQt6 (pip install PyQt6): {_QT_IMPORT_ERROR}", file=sys.stderr)
        return 1
    app = QApplication(argv if argv is not None else sys.argv)
    window = YouTubeDownloaderGUI()
    window.show()
    return app.exec()


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

_stop_event = threading.Event()


class DownloadCancelled(Exception):
    pass


def cli_download_url(url: str, cfg: DownloadConfig) -> tuple:
    """Download a single URL (CLI). Cancellation raises DownloadCancelled."""
    if _stop_event.is_set():
        return (url, False, "Cancelled by user")
    try:
        def hook(d: Dict) -> None:
            if _stop_event.is_set():
                raise DownloadCancelled("Cancelled by user")

        opts = build_ydl_opts(
            cfg,
            progress_hook=hook,
            resume=bool(cfg.resume),
            quiet=False,
            no_warnings=False,
        )
        with yt_dlp.YoutubeDL(opts) as ydl:
            ydl.download([url])

        print(f"✓ {url}")
        return (url, True, "OK")
    except DownloadCancelled as e:
        print(f"  [{url}] cancelled: {e}")
        return (url, False, str(e))
    except Exception as e:
        if _stop_event.is_set():
            print(f"  [{url}] cancelled: Cancelled by user")
            return (url, False, "Cancelled by user")
        print(f"✗ {url}: {str(e)}")
        return (url, False, str(e))


def _collect(future) -> bool:
    try:
        _, ok, _ = future.result()
        return ok
    except Exception as e:
        print(f"Unhandled error: {e}", file=sys.stderr)
        return False


def default_output_dir() -> str:
    return str(Path.home() / "Downloads")


def cli_main(argv: Optional[List[str]] = None) -> int:
    parser = ArgumentParser(description="YouTube Downloader CLI (unified)")
    parser.add_argument(
        "-o", "--output", default=default_output_dir(),
        help="Output directory (default: ~/Downloads)",
    )
    parser.add_argument(
        "-q", "--quality", default="best",
        help="Quality preset: best, 1080p, 720p, 480p, audio, worst (default: best)",
    )
    parser.add_argument(
        "-w", "--workers", type=int, default=4,
        help="Parallel download threads (default: 4)",
    )
    parser.add_argument("-f", "--file", help="Read URLs from file (one per line)")
    parser.add_argument("--ffmpeg", help="Path to ffmpeg executable")
    parser.add_argument(
        "--extract-mp3", action="store_true",
        help="Extract MP3 from video (requires ffmpeg)",
    )
    parser.add_argument(
        "--resume", dest="resume", action="store_true", default=True,
        help="Resume partial downloads (default)",
    )
    parser.add_argument(
        "--no-resume", dest="resume", action="store_false",
        help="Restart partial downloads from the beginning",
    )
    parser.add_argument(
        "--allow-playlist", action="store_true",
        help="Allow playlist downloads",
    )
    parser.add_argument(
        "--fragment-threads", type=int, default=0,
        help="Concurrent fragment downloads (0=auto)",
    )
    parser.add_argument("urls", nargs="*", help="URL(s) to download")

    args = parser.parse_args(argv)

    urls = []
    if args.file:
        try:
            with open(args.file, "r", encoding="utf-8-sig") as f:
                urls = [
                    line.strip()
                    for line in f
                    if line.strip() and not line.strip().startswith("#")
                ]
        except Exception as e:
            print(f"Error reading file: {e}", file=sys.stderr)
            return 1

    urls.extend(args.urls)
    urls = list(dict.fromkeys(urls))

    if not urls:
        parser.print_help()
        return 1

    try:
        quality_to_format(args.quality)
    except ValueError as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1

    if args.ffmpeg and not os.path.exists(args.ffmpeg):
        print(f"Error: ffmpeg path does not exist: {args.ffmpeg}", file=sys.stderr)
        return 1

    output_dir = Path(args.output).expanduser()
    try:
        output_dir.mkdir(parents=True, exist_ok=True)
    except OSError as e:
        print(f"Error: cannot create output directory: {e}", file=sys.stderr)
        return 1

    cfg = DownloadConfig(
        output_dir=str(output_dir),
        quality=args.quality,
        workers=max(1, args.workers),
        fragment_threads=args.fragment_threads,
        resume=bool(args.resume),
        allow_playlist=bool(args.allow_playlist),
        ffmpeg_path=args.ffmpeg,
        extract_mp3=bool(args.extract_mp3),
    )

    print(f"Downloading {len(urls)} URL(s) to {output_dir}")
    print(f"Quality: {args.quality} | Workers: {cfg.workers}\n")

    def handle_sigint(signum, frame) -> None:
        if _stop_event.is_set():
            print("\nForced exit.", file=sys.stderr)
            os._exit(130)
        print("\nStopping — waiting for in-flight downloads to cancel (Ctrl+C again to force)...", file=sys.stderr)
        _stop_event.set()

    signal.signal(signal.SIGINT, handle_sigint)

    successes, failures = 0, 0
    with ThreadPoolExecutor(max_workers=cfg.workers) as ex:
        futures = {ex.submit(cli_download_url, url, cfg): url for url in urls}
        pending = set(futures)
        while pending:
            # A timeout lets the main thread handle Ctrl+C promptly on Windows too.
            done, pending = wait(pending, timeout=0.5, return_when=FIRST_COMPLETED)
            if _stop_event.is_set():
                for future in list(pending):
                    if future.cancel():
                        pending.discard(future)
                        failures += 1
            for future in done:
                ok = _collect(future)
                if ok:
                    successes += 1
                else:
                    failures += 1


    print(f"\nDone: {successes} success, {failures} failed")
    if _stop_event.is_set():
        return 130
    return 0 if failures == 0 else 1


def main() -> None:
    if "--gui" in sys.argv:
        raise SystemExit(gui_main([sys.argv[0]]))
    raise SystemExit(cli_main())


if __name__ == "__main__":
    main()
