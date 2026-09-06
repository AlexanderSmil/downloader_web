import React, { useState } from "react";
import { Folder, Film, Shield, ChevronDown, ChevronUp, KeyRound } from "lucide-react";
import { DownloadConfig } from "../types";

interface PathsSectionProps {
  config: DownloadConfig;
  setConfig: React.Dispatch<React.SetStateAction<DownloadConfig>>;
  disabled?: boolean;
}

export const PathsSection: React.FC<PathsSectionProps> = ({
  config,
  setConfig,
  disabled = false,
}) => {
  const [showCookiesDrawer, setShowCookiesDrawer] = useState(false);

  return (
    <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 p-3 shadow-xs">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2">
          <Folder className="w-3.5 h-3.5 text-blue-400" />
          <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
            Storage & Toolchain
          </h2>
        </div>
        <button
          id="toggle-cookies-btn"
          type="button"
          onClick={() => setShowCookiesDrawer(!showCookiesDrawer)}
          className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400 hover:text-blue-400 transition-colors"
        >
          <KeyRound className="w-3 h-3 text-amber-400" />
          <span>NETSCAPE AUTH COOKIES</span>
          {showCookiesDrawer ? (
            <ChevronUp className="w-3 h-3" />
          ) : (
            <ChevronDown className="w-3 h-3" />
          )}
        </button>
      </div>

      <div className="space-y-2.5">
        {/* Output folder row */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <label
            htmlFor="output-dir-input"
            className="text-[10px] font-mono uppercase tracking-wider text-slate-400 sm:w-16 shrink-0"
          >
            TARGET:
          </label>
          <div className="flex-1 flex gap-2">
            <input
              id="output-dir-input"
              type="text"
              value={config.outputDir}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, outputDir: e.target.value }))
              }
              disabled={disabled}
              placeholder="Output folder path (e.g. ./downloads or /app/downloads)"
              className="flex-1 h-8 px-2.5 text-xs font-mono bg-[#0B0F1A] border border-slate-800 rounded focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-slate-200 placeholder:text-slate-600"
            />
            <button
              id="btn-default-outdir"
              type="button"
              disabled={disabled}
              onClick={() =>
                setConfig((prev) => ({ ...prev, outputDir: "./downloads" }))
              }
              className="px-2.5 py-1 text-[11px] font-medium font-mono text-slate-300 hover:text-white bg-[#131929] hover:bg-slate-800 border border-slate-700/80 rounded transition-all shrink-0"
            >
              DEFAULT
            </button>
          </div>
        </div>

        {/* FFmpeg row */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <label
            htmlFor="ffmpeg-path-input"
            className="text-[10px] font-mono uppercase tracking-wider text-slate-400 sm:w-16 shrink-0"
          >
            FFMPEG:
          </label>
          <div className="flex-1 flex gap-2">
            <input
              id="ffmpeg-path-input"
              type="text"
              value={config.ffmpegPath}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, ffmpegPath: e.target.value }))
              }
              disabled={disabled}
              placeholder="Optional: path to ffmpeg (defaults to /usr/bin/ffmpeg)"
              className="flex-1 h-8 px-2.5 text-xs font-mono bg-[#0B0F1A] border border-slate-800 rounded focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-slate-200 placeholder:text-slate-600"
            />
            <button
              id="btn-detect-ffmpeg"
              type="button"
              disabled={disabled}
              onClick={() =>
                setConfig((prev) => ({ ...prev, ffmpegPath: "/usr/bin/ffmpeg" }))
              }
              className="px-2.5 py-1 text-[11px] font-medium font-mono text-slate-300 hover:text-white bg-[#131929] hover:bg-slate-800 border border-slate-700/80 rounded transition-all shrink-0 flex items-center gap-1.5"
            >
              <Film className="w-3 h-3 text-slate-400" />
              <span>DETECT</span>
            </button>
          </div>
        </div>

        {/* Optional YouTube Cookies Drawer */}
        {showCookiesDrawer && (
          <div className="pt-2.5 border-t border-slate-800/80 animate-in fade-in duration-200">
            <div className="flex items-start gap-2 bg-amber-600/10 border border-amber-600/30 rounded p-2.5 text-xs text-amber-300/90 mb-2">
              <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[11px] font-mono text-amber-400 uppercase">
                  Datacenter Verification Advisory
                </p>
                <p className="mt-0.5 text-amber-200/80 text-[10px] font-mono leading-relaxed">
                  Cloud environments can occasionally trigger YouTube bot-check challenges.
                  Paste your exported Netscape cookies below for authenticated sessions, test open media archives directly, or run the generated CLI command locally on your terminal.
                </p>
              </div>
            </div>
            <textarea
              id="cookies-textarea"
              value={config.cookiesText || ""}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, cookiesText: e.target.value }))
              }
              disabled={disabled}
              placeholder="# Netscape HTTP Cookie File (paste your exported cookies here if downloading bot-checked videos on server)..."
              className="w-full h-18 p-2 text-[10px] font-mono bg-[#0B0F1A] border border-slate-800 rounded focus:outline-hidden focus:border-blue-500 resize-y text-slate-200 placeholder:text-slate-600"
            />
          </div>
        )}
      </div>
    </div>
  );
};
