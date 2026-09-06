import express from "express";
import path from "path";
import fs from "fs";
import { spawn, execSync, ChildProcess } from "child_process";
import { createServer as createViteServer } from "vite";

const app = express();
const PORT = 3000;

app.use(express.json());

const DOWNLOADS_DIR = path.resolve(process.cwd(), "downloads");
if (!fs.existsSync(DOWNLOADS_DIR)) {
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}

// Detect yt-dlp & ffmpeg
let ytDlpBinary = "yt-dlp";
let ytDlpVersion = "unknown";
let hasYtDlp = false;
try {
  const versionOutput = execSync("yt-dlp --version", { encoding: "utf-8", timeout: 4000 });
  ytDlpVersion = versionOutput.trim();
  hasYtDlp = true;
} catch {
  // Try local binary in current directory
  if (fs.existsSync(path.resolve(process.cwd(), "yt-dlp"))) {
    ytDlpBinary = path.resolve(process.cwd(), "yt-dlp");
    try {
      const v = execSync(`${ytDlpBinary} --version`, { encoding: "utf-8", timeout: 4000 });
      ytDlpVersion = v.trim();
      hasYtDlp = true;
    } catch {
      hasYtDlp = false;
    }
  }
}

let ffmpegPath = "/usr/bin/ffmpeg";
let hasFfmpeg = false;
try {
  execSync("which ffmpeg", { encoding: "utf-8", timeout: 3000 });
  ffmpegPath = execSync("which ffmpeg", { encoding: "utf-8" }).trim();
  hasFfmpeg = true;
} catch {
  if (fs.existsSync("/usr/bin/ffmpeg")) {
    ffmpegPath = "/usr/bin/ffmpeg";
    hasFfmpeg = true;
  }
}

// Mapping from Python script
function qualityToFormat(quality: string): string {
  const q = quality.replace(/р/g, "p").replace(/Р/g, "p").trim().toLowerCase();
  const map: Record<string, string> = {
    best: "bestvideo+bestaudio/best",
    "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
    "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]",
    "480p": "bestvideo[height<=480]+bestaudio/best[height<=480]",
    audio: "bestaudio/best",
    worst: "worst",
  };
  return map[q] || "bestvideo+bestaudio/best";
}

// Global SSE clients
type SSEClient = express.Response;
const sseClients = new Set<SSEClient>();

