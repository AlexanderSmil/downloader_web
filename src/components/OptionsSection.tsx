import React from "react";
import { Sliders, Cpu, Zap, Music, RotateCcw, ListFilter } from "lucide-react";
import { DownloadConfig, QualityPreset } from "../types";

interface OptionsSectionProps {
  config: DownloadConfig;
  setConfig: React.Dispatch<React.SetStateAction<DownloadConfig>>;
  disabled?: boolean;
}

const QUALITY_OPTIONS: { label: string; value: QualityPreset; desc: string }[] = [
  { label: "best", value: "best", desc: "Best available video & audio" },
  { label: "1080p", value: "1080p", desc: "Full HD (1920x1080)" },
  { label: "720p", value: "720p", desc: "HD (1280x720) - fast" },
  { label: "480p", value: "480p", desc: "Standard definition" },
  { label: "audio", value: "audio", desc: "Extract audio stream only" },
  { label: "worst", value: "worst", desc: "Lowest resolution / tiny size" },
];

export const OptionsSection: React.FC<OptionsSectionProps> = ({
  config,
  setConfig,
  disabled = false,
}) => {
  return (
    <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 p-3 shadow-xs">
      <div className="flex items-center gap-2 mb-2.5">
        <Sliders className="w-3.5 h-3.5 text-blue-400" />
        <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
          Download Parameters
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {/* Quality preset */}
        <div>
          <label
            htmlFor="quality-select"
            className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1"
          >
            Resolution:
          </label>
          <select
            id="quality-select"
            value={config.quality}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                quality: e.target.value as QualityPreset,
              }))
            }
            disabled={disabled}
            className="w-full h-8 px-2 text-xs font-mono bg-[#0B0F1A] border border-slate-800 rounded focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-slate-200"
          >
            {QUALITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({opt.desc})
              </option>
            ))}
          </select>
        </div>

        {/* Workers (concurrency) */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="workers-input"
              className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1"
            >
              <Cpu className="w-3 h-3 text-slate-500" />
              Workers:
            </label>
            <span className="text-[11px] font-mono font-bold text-blue-400">
              {config.workers}
            </span>
          </div>
          <input
            id="workers-input"
            type="number"
            min={1}
            max={16}
            value={config.workers}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                workers: Math.max(1, Math.min(16, parseInt(e.target.value) || 1)),
              }))
            }
            disabled={disabled}
            className="w-full h-8 px-2 text-xs font-mono bg-[#0B0F1A] border border-slate-800 rounded focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-slate-200"
          />
        </div>

        {/* Fragment threads */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="fragment-threads-input"
              className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1"
            >
              <Zap className="w-3 h-3 text-slate-500" />
              Fragments:
            </label>
            <span className="text-[11px] font-mono font-bold text-blue-400">
              {config.fragmentThreads === 0 ? "0 (auto)" : config.fragmentThreads}
            </span>
          </div>
          <input
            id="fragment-threads-input"
            type="number"
            min={0}
            max={32}
            value={config.fragmentThreads}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                fragmentThreads: Math.max(0, Math.min(32, parseInt(e.target.value) || 0)),
              }))
            }
            disabled={disabled}
            className="w-full h-8 px-2 text-xs font-mono bg-[#0B0F1A] border border-slate-800 rounded focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-slate-200"
          />
        </div>

        {/* Checkbox: Resume */}
        <div className="flex items-center h-full pt-3">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              id="chk-resume"
              type="checkbox"
              checked={config.resume}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, resume: e.target.checked }))
              }
              disabled={disabled}
              className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0 focus:ring-offset-0"
            />
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <RotateCcw className="w-3 h-3 text-slate-400" />
              <span>Resume</span>
            </div>
          </label>
        </div>

        {/* Checkbox: Allow playlists */}
        <div className="flex items-center h-full pt-3">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              id="chk-allow-playlist"
              type="checkbox"
              checked={config.allowPlaylist}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, allowPlaylist: e.target.checked }))
              }
              disabled={disabled}
              className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0 focus:ring-offset-0"
            />
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <ListFilter className="w-3.5 h-3.5 text-slate-400" />
              <span>Playlists</span>
            </div>
          </label>
        </div>

        {/* Checkbox: Extract MP3 */}
        <div className="flex items-center h-full pt-3">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              id="chk-extract-mp3"
              type="checkbox"
              checked={config.extractMp3}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, extractMp3: e.target.checked }))
              }
              disabled={disabled}
              className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0 focus:ring-offset-0"
            />
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <Music className="w-3.5 h-3.5 text-purple-400" />
              <span>Extract MP3</span>
            </div>
          </label>
        </div>
      </div>
    </div>
  );
};
