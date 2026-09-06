import React from "react";
import { Play, Pause, RotateCcw, CheckCircle2, AlertCircle } from "lucide-react";
import { DownloadItem } from "../types";

interface BatchControlsProps {
  items: DownloadItem[];
  onStartBatch: () => void;
  onPauseAll: () => void;
  isRunningBatch: boolean;
  disabled?: boolean;
}

export const BatchControls: React.FC<BatchControlsProps> = ({
  items,
  onStartBatch,
  onPauseAll,
  isRunningBatch,
  disabled = false,
}) => {
  const total = items.length;
  const running = items.filter(
    (i) => i.status === "running" || i.status === "starting" || i.status === "downloading"
  ).length;
  const completed = items.filter((i) => i.status === "completed").length;
  const paused = items.filter((i) => i.status === "paused").length;
  const failed = items.filter((i) => i.status === "failed").length;
  const queued = items.filter((i) => i.status === "queued").length;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-1">
      <div className="flex items-center gap-2">
        <button
          id="btn-start-batch"
          type="button"
          onClick={onStartBatch}
          disabled={disabled || isRunningBatch}
          className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-40 text-white text-[11px] font-bold uppercase tracking-wider rounded shadow-[0_0_12px_rgba(59,130,246,0.3)] transition-all cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-white" />
          <span>START BATCH</span>
        </button>

        <button
          id="btn-pause-all"
          type="button"
          onClick={onPauseAll}
          disabled={running === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-[#131929] hover:bg-slate-800 active:bg-slate-900 disabled:opacity-40 text-slate-300 hover:text-white text-[11px] font-bold uppercase tracking-wider rounded border border-slate-700 transition-all cursor-pointer"
        >
          <Pause className="w-3.5 h-3.5 text-slate-400" />
          <span>PAUSE ALL</span>
        </button>
      </div>

      {/* Batch Stats */}
      {total > 0 && (
        <div className="flex items-center flex-wrap gap-1.5 text-[10px] font-mono">
          <span className="px-2 py-0.5 rounded bg-[#131929] text-slate-400 border border-slate-800">
            TOTAL: {total}
          </span>
          {queued > 0 && (
            <span className="px-2 py-0.5 rounded bg-[#131929] text-slate-400 border border-slate-800">
              QUEUED: {queued}
            </span>
          )}
          {running > 0 && (
            <span className="px-2 py-0.5 rounded bg-blue-600/15 text-blue-400 border border-blue-500/40 font-bold animate-pulse">
              RUNNING: {running}
            </span>
          )}
          {completed > 0 && (
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/40">
              DONE: {completed}
            </span>
          )}
          {paused > 0 && (
            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/40">
              PAUSED: {paused}
            </span>
          )}
          {failed > 0 && (
            <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/40">
              FAILED: {failed}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
