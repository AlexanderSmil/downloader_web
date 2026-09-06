import React, { useRef } from "react";
import { Upload, Trash2, Sparkles, Link2 } from "lucide-react";
import { SAMPLE_URLS } from "../data/sampleUrls";

interface UrlInputSectionProps {
  urlsText: string;
  setUrlsText: (text: string) => void;
  onAddUrls: (urls: string[]) => void;
  disabled?: boolean;
}

export const UrlInputSection: React.FC<UrlInputSectionProps> = ({
  urlsText,
  setUrlsText,
  onAddUrls,
  disabled = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const lines = urlsText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
  const urlCount = lines.length;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setUrlsText(content);
      }
    };
    reader.readAsText(file);
  };

  const handleAddSample = (sampleUrl: string) => {
    const trimmed = urlsText.trim();
    if (!trimmed) {
      setUrlsText(sampleUrl);
    } else {
      const currentList = trimmed.split("\n").map((s) => s.trim());
      if (!currentList.includes(sampleUrl)) {
        setUrlsText(`${trimmed}\n${sampleUrl}`);
      }
    }
  };

  const handleLoadAllSamples = () => {
    const samples = SAMPLE_URLS.map((s) => s.url).join("\n");
    setUrlsText(samples);
  };

  return (
    <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 p-3 shadow-xs">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Link2 className="w-3.5 h-3.5 text-blue-400" />
          <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
            Target URLs (one per line)
          </h2>
          <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#131929] border border-slate-700/60 text-blue-400 font-mono font-bold">
            {urlCount} {urlCount === 1 ? "TARGET" : "TARGETS"}
          </span>
        </div>

        {/* Quick Sample Selector */}
        <div className="flex items-center gap-2">
          <div className="relative group">
            <button
              id="btn-sample-urls"
              type="button"
              disabled={disabled}
              className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-[#131929] hover:bg-slate-800 border border-slate-700/80 rounded transition-all"
            >
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>Presets</span>
            </button>
            <div className="absolute right-0 top-full mt-1 hidden group-hover:block w-72 bg-[#0D121F] border border-slate-700 rounded-lg shadow-2xl z-20 p-2">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest px-2 py-1 font-mono">
                Verified Open Sources
              </div>
              <div className="space-y-1">
                {SAMPLE_URLS.map((sample) => (
                  <button
                    key={sample.url}
                    type="button"
                    onClick={() => handleAddSample(sample.url)}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-800/80 transition-all text-xs flex flex-col group/item"
                  >
                    <span className="font-medium text-slate-200 group-hover/item:text-blue-400 truncate text-[11px]">
                      {sample.name}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono truncate">
                      {sample.source} ({sample.format})
                    </span>
                  </button>
                ))}
                <div className="border-t border-slate-800 pt-1 mt-1">
                  <button
                    type="button"
                    onClick={handleLoadAllSamples}
                    className="w-full text-center px-2 py-1 rounded text-[11px] font-semibold text-blue-400 hover:bg-blue-600/10 transition-all font-mono uppercase"
                  >
                    Load All 5 Sample URLs
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Multiline Textarea */}
      <textarea
        id="textarea-urls"
        value={urlsText}
        onChange={(e) => setUrlsText(e.target.value)}
        disabled={disabled}
        placeholder="Paste YouTube or video URLs here (one per line).&#10;https://www.youtube.com/watch?v=...&#10;https://archive.org/details/..."
        className="w-full h-28 p-2.5 text-xs font-mono bg-[#0B0F1A] border border-slate-800 rounded focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-y transition-all text-slate-200 placeholder:text-slate-600"
      />

      {/* Action Buttons: Import .txt and Clear */}
      <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-800/60">
        <div className="flex items-center gap-2">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".txt,text/plain"
            className="hidden"
          />
          <button
            id="btn-import-txt"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-[#131929] hover:bg-slate-800 border border-slate-700/80 rounded shadow-2xs transition-all disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-slate-400" />
            <span>Import .txt</span>
          </button>

          <button
            id="btn-clear-urls"
            type="button"
            onClick={() => setUrlsText("")}
            disabled={disabled || !urlsText}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-400 hover:text-rose-400 bg-[#131929] hover:bg-rose-500/10 border border-slate-700/80 hover:border-rose-500/30 rounded shadow-2xs transition-all disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>

        <div className="text-[10px] text-slate-500 font-mono uppercase">
          STREAMS • PLAYLISTS • CHANNELS
        </div>
      </div>
    </div>
  );
};
