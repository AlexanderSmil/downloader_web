import React, { useState, useEffect, useRef } from "react";
import { Header } from "./components/Header";
import { UrlInputSection } from "./components/UrlInputSection";
import { OptionsSection } from "./components/OptionsSection";
import { PathsSection } from "./components/PathsSection";
import { DownloadTable } from "./components/DownloadTable";
import { BatchControls } from "./components/BatchControls";
import { LogConsole } from "./components/LogConsole";
import { PyQt6Replica } from "./components/PyQt6Replica";
import { CliAndScriptViewer } from "./components/CliAndScriptViewer";
import { FileLibraryModal } from "./components/FileLibraryModal";
import {
  isActiveStatus,
  DownloadConfig,
  DownloadItem,
  DownloadedFile,
  LogEntry,
  ServerHealth,
} from "./types";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export default function App() {
  const [activeTab, setActiveTab] = useState<"modern" | "qt" | "cli" | "files">("modern");

  // Input & Configuration state
  const [urlsText, setUrlsText] = useState<string>(
    "https://archive.org/details/BigBuckBunny_328"
  );
  const [config, setConfig] = useState<DownloadConfig>({
    outputDir: "./downloads",
    quality: "best",
    workers: 4,
    fragmentThreads: 0,
    resume: true,
    allowPlaylist: false,
    ffmpegPath: "",
    extractMp3: false,
  });

  // Runtime Queues & Logs state
  const [items, setItems] = useState<DownloadItem[]>([
    {
      id: "sample-1",
      url: "https://archive.org/details/BigBuckBunny_328",
      status: "queued",
      progress: 0,
      statusText: "queued",
      metadata: {
        title: "Big Buck Bunny (Archive.org Open Movie)",
        durationString: "9:56",
        channel: "Archive.org",
      },
    },
  ]);
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: "init-log",
      timestamp: new Date().toLocaleTimeString(),
      message: "YouTube Downloader engine ready (PyQt6 + CLI unified backend)",
      type: "info",
    },
  ]);
  const [downloadedFiles, setDownloadedFiles] = useState<DownloadedFile[]>([]);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [batchNotice, setBatchNotice] = useState<{
    type: "success" | "warning";
    message: string;
  } | null>(null);

  // SSE connection for live updates from server
  useEffect(() => {
    let eventSource: EventSource | null = null;

    function connectSSE() {
      eventSource = new EventSource("/api/events");

      eventSource.addEventListener("progress", (e) => {
        try {
          const data = JSON.parse(e.data);
          setItems((prev) =>
            prev.map((item) => {
              if (item.url === data.url) {
                return {
                  ...item,
                  status: data.status,
                  progress: data.progress ?? item.progress,
                  statusText: data.statusText ?? item.statusText,
                  speed: data.speed ?? item.speed,
                  eta: data.eta ?? item.eta,
                  fileName: data.fileName ?? item.fileName,
                  error: data.error,
                };
              }
              return item;
            })
          );
        } catch (err) {
          console.error("Failed to parse progress SSE", err);
        }
      });

      eventSource.addEventListener("log", (e) => {
        try {
          const data = JSON.parse(e.data);
          setLogs((prev) => [
            ...prev.slice(-400),
            {
              id: `${Date.now()}-${Math.random()}`,
              timestamp: data.timestamp || new Date().toLocaleTimeString(),
              url: data.url,
              message: data.message,
              type: data.type || "info",
            },
          ]);
        } catch (err) {
          console.error("Failed to parse log SSE", err);
        }
      });

      eventSource.onerror = () => {
        // Reconnect after delay
        eventSource?.close();
        setTimeout(connectSSE, 3000);
      };
    }

    connectSSE();

    return () => {
      eventSource?.close();
    };
  }, []);

  // Fetch server health & files
  const fetchHealth = async () => {
    try {
      const res = await fetch("/api/health");
      if (res.ok) {
        const data = await res.json();
        setServerHealth(data);
        if (data.ffmpegPath) {
          setConfig((prev) => ({ ...prev, ffmpegPath: data.ffmpegPath }));
        }
      }
    } catch (err) {
      console.error("Health check failed", err);
    }
  };

  const fetchFiles = async () => {
    try {
      const res = await fetch("/api/files");
      if (res.ok) {
        const data = await res.json();
        setDownloadedFiles(data.files || []);
      }
    } catch (err) {
      console.error("Files check failed", err);
    }
  };

  useEffect(() => {
    fetchHealth();
    fetchFiles();
  }, []);

  // Auto-fetch metadata for URLs
  const fetchedUrlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const urlsToFetch = items
      .filter((i) => !i.metadata?.title && !fetchedUrlsRef.current.has(i.url))
      .map((i) => i.url);

    if (urlsToFetch.length === 0) return;

    for (const u of urlsToFetch) {
      fetchedUrlsRef.current.add(u);
      fetch("/api/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: u }),
      })
        .then((r) => r.json())
        .then((meta) => {
          if (meta.title) {
            setItems((prev) =>
              prev.map((item) =>
                item.url === u ? { ...item, metadata: meta } : item
              )
            );
          }
        })
        .catch(() => {});
    }
  }, [items]);

  // Actions
  const handleStartBatch = async () => {
    const rawLines = urlsText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("#"));

    const urls: string[] = Array.from(new Set<string>(rawLines));
    if (urls.length === 0) {
      alert("Please provide at least one URL in the input box.");
      return;
    }

    // Initialize items table matching GUI reset
    const newItems: DownloadItem[] = urls.map((url) => {
      const existing = items.find((i) => i.url === url);
      return {
        id: existing?.id || `item-${Date.now()}-${Math.random()}`,
        url,
        status: "queued",
        progress: 0,
        statusText: "queued",
        metadata: existing?.metadata,
      };
    });

    const previousItems = items;
    setItems(newItems);
    setBatchNotice(null);

    try {
      const res = await fetch("/api/batch/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls, config }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setItems(previousItems);
        alert(data.error || "Failed to start batch");
      }
    } catch (err: any) {
      setItems(previousItems);
      alert(`Error starting batch: ${err.message}`);
    }
  };

  const handleTogglePauseResume = async (url: string) => {
    const item = items.find((i) => i.url === url);
    if (!item) return;

    const isRunning =
      isActiveStatus(item.status);

    if (isRunning) {
      // Pause
      await fetch("/api/batch/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
    } else {
      // Resume
      await fetch("/api/batch/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
    }
  };

  const handlePauseAll = async () => {
    await fetch("/api/batch/pause-all", { method: "POST" });
  };

  const handleRemoveItem = async (url: string) => {
    try {
      const res = await fetch("/api/batch/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      // 404 means the item was never submitted to the server.
      if (!res.ok && res.status !== 404) {
        alert("Failed to remove task");
        return;
      }
    } catch (err: any) {
      alert(`Failed to remove task: ${err.message}`);
      return;
    }
    setItems((prev) => prev.filter((i) => i.url !== url));
  };

  const handleClearLogs = () => {
    setLogs([]);
  };

  const handleDeleteFile = async (filename: string) => {
    if (!confirm(`Delete file "${filename}"?`)) return;
    try {
      const res = await fetch(`/api/files/${encodeURIComponent(filename)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        fetchFiles();
      }
    } catch (err) {
      console.error("Failed to delete file", err);
    }
  };

  const handleDownloadFile = (fileName: string) => {
    const link = document.createElement("a");
    link.href = `/api/files/download/${encodeURIComponent(fileName)}`;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Check if any are currently downloading
  const isRunningBatch = items.some(
    (i) =>
      isActiveStatus(i.status)
  );

  return (
    <div className="min-h-screen bg-[#0B0F1A] text-slate-200 flex flex-col font-sans">
      {/* Header Bar */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        serverHealth={serverHealth}
        downloadedFilesCount={downloadedFiles.length}
        activeDownloadsCount={
          items.filter(
            (i) =>
              isActiveStatus(i.status)
          ).length
        }
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-4 space-y-4">
        {/* Notice alert banner if needed */}
        {batchNotice && (
          <div
            className={`p-3 rounded-lg border flex items-center justify-between text-xs shadow-xs font-mono ${
              batchNotice.type === "success"
                ? "bg-emerald-950/40 border-emerald-800/80 text-emerald-300"
                : "bg-amber-950/40 border-amber-800/80 text-amber-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {batchNotice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <span className="font-medium whitespace-pre-line">
                {batchNotice.message}
              </span>
            </div>
            <button
              onClick={() => setBatchNotice(null)}
              className="p-1 hover:bg-white/10 rounded transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: Modern Studio Web App View */}
        {activeTab === "modern" && (
          <div className="space-y-4">
            {/* Top configuration grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* URLs input (left side) */}
              <div className="lg:col-span-6">
                <UrlInputSection
                  urlsText={urlsText}
                  setUrlsText={setUrlsText}
                  onAddUrls={(newUrls) => {
                    const combined = [...urlsText.split("\n"), ...newUrls]
                      .map((s) => s.trim())
                      .filter((s) => s.length > 0);
                    setUrlsText(Array.from(new Set(combined)).join("\n"));
                  }}
                  disabled={isRunningBatch}
                />
              </div>

              {/* Options & Paths (right side) */}
              <div className="lg:col-span-6 space-y-4">
                <OptionsSection
                  config={config}
                  setConfig={setConfig}
                  disabled={isRunningBatch}
                />
                <PathsSection
                  config={config}
                  setConfig={setConfig}
                  disabled={isRunningBatch}
                />
              </div>
            </div>

            {/* Batch Controls Bar */}
            <BatchControls
              items={items}
              onStartBatch={handleStartBatch}
              onPauseAll={handlePauseAll}
              isRunningBatch={isRunningBatch}
            />

            {/* Queue Download Table */}
            <DownloadTable
              items={items}
              onTogglePauseResume={handleTogglePauseResume}
              onRemoveItem={handleRemoveItem}
              onDownloadFile={handleDownloadFile}
            />

            {/* Logs Console */}
            <LogConsole logs={logs} onClearLogs={handleClearLogs} />
          </div>
        )}

        {/* TAB 2: PyQt6 Desktop GUI Replica View */}
        {activeTab === "qt" && (
          <div className="py-2">
            <div className="mb-3 text-center">
              <span className="text-[11px] font-mono uppercase px-3 py-1 rounded-full bg-blue-950/50 text-blue-300 border border-blue-800/80 font-semibold tracking-wider">
                PyQt6 Native Desktop Replica — Exact 1:1 Layout &amp; Controls
              </span>
            </div>
            <PyQt6Replica
              urlsText={urlsText}
              setUrlsText={setUrlsText}
              config={config}
              setConfig={setConfig}
              items={items}
              logs={logs}
              onStartBatch={handleStartBatch}
              onPauseAll={handlePauseAll}
              onTogglePauseResume={handleTogglePauseResume}
              isRunningBatch={isRunningBatch}
            />
          </div>
        )}

        {/* TAB 3: CLI Command Generator & Python Source */}
        {activeTab === "cli" && (
          <CliAndScriptViewer config={config} urlsText={urlsText} />
        )}

        {/* TAB 4: Downloaded Files Library */}
        {activeTab === "files" && (
          <FileLibraryModal
            files={downloadedFiles}
            onRefreshFiles={fetchFiles}
            onDeleteFile={handleDeleteFile}
          />
        )}
      </main>

      {/* High Density Dark Footer */}
      <footer className="border-t border-slate-800/90 bg-[#0D121F] py-2.5 text-center text-xs text-slate-400 font-mono">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="text-slate-400">
            YouTube Downloader (PyQt6 + CLI unified app powered by yt-dlp)
          </span>
          <span className="text-[11px] text-slate-500">
            Node.js server &middot; Python 3 &middot; yt-dlp &middot; ffmpeg
          </span>
        </div>
      </footer>
    </div>
  );
}
