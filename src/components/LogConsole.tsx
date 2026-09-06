import React, { useRef, useEffect, useState } from "react";
import { Terminal, Trash2, Copy, Check, ArrowDownCircle } from "lucide-react";
import { LogEntry } from "../types";

interface LogConsoleProps {
  logs: LogEntry[];
  onClearLogs: () => void;
}

export const LogConsole: React.FC<LogConsoleProps> = ({ logs, onClearLogs }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const handleCopyLogs = () => {
    const text = logs
      .map((l) => `[${l.timestamp}] ${l.url ? `[${l.url}] ` : ""}${l.message}`)
      .join("\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredLogs = searchTerm
    ? logs.filter(
        (l) =>
          l.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (l.url && l.url.toLowerCase().includes(searchTerm.toLowerCase()))
      )
    : logs;

  return (
    <div className="bg-[#0B0F1A] text-slate-200 rounded-lg border border-slate-800/90 overflow-hidden shadow-md flex flex-col font-mono text-xs">
      {/* Console Header Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#0D121F] border-b border-slate-800/80 text-slate-400">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-blue-400" />
          <span className="font-bold text-slate-200 text-xs uppercase tracking-wider">
            STDOUT / DIAGNOSTIC TELEMETRY
          </span>
          <span className="text-[10px] text-slate-500 font-mono">
            [{logs.length} EVENTS]
          </span>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="FILTER LOGS..."
            className="h-6 px-2 text-[10px] font-mono bg-[#0B0F1A] border border-slate-800 rounded text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-blue-500"
          />

          <button
            id="toggle-autoscroll-btn"
            type="button"
            onClick={() => setAutoScroll(!autoScroll)}
            className={`p-1 rounded transition-colors ${
              autoScroll
                ? "text-blue-400 hover:text-blue-300 bg-slate-800"
                : "text-slate-600 hover:text-slate-400"
            }`}
            title={autoScroll ? "Auto-scroll active" : "Auto-scroll locked"}
          >
            <ArrowDownCircle className="w-3.5 h-3.5" />
          </button>

          <button
            id="copy-logs-btn"
            type="button"
            onClick={handleCopyLogs}
            disabled={logs.length === 0}
            className="p-1 text-slate-400 hover:text-slate-200 disabled:opacity-30 transition-colors"
            title="Copy logs"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            id="clear-logs-btn"
            type="button"
            onClick={onClearLogs}
            disabled={logs.length === 0}
            className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30 transition-colors"
            title="Clear logs"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Logs Scroll Container */}
      <div
        ref={containerRef}
        className="h-40 overflow-y-auto p-2.5 space-y-0.5 select-text bg-[#080C14] font-mono text-[10px] leading-relaxed"
      >
        {filteredLogs.length === 0 ? (
          <div className="text-slate-600 italic py-1">
            Buffer standby. Real-time yt-dlp process pipe output will stream here.
          </div>
        ) : (
          filteredLogs.map((log) => {
            let colorClass = "text-slate-300";
            if (log.type === "error") colorClass = "text-rose-400 font-bold";
            else if (log.type === "warning") colorClass = "text-amber-400";
            else if (log.type === "success") colorClass = "text-emerald-400 font-semibold";
            else if (log.type === "progress") colorClass = "text-slate-400";

            return (
              <div key={log.id} className="flex items-start gap-2 hover:bg-slate-800/30 px-1 py-0.5 rounded">
                <span className="text-slate-600 shrink-0 select-none">
                  [{log.timestamp}]
                </span>
                {log.url && (
                  <span className="text-blue-400 shrink-0 truncate max-w-[200px]">
                    [{log.url}]
                  </span>
                )}
                <span className={`break-all ${colorClass}`}>{log.message}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
