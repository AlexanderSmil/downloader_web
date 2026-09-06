import React from "react";
import {
  Download,
  Terminal,
  Monitor,
  FolderDown,
  CheckCircle2,
  AlertCircle,
  Cpu,
  Layers,
} from "lucide-react";
import { ServerHealth } from "../types";

interface HeaderProps {
  activeTab: "modern" | "qt" | "cli" | "files";
  setActiveTab: (tab: "modern" | "qt" | "cli" | "files") => void;
  serverHealth: ServerHealth | null;
  downloadedFilesCount: number;
  activeDownloadsCount: number;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  serverHealth,
  downloadedFilesCount,
  activeDownloadsCount,
}) => {
  return (
    <header className="border-b border-slate-800/60 bg-[#0D121F] sticky top-0 z-30 shadow-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          {/* Logo & Title */}
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded bg-blue-600 flex items-center justify-center text-white shadow-[0_0_12px_rgba(59,130,246,0.35)] shrink-0">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xs font-bold tracking-tight text-slate-100 uppercase">
                  YouTube Downloader
                </h1>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-slate-800/80 text-slate-300 border border-slate-700/60">
                  yt-dlp
                </span>
                {activeDownloadsCount > 0 && (
                  <span className="flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30 font-mono font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
                    {activeDownloadsCount} RUNNING
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                HIGH-THROUGHPUT ENGINE • MULTI-WORKER BATCH PIPELINE • CLI SYNC
              </p>
            </div>
          </div>

          {/* Engine Status & Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* System Engine Badges */}
            <div className="hidden lg:flex items-center gap-3 text-[10px] font-mono bg-[#131929] px-2.5 py-1 rounded border border-slate-800/80">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span className="text-slate-400">ENGINE:</span>
                <span className="font-semibold text-slate-200">
                  {serverHealth?.ytDlpVersion || "ONLINE"}
                </span>
              </div>
              <span className="text-slate-700">|</span>
              <div className="flex items-center gap-1.5">
                {serverHealth?.hasFfmpeg ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                )}
                <span className="text-slate-400">FFMPEG:</span>
                <span className="font-semibold text-slate-200">
                  {serverHealth?.hasFfmpeg ? "READY" : "OFFLINE"}
                </span>
              </div>
            </div>

            {/* View Switcher Tabs */}
            <nav className="flex items-center p-0.5 bg-[#131929] rounded-md border border-slate-800/80">
              <button
                id="tab-modern"
                onClick={() => setActiveTab("modern")}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-all ${
                  activeTab === "modern"
                    ? "bg-blue-600 text-white shadow-xs font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Dashboard</span>
              </button>

              <button
                id="tab-qt"
                onClick={() => setActiveTab("qt")}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-all ${
                  activeTab === "qt"
                    ? "bg-blue-600 text-white shadow-xs font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>PyQt6 GUI</span>
              </button>

              <button
                id="tab-cli"
                onClick={() => setActiveTab("cli")}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-all ${
                  activeTab === "cli"
                    ? "bg-blue-600 text-white shadow-xs font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>CLI & Script</span>
              </button>

              <button
                id="tab-files"
                onClick={() => setActiveTab("files")}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-all relative ${
                  activeTab === "files"
                    ? "bg-blue-600 text-white shadow-xs font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                }`}
              >
                <FolderDown className="w-3.5 h-3.5" />
                <span>Files</span>
                {downloadedFilesCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-300 border border-blue-500/40 text-[9px] font-bold font-mono">
                    {downloadedFilesCount}
                  </span>
                )}
              </button>
            </nav>
          </div>
        </div>
      </div>
    </header>
  );
};