function broadcastSSE(event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

// Download Worker Pool State
interface ActiveJob {
  url: string;
  process: ChildProcess | null;
  status: "queued" | "running" | "downloading" | "paused" | "completed" | "failed";
  progress: number;
  statusText: string;
  speed: string;
  eta: string;
  error?: string;
  forceResume: boolean;
  fileName?: string;
}

const activeJobs = new Map<string, ActiveJob>();
let currentWorkersLimit = 4;
let activeDownloadConfig: {
  outputDir: string;
  quality: string;
  fragmentThreads: number;
  resume: boolean;
  allowPlaylist: boolean;
  ffmpegPath?: string;
  extractMp3: boolean;
  cookiesText?: string;
} = {
  outputDir: DOWNLOADS_DIR,
  quality: "best",
  fragmentThreads: 0,
  resume: true,
  allowPlaylist: false,
  ffmpegPath: hasFfmpeg ? ffmpegPath : undefined,
  extractMp3: false,
};

function getRunningCount(): number {
  let count = 0;
  for (const job of activeJobs.values()) {
    if (job.status === "running") count++;
  }
  return count;
}

function scheduleNext() {
  const capacity = Math.max(0, currentWorkersLimit - getRunningCount());
  if (capacity <= 0) return;

  const queuedJobs: ActiveJob[] = [];
  for (const job of activeJobs.values()) {
    if (job.status === "queued") queuedJobs.push(job);
  }

  for (let i = 0; i < Math.min(capacity, queuedJobs.length); i++) {
    startJob(queuedJobs[i]);
  }
}

function startJob(job: ActiveJob) {
  if (job.status === "running") return;

  job.status = "running";
  job.statusText = "starting";
  broadcastSSE("progress", {
    url: job.url,
    status: job.status,
    progress: job.progress,
    statusText: job.statusText,
    speed: job.speed,
    eta: job.eta,
  });
  broadcastSSE("log", {
    timestamp: new Date().toLocaleTimeString(),
    url: job.url,
    message: "starting download worker",
    type: "info",
  });

  const outDir = activeDownloadConfig.outputDir || DOWNLOADS_DIR;
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const formatStr = qualityToFormat(activeDownloadConfig.quality);
  const outtmpl = path.join(outDir, "%(title)s [%(id)s].%(ext)s");

  const args: string[] = [
    "--newline",
    "--no-colors",
    "-o", outtmpl,
    "--windows-filenames",
    "-f", formatStr,
  ];

  if (!activeDownloadConfig.allowPlaylist) {
    args.push("--no-playlist");
  }

  if (activeDownloadConfig.resume || job.forceResume) {
    args.push("-c");
  }

  if (activeDownloadConfig.fragmentThreads > 0) {
    args.push("-N", String(activeDownloadConfig.fragmentThreads));
  }

  if (formatStr.includes("+") || formatStr.startsWith("bestvideo")) {
    args.push("--merge-output-format", "mp4");
  }

  const effFfmpeg = activeDownloadConfig.ffmpegPath || (hasFfmpeg ? ffmpegPath : undefined);
  if (effFfmpeg) {
    args.push("--ffmpeg-location", effFfmpeg);
  }

  if (activeDownloadConfig.extractMp3) {
    args.push("-x", "--audio-format", "mp3", "--audio-quality", "192K");
  }

  // If cookies text is provided, write to temp cookies file
  let tempCookiesPath: string | null = null;
  if (activeDownloadConfig.cookiesText && activeDownloadConfig.cookiesText.trim().length > 0) {
    tempCookiesPath = path.join(DOWNLOADS_DIR, `.cookies_${Date.now()}.txt`);
    try {
      fs.writeFileSync(tempCookiesPath, activeDownloadConfig.cookiesText.trim());
      args.push("--cookies", tempCookiesPath);
    } catch (e) {
      console.error("Failed to write cookies file", e);
    }
  }

  args.push(job.url);

  const proc = spawn(ytDlpBinary, args, {
    cwd: outDir,
    env: { ...process.env },
  });

  job.process = proc;
  job.forceResume = false;

  proc.stdout.on("data", (data: Buffer) => {
    const text = data.toString();
    const lines = text.split(/[\r\n]+/);

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      // Check destination file name
      const destMatch = trimmed.match(/\[download\] Destination: (.+)/) || trimmed.match(/\[Merger\] Merging formats into "(.+)"/);
      if (destMatch && destMatch[1]) {
        job.fileName = path.basename(destMatch[1]);
      }

      // Check progress pattern: [download]  12.3% of ~  45.67MiB at  3.45MiB/s ETA 00:12
      const progMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?([0-9.]+[A-Za-z]+)\s+at\s+([0-9.]+[A-Za-z]+\/s)(?:\s+ETA\s+([0-9:]+))?/);
      if (progMatch) {
        const percent = Math.min(100, parseFloat(progMatch[1]));
        const speed = progMatch[3] || "";
        const eta = progMatch[4] ? `eta=${progMatch[4]}` : "";
        job.progress = Math.round(percent);
        job.speed = speed;
        job.eta = eta;
        job.status = "downloading";
        const suffixParts = [];
        if (speed) suffixParts.push(speed);
        if (eta) suffixParts.push(eta);
        job.statusText = `downloading${suffixParts.length ? ` (${suffixParts.join(", ")})` : ""}`;

        broadcastSSE("progress", {
          url: job.url,
          status: job.status,
          progress: job.progress,
          statusText: job.statusText,
          speed: job.speed,
          eta: job.eta,
          fileName: job.fileName,
        });
      } else if (trimmed.includes("Destination:") || trimmed.includes("100%")) {
        if (job.progress < 95) job.progress = 95;
        job.statusText = "post-processing...";
        broadcastSSE("progress", {
          url: job.url,
          status: "post-processing",
          progress: job.progress,
          statusText: job.statusText,
        });
      }

      broadcastSSE("log", {
        timestamp: new Date().toLocaleTimeString(),
        url: job.url,
        message: trimmed,
        type: "progress",
      });
    }
  });

  proc.stderr.on("data", (data: Buffer) => {
    const text = data.toString().trim();
    if (text) {
      broadcastSSE("log", {
        timestamp: new Date().toLocaleTimeString(),
        url: job.url,
        message: text,
        type: text.toLowerCase().includes("error") ? "error" : "warning",
      });
    }
  });

  proc.on("close", (code, signal) => {
    job.process = null;
    if (tempCookiesPath && fs.existsSync(tempCookiesPath)) {
      try { fs.unlinkSync(tempCookiesPath); } catch {}
    }

    if (signal === "SIGTERM" || signal === "SIGINT" || job.status === "paused") {
      job.status = "paused";
      job.statusText = "PAUSED: Paused by user";
      broadcastSSE("progress", {
        url: job.url,
        status: "paused",
        progress: job.progress,
        statusText: job.statusText,
      });
      broadcastSSE("log", {
        timestamp: new Date().toLocaleTimeString(),
        url: job.url,
        message: "Download paused",
        type: "warning",
      });
    } else if (code === 0) {
      job.status = "completed";
      job.progress = 100;
      job.statusText = "OK: done";
      broadcastSSE("progress", {
        url: job.url,
        status: "completed",
        progress: 100,
        statusText: "OK: done",
        fileName: job.fileName,
      });
      broadcastSSE("log", {
        timestamp: new Date().toLocaleTimeString(),
        url: job.url,
        message: "Download completed successfully",
        type: "success",
      });
    } else {
      job.status = "failed";
      job.statusText = `FAIL: exited with code ${code}`;
      broadcastSSE("progress", {
        url: job.url,
        status: "failed",
        progress: job.progress,
        statusText: job.statusText,
        error: `Exited with code ${code}`,
      });
      broadcastSSE("log", {
        timestamp: new Date().toLocaleTimeString(),
        url: job.url,
        message: `Download failed with exit code ${code}`,
        type: "error",
      });
    }

    scheduleNext();
  });
}

