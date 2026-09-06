import React from "react";
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle,
  AlertTriangle,
  Download,
  Clock,
  ExternalLink,
  Film,
  Trash2,
} from "lucide-react";
import { DownloadItem } from "../types";

interface DownloadTableProps {
  items: DownloadItem[];
  onTogglePauseResume: (url: string) => void;
  onRemoveItem: (url: string) => void;
  onDownloadFile?: (fileName: string) => void;
}

export const DownloadTable: React.FC<DownloadTableProps> = ({
  items,
  onTogglePauseResume,
  onRemoveItem,
  onDownloadFile,
}) => {
  if (items.length === 0) {
    return (
      <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 p-8 text-center shadow-xs">
        <div className="w-10 h-10 mx-auto rounded bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-slate-400 mb-2">
          <Film className="w-5 h-5" />
        </div>
        <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider font-mono">
          QUEUE BUFFER EMPTY
        </h3>
        <p className="text-[11px] text-slate-500 mt-1 max-w-sm mx-auto font-mono">
          Paste target URLs and execute batch to initialize download threads.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 overflow-hidden shadow-md">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse font-sans">
          <thead>
            <tr className="bg-[#0B0F1A] border-b border-slate-800/80 text-slate-400 font-mono text-[10px] uppercase tracking-wider">
              <th className="py-2.5 px-3 w-5/12 font-bold">Target & Stream Metadata</th>
              <th className="py-2.5 px-3 w-2/12 font-bold">Pipeline Status</th>
              <th className="py-2.5 px-3 w-3/12 font-bold">Transfer Progress</th>
              <th className="py-2.5 px-3 w-2/12 text-right font-bold">Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50">
            {items.map((item) => {
              const isRunning = item.status === "running" || item.status === "starting" || item.status === "downloading";
              const isPaused = item.status === "paused";
              const isCompleted = item.status === "completed";
              const isFailed = item.status === "failed";
              const isQueued = item.status === "queued";

              return (
                <tr
                  key={item.url}
                  className="hover:bg-slate-800/25 transition-colors"
                >
                  {/* URL & Media Column */}
                  <td className="py-2.5 px-3 align-middle">
                    <div className="flex items-start gap-2.5">
                      {item.metadata?.thumbnail ? (
                        <img
                          src={item.metadata.thumbnail}
                          alt=""
                          className="w-14 h-9 object-cover rounded bg-slate-900 border border-slate-800 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-14 h-9 rounded bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-600 shrink-0">
                          <Film className="w-4 h-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-100 truncate text-xs">
                          {item.metadata?.title || item.fileName || "Media stream"}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[10px] text-slate-400 hover:text-blue-400 truncate flex items-center gap-1 max-w-[280px]"
                            title={item.url}
                          >
                            <span className="truncate">{item.url}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </a>
                          {item.metadata?.durationString && (
                            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700/60">
                              {item.metadata.durationString}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Status Column */}
                  <td className="py-2.5 px-3 align-middle">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-1.5">
                        {isRunning && (
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
                        )}
                        {isCompleted && (
                          <CheckCircle className="w-3 h-3 text-emerald-400 shrink-0" />
                        )}
                        {isPaused && (
                          <Pause className="w-3 h-3 text-amber-400 shrink-0" />
                        )}
                        {isFailed && (
                          <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                        )}
                        {isQueued && (
                          <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                        )}

                        <span
                          className={`font-mono font-bold uppercase text-[10px] ${
                            isRunning
                              ? "text-blue-400"
                              : isCompleted
                              ? "text-emerald-400"
                              : isPaused
                              ? "text-amber-400"
                              : isFailed
                              ? "text-rose-400"
                              : "text-slate-400"
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>

                      <div className="text-[10px] text-slate-500 font-mono truncate max-w-[180px]">
                        {item.statusText || item.status}
                      </div>
                    </div>
                  </td>

                  {/* Progress Column */}
                  <td className="py-2.5 px-3 align-middle">
                    <div className="w-full">
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                        <span className="text-slate-200 font-bold">{item.progress}%</span>
                        <span className="text-blue-400">{item.speed || (isCompleted ? "COMPLETED" : "")}</span>
                      </div>

                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700/50">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isCompleted
                              ? "bg-emerald-400"
                              : isPaused
                              ? "bg-amber-400"
                              : isFailed
                              ? "bg-rose-500"
                              : "bg-blue-500"
                          }`}
                          style={{ width: `${Math.max(0, Math.min(100, item.progress))}%` }}
                        />
                      </div>

                      {item.eta && (
                        <div className="text-[9px] text-slate-500 font-mono mt-0.5 text-right">
                          ETA: {item.eta}
                        </div>
                      )}
                    </div>
                  </td>

                  {/* Action Column */}
                  <td className="py-2.5 px-3 align-middle text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {isRunning ? (
                        <button
                          id={`btn-pause-${item.id}`}
                          type="button"
                          onClick={() => onTogglePauseResume(item.url)}
                          className="px-2.5 py-1 text-[10px] font-mono font-bold uppercase text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded shadow-2xs transition-all flex items-center gap-1"
                        >
                          <Pause className="w-3 h-3" />
                          <span>PAUSE</span>
                        </button>
                      ) : isPaused || isFailed ? (
                        <button
                          id={`btn-resume-${item.id}`}
                          type="button"
                          onClick={() => onTogglePauseResume(item.url)}
                          className="px-2.5 py-1 text-[10px] font-mono font-bold uppercase text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded shadow-2xs transition-all flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>RESUME</span>
                        </button>
                      ) : isQueued ? (
                        <span className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase text-slate-500 bg-slate-800/80 rounded border border-slate-700/60">
                          QUEUED
                        </span>
                      ) : isCompleted ? (
                        <div className="flex items-center gap-1">
                          <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded">
                            DONE
                          </span>
                          {item.fileName && onDownloadFile && (
                            <button
                              id={`btn-save-${item.id}`}
                              type="button"
                              onClick={() => onDownloadFile(item.fileName!)}
                              className="p-1 text-slate-300 hover:text-white bg-[#131929] hover:bg-slate-800 border border-slate-700 rounded transition-all"
                              title="Download to computer"
                            >
                              <Download className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ) : null}

                      {/* Remove button */}
                      {!isRunning && (
                        <button
                          id={`btn-remove-${item.id}`}
                          type="button"
                          onClick={() => onRemoveItem(item.url)}
                          className="p-1 text-slate-500 hover:text-rose-400 rounded transition-colors"
                          title="Remove task"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
