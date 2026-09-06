import React, { useRef } from "react";
import {
  DownloadConfig,
  DownloadItem,
  LogEntry,
  QualityPreset,
} from "../types";

interface PyQt6ReplicaProps {
  urlsText: string;
  setUrlsText: (text: string) => void;
  config: DownloadConfig;
  setConfig: React.Dispatch<React.SetStateAction<DownloadConfig>>;
  items: DownloadItem[];
  logs: LogEntry[];
  onStartBatch: () => void;
  onPauseAll: () => void;
  onTogglePauseResume: (url: string) => void;
  isRunningBatch: boolean;
}

export const PyQt6Replica: React.FC<PyQt6ReplicaProps> = ({
  urlsText,
  setUrlsText,
  config,
  setConfig,
  items,
  logs,
  onStartBatch,
  onPauseAll,
  onTogglePauseResume,
  isRunningBatch,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportTxt = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) setUrlsText(content);
    };
    reader.readAsText(file);
  };

  const hasRunning = items.some(
    (i) => i.status === "running" || i.status === "starting" || i.status === "downloading"
  );

  return (
    <div className="w-full max-w-5xl mx-auto rounded-lg overflow-hidden border border-slate-700/80 bg-[#161d2d] shadow-2xl font-sans text-slate-200 text-xs select-none">
      {/* OS / Qt Window Titlebar */}
      <div className="bg-[#111726] text-slate-200 px-3 py-1.5 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-2">
          <div className="w-3.5 h-3.5 rounded-xs bg-blue-600 flex items-center justify-center text-[9px] font-bold text-white shadow-xs">
            ▶
          </div>
          <span className="font-semibold text-xs tracking-tight font-mono text-slate-200">
            YouTube Downloader (yt-dlp) — Qt6 Fusion Desktop Architecture
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button className="w-4 h-4 rounded-xs bg-slate-800 hover:bg-slate-700 text-[10px] flex items-center justify-center text-slate-400">
            _
          </button>
          <button className="w-4 h-4 rounded-xs bg-slate-800 hover:bg-slate-700 text-[10px] flex items-center justify-center text-slate-400">
            □
          </button>
          <button className="w-4 h-4 rounded-xs bg-slate-800 hover:bg-red-600 text-[10px] flex items-center justify-center text-slate-400 hover:text-white">
            ✕
          </button>
        </div>
      </div>

      {/* Qt Main Container */}
      <div className="p-3.5 space-y-3 bg-[#131929] text-slate-200">
        {/* QGroupBox: URLs (one per line) */}
        <fieldset className="border border-slate-700/70 rounded p-2.5 bg-[#161d2d]">
          <legend className="px-1 text-[10px] font-bold font-mono uppercase tracking-wider text-blue-400">
            URLs (one per line)
          </legend>
          <div className="space-y-2">
            <textarea
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              placeholder="Paste YouTube URLs here (one per line)."
              className="w-full h-20 p-2 text-xs font-mono bg-[#0B0F1A] border border-slate-700 rounded text-slate-200 focus:border-blue-500 focus:outline-hidden resize-none placeholder:text-slate-600"
            />
            <div className="flex items-center gap-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImportTxt}
                accept=".txt,text/plain"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1 bg-[#1f283d] hover:bg-[#28344e] active:bg-slate-800 border border-slate-600/80 rounded text-xs text-slate-200 shadow-xs font-mono cursor-pointer"
              >
                Import .txt
              </button>
              <button
                type="button"
                onClick={() => setUrlsText("")}
                className="px-3 py-1 bg-[#1f283d] hover:bg-[#28344e] active:bg-slate-800 border border-slate-600/80 rounded text-xs text-slate-200 shadow-xs font-mono cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        </fieldset>

        {/* QGroupBox: Options */}
        <fieldset className="border border-slate-700/70 rounded p-2.5 bg-[#161d2d]">
          <legend className="px-1 text-[10px] font-bold font-mono uppercase tracking-wider text-blue-400">
            Parameters
          </legend>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 text-[11px]">Quality:</span>
              <select
                value={config.quality}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    quality: e.target.value as QualityPreset,
                  }))
                }
                className="px-2 py-0.5 bg-[#0B0F1A] border border-slate-700 rounded text-xs text-slate-200"
              >
                <option value="best">best</option>
                <option value="1080p">1080p</option>
                <option value="720p">720p</option>
                <option value="480p">480p</option>
                <option value="audio">audio</option>
                <option value="worst">worst</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 text-[11px]">Workers:</span>
              <input
                type="number"
                min={1}
                max={16}
                value={config.workers}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    workers: parseInt(e.target.value) || 1,
                  }))
                }
                className="w-14 px-1.5 py-0.5 bg-[#0B0F1A] border border-slate-700 rounded text-xs text-slate-200"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 text-[11px]">Fragment threads:</span>
              <input
                type="number"
                min={0}
                max={32}
                value={config.fragmentThreads}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    fragmentThreads: parseInt(e.target.value) || 0,
                  }))
                }
                className="w-14 px-1.5 py-0.5 bg-[#0B0F1A] border border-slate-700 rounded text-xs text-slate-200"
              />
            </div>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={config.resume}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, resume: e.target.checked }))
                }
                className="rounded border-slate-700 bg-slate-900 text-blue-600"
              />
              <span className="text-slate-300 text-[11px]">Resume</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={config.allowPlaylist}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, allowPlaylist: e.target.checked }))
                }
                className="rounded border-slate-700 bg-slate-900 text-blue-600"
              />
              <span className="text-slate-300 text-[11px]">Allow playlists</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={config.extractMp3}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, extractMp3: e.target.checked }))
                }
                className="rounded border-slate-700 bg-slate-900 text-blue-600"
              />
              <span className="text-purple-300 text-[11px]">Extract MP3</span>
            </label>
          </div>
        </fieldset>

        {/* QGroupBox: Paths */}
        <fieldset className="border border-slate-700/70 rounded p-2.5 bg-[#161d2d]">
          <legend className="px-1 text-[10px] font-bold font-mono uppercase tracking-wider text-blue-400">
            Paths
          </legend>
          <div className="space-y-2 font-mono">
            <div className="flex items-center gap-2">
              <span className="w-16 text-slate-400 text-[11px]">Output:</span>
              <input
                type="text"
                value={config.outputDir}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, outputDir: e.target.value }))
                }
                placeholder="Choose output folder..."
                className="flex-1 px-2 py-0.5 bg-[#0B0F1A] border border-slate-700 rounded text-xs text-slate-200"
              />
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({ ...prev, outputDir: "./downloads" }))
                }
                className="px-2.5 py-0.5 bg-[#1f283d] hover:bg-[#28344e] border border-slate-600/80 rounded text-xs text-slate-200 cursor-pointer"
              >
                Default
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-16 text-slate-400 text-[11px]">FFmpeg:</span>
              <input
                type="text"
                value={config.ffmpegPath}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, ffmpegPath: e.target.value }))
                }
                placeholder="Optional: path to ffmpeg.exe"
                className="flex-1 px-2 py-0.5 bg-[#0B0F1A] border border-slate-700 rounded text-xs text-slate-200"
              />
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({ ...prev, ffmpegPath: "/usr/bin/ffmpeg" }))
                }
                className="px-2.5 py-0.5 bg-[#1f283d] hover:bg-[#28344e] border border-slate-600/80 rounded text-xs text-slate-200 cursor-pointer"
              >
                Detect
              </button>
            </div>
          </div>
        </fieldset>

        {/* QTableWidget: 4 Columns: URL, Status, Progress, Action */}
        <div className="border border-slate-700 bg-[#0B0F1A] rounded overflow-hidden max-h-56 overflow-y-auto font-mono">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#111726] border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px] select-none">
                <th className="py-1.5 px-2 border-r border-slate-700/70 w-1/2">URL</th>
                <th className="py-1.5 px-2 border-r border-slate-700/70 w-1/6">Status</th>
                <th className="py-1.5 px-2 border-r border-slate-700/70 w-1/6">Progress</th>
                <th className="py-1.5 px-2 w-1/6 text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-600 italic text-[11px]">
                    (No items in table. Paste URLs and click &quot;Start batch&quot;)
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isRunning =
                    item.status === "running" ||
                    item.status === "starting" ||
                    item.status === "downloading";
                  const isPaused = item.status === "paused";
                  const isDone = item.status === "completed";
                  const isFailed = item.status === "failed";
                  const isQueued = item.status === "queued";

                  return (
                    <tr key={item.url} className="border-b border-slate-800/80 hover:bg-slate-800/30">
                      <td className="py-1.5 px-2 border-r border-slate-800/80 text-[11px] truncate max-w-xs text-slate-300">
                        {item.url}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-800/80 text-[10px] text-slate-400 uppercase">
                        {item.statusText || item.status}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-800/80">
                        {/* Qt style QProgressBar */}
                        <div className="w-full h-3.5 bg-slate-900 border border-slate-700 rounded-xs overflow-hidden relative">
                          <div
                            className="h-full bg-gradient-to-r from-blue-600 to-blue-500 transition-all duration-200"
                            style={{ width: `${item.progress}%` }}
                          />
                          <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-slate-200 leading-none">
                            {item.progress}%
                          </span>
                        </div>
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {isRunning ? (
                          <button
                            type="button"
                            onClick={() => onTogglePauseResume(item.url)}
                            className="px-2 py-0.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 rounded text-[10px] font-bold uppercase cursor-pointer"
                          >
                            Pause
                          </button>
                        ) : isPaused || isFailed ? (
                          <button
                            type="button"
                            onClick={() => onTogglePauseResume(item.url)}
                            className="px-2 py-0.5 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 rounded text-[10px] font-bold uppercase cursor-pointer"
                          >
                            Resume
                          </button>
                        ) : isQueued ? (
                          <span className="px-2 py-0.5 text-slate-500 text-[10px] uppercase">
                            Queued
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-emerald-400 text-[10px] font-bold uppercase">
                            Done
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Controls: Start batch, Pause all running */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onStartBatch}
            disabled={isRunningBatch}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-40 rounded text-xs font-bold uppercase font-mono text-white shadow-xs cursor-pointer"
          >
            Start batch
          </button>
          <button
            type="button"
            onClick={onPauseAll}
            disabled={!hasRunning}
            className="px-4 py-1.5 bg-[#1f283d] hover:bg-[#28344e] active:bg-slate-800 disabled:opacity-40 border border-slate-600/80 rounded text-xs font-bold uppercase font-mono text-slate-200 shadow-xs cursor-pointer"
          >
            Pause all running
          </button>
        </div>

        {/* Logs QTextEdit */}
        <div className="border border-slate-700 bg-[#080C14] rounded p-2 h-28 overflow-y-auto font-mono text-[10px] text-slate-300 space-y-0.5">
          {logs.length === 0 ? (
            <div className="text-slate-600 italic">Logs stream standby...</div>
          ) : (
            logs.map((l) => (
              <div key={l.id}>
                <span className="text-slate-500">[{l.timestamp}]</span>{" "}
                {l.url ? <span className="text-blue-400">[{l.url}] </span> : ""}
                <span className="text-slate-300">{l.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
