import React, { useState, useEffect } from "react";
import { Terminal, Copy, Check, Download, FileCode, Play, BookOpen } from "lucide-react";
import { DownloadConfig } from "../types";

interface CliAndScriptViewerProps {
  config: DownloadConfig;
  urlsText: string;
}

export const CliAndScriptViewer: React.FC<CliAndScriptViewerProps> = ({
  config,
  urlsText,
}) => {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [scriptContent, setScriptContent] = useState<string>("");
  const [loadingScript, setLoadingScript] = useState<boolean>(false);

  useEffect(() => {
    setLoadingScript(true);
    fetch("/api/python-script")
      .then((res) => res.text())
      .then((text) => setScriptContent(text))
      .catch((err) => console.error("Failed to load script", err))
      .finally(() => setLoadingScript(false));
  }, []);

  const urls = urlsText
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith("#"));

  // Build the exact CLI command matching the Python script args
  const buildCliCommand = () => {
    const parts = ["python youtube_downloader.py"];

    if (config.outputDir && config.outputDir !== "/app/downloads") {
      parts.push(`-o "${config.outputDir}"`);
    }

    if (config.quality && config.quality !== "best") {
      parts.push(`-q ${config.quality}`);
    }

    if (config.workers && config.workers !== 4) {
      parts.push(`-w ${config.workers}`);
    }

    if (config.fragmentThreads && config.fragmentThreads > 0) {
      parts.push(`--fragment-threads ${config.fragmentThreads}`);
    }

    if (config.resume) {
      parts.push("--resume");
    }

    if (config.allowPlaylist) {
      parts.push("--allow-playlist");
    }

    if (config.extractMp3) {
      parts.push("--extract-mp3");
    }

    if (config.ffmpegPath && config.ffmpegPath !== "/usr/bin/ffmpeg") {
      parts.push(`--ffmpeg "${config.ffmpegPath}"`);
    }

    if (urls.length > 0) {
      for (const u of urls.slice(0, 3)) {
        parts.push(`"${u}"`);
      }
      if (urls.length > 3) {
        parts.push(`... (+${urls.length - 3} more)`);
      }
    } else {
      parts.push('"https://www.youtube.com/watch?v=..."');
    }

    return parts.join(" ");
  };

  const currentCliCommand = buildCliCommand();

  const handleCopyCmd = () => {
    navigator.clipboard.writeText(currentCliCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const handleCopyScript = () => {
    navigator.clipboard.writeText(scriptContent);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Dynamic CLI Generator Card */}
      <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-blue-400" />
            <div>
              <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                SYNCHRONIZED CLI INVOCATION
              </h2>
              <p className="text-[10px] text-slate-400 font-mono">
                Exact headless shell command equivalent to active GUI configurations
              </p>
            </div>
          </div>

          <button
            id="btn-copy-cli-command"
            type="button"
            onClick={handleCopyCmd}
            className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-mono font-bold uppercase text-white bg-blue-600 hover:bg-blue-500 rounded shadow-xs transition-all cursor-pointer"
          >
            {copiedCmd ? (
              <>
                <Check className="w-3.5 h-3.5 text-white" />
                <span>COPIED!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-white" />
                <span>COPY COMMAND</span>
              </>
            )}
          </button>
        </div>

        {/* Command Display */}
        <div className="p-2.5 bg-[#080C14] text-blue-300 rounded font-mono text-xs overflow-x-auto select-all border border-slate-800 flex items-center justify-between">
          <span className="tracking-tight">{currentCliCommand}</span>
        </div>

        {/* CLI Flag Reference */}
        <div className="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs font-mono">
          <div className="p-2 rounded bg-[#0B0F1A] border border-slate-800">
            <div className="text-blue-400 font-bold text-[11px]">-o, --output</div>
            <div className="text-slate-500 text-[10px] mt-0.5">Destination directory</div>
          </div>
          <div className="p-2 rounded bg-[#0B0F1A] border border-slate-800">
            <div className="text-blue-400 font-bold text-[11px]">-q, --quality</div>
            <div className="text-slate-500 text-[10px] mt-0.5">best | 1080p | 720p | audio</div>
          </div>
          <div className="p-2 rounded bg-[#0B0F1A] border border-slate-800">
            <div className="text-blue-400 font-bold text-[11px]">-w, --workers</div>
            <div className="text-slate-500 text-[10px] mt-0.5">Concurrent threads (default: 4)</div>
          </div>
          <div className="p-2 rounded bg-[#0B0F1A] border border-slate-800">
            <div className="text-blue-400 font-bold text-[11px]">--extract-mp3</div>
            <div className="text-slate-500 text-[10px] mt-0.5">FFmpeg audio extraction</div>
          </div>
        </div>
      </div>

      {/* Python Script Viewer & Downloader */}
      <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <FileCode className="w-4 h-4 text-emerald-400" />
            <div>
              <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                YOUTUBE_DOWNLOADER.PY (STANDALONE ARCHITECTURE)
              </h2>
              <p className="text-[10px] text-slate-400 font-mono">
                Self-contained Python script providing both the native desktop PyQt6 GUI and headless CLI engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              id="btn-copy-py-script"
              type="button"
              onClick={handleCopyScript}
              className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-mono font-bold uppercase text-slate-300 hover:text-white bg-[#131929] hover:bg-slate-800 border border-slate-700 rounded shadow-xs transition-all cursor-pointer"
            >
              {copiedScript ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>COPIED SOURCE</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>COPY CODE</span>
                </>
              )}
            </button>

            <a
              id="btn-download-py-script"
              href="/api/python-script"
              download="youtube_downloader.py"
              className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-mono font-bold uppercase text-white bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded shadow-xs transition-all"
            >
              <Download className="w-3.5 h-3.5 text-blue-400" />
              <span>DOWNLOAD .PY</span>
            </a>
          </div>
        </div>

        {/* Code Preview */}
        <div className="rounded bg-[#080C14] border border-slate-800/90 p-3 font-mono text-xs text-slate-300 h-96 overflow-y-auto leading-relaxed select-text">
          {loadingScript ? (
            <div className="text-slate-500 italic text-xs">Loading script source code...</div>
          ) : (
            <pre className="whitespace-pre text-[11px] text-slate-300 font-mono">{scriptContent}</pre>
          )}
        </div>
      </div>
    </div>
  );
};