// -------------------------------------------------------------------------
// REST API Routes
// -------------------------------------------------------------------------

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    hasYtDlp,
    ytDlpVersion,
    hasFfmpeg,
    ffmpegPath,
    defaultOutputDir: DOWNLOADS_DIR,
    activeDownloads: getRunningCount(),
  });
});

// SSE endpoint for live updates
app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  sseClients.add(res);

  // Send initial connected ping
  res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: Date.now() })}\n\n`);

  req.on("close", () => {
    sseClients.delete(res);
  });
});

// Video info / metadata inspector
app.post("/api/info", async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "Missing or invalid URL" });
  }

  const cleanUrl = url.trim();

  // Try yt-dlp first
  try {
    const proc = spawn(ytDlpBinary, [
      "--dump-json",
      "--no-playlist",
      "--skip-download",
      cleanUrl,
    ], { timeout: 12000 });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (d) => { stdout += d.toString(); });
    proc.stderr.on("data", (d) => { stderr += d.toString(); });

    proc.on("close", (code) => {
      if (code === 0 && stdout.trim()) {
        try {
          const info = JSON.parse(stdout);
          return res.json({
            title: info.title || info.fulltitle || "Video",
            thumbnail: info.thumbnail || (info.thumbnails && info.thumbnails[0]?.url) || null,
            duration: info.duration || null,
            durationString: info.duration_string || null,
            channel: info.channel || info.uploader || null,
            filesize: info.filesize || info.filesize_approx || null,
          });
        } catch {
          // fallback below
        }
      }

      // If YouTube bot detection blocked the dump-json call, extract basic ID/title
      const ytMatch = cleanUrl.match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/)([a-zA-Z0-9_-]{11})/);
      if (ytMatch) {
        const videoId = ytMatch[1];
        return res.json({
          title: `YouTube Video [${videoId}]`,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          channel: "YouTube",
          durationString: "Online",
        });
      }

      // Generic fallback for any other URL
      const urlObj = new URL(cleanUrl);
      const filename = path.basename(urlObj.pathname) || urlObj.hostname;
      return res.json({
        title: filename,
        channel: urlObj.hostname,
        durationString: "Stream",
      });
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to inspect video" });
  }
});

// Start batch downloads
app.post("/api/batch/start", (req, res) => {
  const { urls, config } = req.body;
  if (!Array.isArray(urls) || urls.length === 0) {
    return res.status(400).json({ error: "Provide at least one URL" });
  }

  if (config) {
    activeDownloadConfig = {
      outputDir: config.outputDir ? path.resolve(config.outputDir) : DOWNLOADS_DIR,
      quality: config.quality || "best",
      fragmentThreads: Number(config.fragmentThreads) || 0,
      resume: Boolean(config.resume),
      allowPlaylist: Boolean(config.allowPlaylist),
      ffmpegPath: config.ffmpegPath || (hasFfmpeg ? ffmpegPath : undefined),
      extractMp3: Boolean(config.extractMp3),
      cookiesText: config.cookiesText,
    };
    currentWorkersLimit = Math.max(1, Math.min(16, Number(config.workers) || 4));
  }

  const registeredUrls: string[] = [];
  for (const rawUrl of urls) {
    const url = typeof rawUrl === "string" ? rawUrl.trim() : "";
    if (!url || url.startsWith("#")) continue;

    let job = activeJobs.get(url);
    if (!job) {
      job = {
        url,
        process: null,
        status: "queued",
        progress: 0,
        statusText: "queued",
        speed: "",
        eta: "",
        forceResume: false,
      };
      activeJobs.set(url, job);
    } else if (job.status !== "running") {
      job.status = "queued";
      job.statusText = "queued";
    }
    registeredUrls.push(url);
  }

  broadcastSSE("log", {
    timestamp: new Date().toLocaleTimeString(),
    message: `[GLOBAL] Started batch: ${registeredUrls.length} url(s), workers=${currentWorkersLimit}, quality=${activeDownloadConfig.quality}`,
    type: "info",
  });

  scheduleNext();

  res.json({
    status: "started",
    count: registeredUrls.length,
    workers: currentWorkersLimit,
    activeDownloads: getRunningCount(),
  });
});

// Pause a single item
app.post("/api/batch/pause", (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: "Missing url" });

  const job = activeJobs.get(url);
  if (!job) return res.status(404).json({ error: "Job not found" });

  if (job.status === "running" && job.process) {
    job.status = "paused";
    job.statusText = "pausing...";
    job.process.kill("SIGINT");
    broadcastSSE("progress", {
      url: job.url,
      status: "paused",
      progress: job.progress,
      statusText: "pausing...",
    });
  } else if (job.status === "queued") {
    job.status = "paused";
    job.statusText = "PAUSED: Paused while queued";
    broadcastSSE("progress", {
      url: job.url,
      status: "paused",
      progress: job.progress,
      statusText: job.statusText,
    });
  }

  res.json({ status: "paused", url });
});

// Resume a single item
app.post("/api/batch/resume", (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: "Missing url" });

  const job = activeJobs.get(url);
  if (!job) return res.status(404).json({ error: "Job not found" });

  job.forceResume = true;
  job.status = "queued";
  job.statusText = "queued for resume";
  broadcastSSE("progress", {
    url: job.url,
    status: "queued",
    progress: job.progress,
    statusText: "queued for resume",
  });
  broadcastSSE("log", {
    timestamp: new Date().toLocaleTimeString(),
    url: job.url,
    message: "Resume requested",
    type: "info",
  });

  scheduleNext();
  res.json({ status: "resumed", url });
});

// Pause all running items
app.post("/api/batch/pause-all", (req, res) => {
  let count = 0;
  for (const job of activeJobs.values()) {
    if (job.status === "running" && job.process) {
      job.status = "paused";
      job.statusText = "pausing...";
      job.process.kill("SIGINT");
      count++;
    } else if (job.status === "queued") {
      job.status = "paused";
      job.statusText = "PAUSED: Paused while queued";
      count++;
    }
  }

  broadcastSSE("log", {
    timestamp: new Date().toLocaleTimeString(),
    message: `[GLOBAL] Pause requested for all running items (${count} items)`,
    type: "warning",
  });

  res.json({ status: "paused_all", count });
});

// List files in the output directory
app.get("/api/files", (req, res) => {
  const targetDir = activeDownloadConfig.outputDir || DOWNLOADS_DIR;
  if (!fs.existsSync(targetDir)) {
    return res.json({ files: [] });
  }

  try {
    const rawFiles = fs.readdirSync(targetDir);
    const files = rawFiles
      .filter((name) => !name.startsWith(".") && !name.endsWith(".part") && !name.endsWith(".ytdl"))
      .map((name) => {
        const fullPath = path.join(targetDir, name);
        const stats = fs.statSync(fullPath);
        const ext = path.extname(name).toLowerCase().replace(".", "");
        const isVideo = ["mp4", "webm", "mkv", "avi", "mov"].includes(ext);
        const isAudio = ["mp3", "m4a", "wav", "flac", "ogg", "opus"].includes(ext);

        let formatted = `${stats.size} B`;
        const units = ["B", "KB", "MB", "GB"];
        let s = stats.size;
        let u = 0;
        while (s >= 1024 && u < units.length - 1) {
          s /= 1024;
          u++;
        }
        formatted = u === 0 ? `${Math.round(s)} ${units[u]}` : `${s.toFixed(1)} ${units[u]}`;

        return {
          name,
          size: stats.size,
          sizeFormatted: formatted,
          modifiedAt: stats.mtime.toISOString(),
          ext,
          url: `/api/files/download/${encodeURIComponent(name)}`,
          isVideo,
          isAudio,
        };
      })
      .sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());

    res.json({ files });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to list files" });
  }
});

// Stream or download a file to the browser
app.get("/api/files/download/:filename", (req, res) => {
  const filename = decodeURIComponent(req.params.filename);
  const targetDir = activeDownloadConfig.outputDir || DOWNLOADS_DIR;
  const filePath = path.join(targetDir, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send("File not found");
  }

  res.download(filePath, filename);
});

// Delete a downloaded file
app.delete("/api/files/:filename", (req, res) => {
  const filename = decodeURIComponent(req.params.filename);
  const targetDir = activeDownloadConfig.outputDir || DOWNLOADS_DIR;
  const filePath = path.join(targetDir, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found" });
  }

  try {
    fs.unlinkSync(filePath);
    res.json({ status: "deleted", filename });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to delete file" });
  }
});

// Get python script content
app.get("/api/python-script", (req, res) => {
  const scriptPath = path.resolve(process.cwd(), "youtube_downloader.py");
  if (fs.existsSync(scriptPath)) {
    res.sendFile(scriptPath);
  } else {
    res.status(404).send("Script file not found");
  }
});

// -------------------------------------------------------------------------
// Vite Middleware & Static Server
// -------------------------------------------------------------------------

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`YouTube Downloader server running on port ${PORT}`);
  });
}

startServer();
