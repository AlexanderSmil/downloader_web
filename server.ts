import express from "express";
import path from "path";
import fs from "fs";
import os from "os";
import readline from "readline";
import { spawn, execFileSync, ChildProcess } from "child_process";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

dotenv.config({ quiet: true });

const app = express();
const PORT = Number(process.env.PORT) || 3000;
// The API has no authentication, so it is local-only unless HOST is set explicitly.
const HOST = process.env.HOST || "127.0.0.1";
const IS_WINDOWS = process.platform === "win32";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function hostnameOf(value: string): string | null {
  try {
    return new URL(value.includes("://") ? value : `http://${value}`).hostname;
  } catch {
    return null;
  }
}

// Block cross-site requests and DNS rebinding against the local API.
app.use("/api", (req, res, next) => {
  const host = req.headers.host || "";
  if (LOOPBACK_HOSTS.has(HOST) && !LOOPBACK_HOSTS.has(hostnameOf(host) || "")) {
    return res.status(403).json({ error: "Forbidden host" });
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    const site = req.headers["sec-fetch-site"];
    let allowed = site !== "cross-site" && site !== "same-site";
    const origin = req.headers.origin;
    if (allowed && origin && site !== "same-origin") {
      try {
        const originHost = new URL(origin).host;
        allowed = originHost === host || originHost === req.headers["x-forwarded-host"];
      } catch {
        allowed = false;
      }
    }
    if (!allowed) return res.status(403).json({ error: "Cross-site request blocked" });
  }
  next();
});

app.use(express.json());

const DOWNLOADS_DIR = path.resolve(process.env.DOWNLOADS_DIR || path.join(process.cwd(), "downloads"));
fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
const REAL_DOWNLOADS_DIR = fs.realpathSync(DOWNLOADS_DIR);

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

// Accepts the downloads folder or a subfolder of it. Returns null for anything else.
function resolveOutputDir(input: unknown): string | null {
  if (input === undefined || input === null || input === "") return DOWNLOADS_DIR;
  if (typeof input !== "string" || input.includes("\0")) return null;
  const value = input.trim();
  if (!value) return DOWNLOADS_DIR;

  let target: string;
  if (path.isAbsolute(value)) {
    target = path.resolve(value);
  } else {
    // "downloads/x" and a bare "x" both mean the subfolder x.
    const [first, ...rest] = path.normalize(value).split(path.sep);
    target = first === "downloads" || first === path.basename(DOWNLOADS_DIR)
      ? path.resolve(DOWNLOADS_DIR, ...rest)
      : path.resolve(DOWNLOADS_DIR, value);
  }
  if (!isInside(DOWNLOADS_DIR, target)) return null;

  // Reject symlinks that lead outside the downloads folder.
  let existing = target;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  try {
    if (!isInside(REAL_DOWNLOADS_DIR, fs.realpathSync(existing))) return null;
    fs.mkdirSync(target, { recursive: true });
  } catch {
    return null;
  }
  return target;
}

function parseHttpUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (!/^https?:\/\//i.test(value) || /[\s\0]/.test(value)) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

// Detect yt-dlp & ffmpeg
let ytDlpCommand: string[] = ["yt-dlp"];
let ytDlpVersion = "unknown";
let hasYtDlp = false;
const localYtDlp = path.resolve(process.cwd(), "yt-dlp");
const ytDlpCandidates: string[][] = [["yt-dlp"]];
if (fs.existsSync(localYtDlp)) {
  // The bundled yt-dlp is a Python zipapp that may lack the executable bit.
  ytDlpCandidates.push([localYtDlp], [IS_WINDOWS ? "python" : "python3", localYtDlp]);
}
for (const candidate of ytDlpCandidates) {
  try {
    const [bin, ...prefix] = candidate;
    ytDlpVersion = execFileSync(bin, [...prefix, "--version"], {
      encoding: "utf-8",
      timeout: 10000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    ytDlpCommand = candidate;
    hasYtDlp = true;
    break;
  } catch {}
}

function findOnPath(name: string): string | undefined {
  const file = IS_WINDOWS ? `${name}.exe` : name;
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const full = path.join(dir, file);
    try {
      fs.accessSync(full, fs.constants.X_OK);
      if (fs.statSync(full).isFile()) return full;
    } catch {}
  }
  return undefined;
}

const ffmpegPath = process.env.FFMPEG_PATH || findOnPath("ffmpeg") || "";
const hasFfmpeg = Boolean(ffmpegPath) && fs.existsSync(ffmpegPath);

function spawnYtDlp(args: string[], options: { cwd?: string; timeout?: number } = {}): ChildProcess {
  const [bin, ...prefix] = ytDlpCommand;
  return spawn(bin, [...prefix, ...args], {
    ...options,
    env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" },
    detached: !IS_WINDOWS,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

// Signal the whole process tree so ffmpeg children stop too.
function signalTree(proc: ChildProcess, signal: NodeJS.Signals) {
  if (!proc.pid) return;
  try {
    if (IS_WINDOWS) {
      execFileSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      process.kill(-proc.pid, signal);
    }
  } catch {
    try { proc.kill(signal); } catch {}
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
  return Object.hasOwn(map, q) ? map[q] : map.best;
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

function log(message: string, type: string, url?: string) {
  broadcastSSE("log", { timestamp: new Date().toLocaleTimeString(), url, message, type });
}

interface BatchConfig {
  outputDir: string;
  quality: string;
  fragmentThreads: number;
  resume: boolean;
  allowPlaylist: boolean;
  extractMp3: boolean;
  cookiesText?: string;
}

// Download Worker Pool State
interface ActiveJob {
  url: string;
  config: BatchConfig;
  process: ChildProcess | null;
  stopping: boolean;
  status: "queued" | "running" | "downloading" | "post-processing" | "paused" | "completed" | "failed";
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
let activeDownloadConfig: BatchConfig = {
  outputDir: DOWNLOADS_DIR,
  quality: "best",
  fragmentThreads: 0,
  resume: true,
  allowPlaylist: false,
  extractMp3: false,
};

function emitProgress(job: ActiveJob) {
  const { url, status, progress, statusText, speed, eta, fileName, error } = job;
  broadcastSSE("progress", { url, status, progress, statusText, speed, eta, fileName, error });
}

// A job occupies a worker slot for as long as its process is alive.
function getRunningCount(): number {
  let count = 0;
  for (const job of activeJobs.values()) {
    if (job.process) count++;
  }
  return count;
}

function scheduleNext() {
  let capacity = currentWorkersLimit - getRunningCount();
  for (const job of activeJobs.values()) {
    if (capacity <= 0) return;
    if (job.status === "queued" && !job.process) {
      startJob(job);
      if (job.process) capacity--;
    }
  }
}

function failJob(job: ActiveJob, error: string) {
  job.status = "failed";
  job.error = error;
  job.statusText = `FAIL: ${error}`;
  job.speed = "";
  job.eta = "";
  emitProgress(job);
  log(`Download failed: ${error}`, "error", job.url);
}

function queueJob(job: ActiveJob, statusText: string) {
  job.status = "queued";
  job.statusText = statusText;
  job.error = undefined;
  job.speed = "";
  job.eta = "";
  emitProgress(job);
}

function pauseJob(job: ActiveJob): boolean {
  if (job.status === "queued") {
    job.status = "paused";
    job.statusText = "PAUSED: Paused while queued";
    emitProgress(job);
    return true;
  }
  const proc = job.process;
  if (!proc || job.stopping) return false;

  job.stopping = true;
  job.status = "paused";
  job.statusText = "pausing...";
  job.speed = "";
  job.eta = "";
  emitProgress(job);
  signalTree(proc, "SIGINT");
  const timer = setTimeout(() => signalTree(proc, "SIGKILL"), 5000);
  proc.once("close", () => clearTimeout(timer));
  return true;
}

function startJob(job: ActiveJob) {
  if (job.process) return;
  const cfg = job.config;
  const outDir = cfg.outputDir;

  try {
    fs.mkdirSync(outDir, { recursive: true });
  } catch (err: any) {
    failJob(job, err.message || "Cannot create output folder");
    return;
  }

  job.status = "running";
  job.statusText = "starting";
  job.stopping = false;
  job.error = undefined;
  emitProgress(job);
  log("starting download worker", "info", job.url);

  const formatStr = qualityToFormat(cfg.quality);
  const outtmpl = path.join(outDir.replace(/%/g, "%%"), "%(title)s [%(id)s].%(ext)s");

  const args: string[] = [
    "--newline",
    "--no-colors",
    "-o", outtmpl,
    "--windows-filenames",
    "-f", formatStr,
  ];

  if (!cfg.allowPlaylist) {
    args.push("--no-playlist");
  }

  if (cfg.resume || job.forceResume) {
    args.push("-c");
  }

  if (cfg.fragmentThreads > 0) {
    args.push("-N", String(cfg.fragmentThreads));
  }

  if (formatStr.includes("+") || formatStr.startsWith("bestvideo")) {
    args.push("--merge-output-format", "mp4");
  }

  if (hasFfmpeg) {
    args.push("--ffmpeg-location", ffmpegPath);
  }

  if (cfg.extractMp3) {
    args.push("-x", "--audio-format", "mp3", "--audio-quality", "192K");
  }

  let tempCookiesDir: string | null = null;
  const cleanupCookies = () => {
    if (!tempCookiesDir) return;
    try { fs.rmSync(tempCookiesDir, { recursive: true, force: true }); } catch {}
    tempCookiesDir = null;
  };
  if (cfg.cookiesText && cfg.cookiesText.trim().length > 0) {
    try {
      tempCookiesDir = fs.mkdtempSync(path.join(os.tmpdir(), "ytdl-cookies-"));
      const tempCookiesPath = path.join(tempCookiesDir, "cookies.txt");
      fs.writeFileSync(tempCookiesPath, cfg.cookiesText.trim() + "\n", { mode: 0o600 });
      args.push("--cookies", tempCookiesPath);
    } catch (e) {
      console.error("Failed to write cookies file", e);
      cleanupCookies();
      failJob(job, "Failed to write cookies file");
      return;
    }
  }

  args.push("--", job.url);

  const proc = spawnYtDlp(args, { cwd: outDir });
  job.process = proc;
  job.forceResume = false;
  let lastError = "";

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed || job.stopping) return;

    const destMatch =
      trimmed.match(/\[(?:download|ExtractAudio)\] Destination: (.+)/) ||
      trimmed.match(/\[Merger\] Merging formats into "(.+)"/) ||
      trimmed.match(/^\[download\] (.+) has already been downloaded/);
    if (destMatch) {
      job.fileName = path.basename(destMatch[1]);
    }

    // e.g. "[download]  12.3% of ~  45.67MiB at  3.45MiB/s ETA 00:12"
    const progMatch = trimmed.match(/^\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s/);
    if (progMatch && !/\sin\s/.test(trimmed)) {
      const speed = trimmed.match(/\sat\s+([0-9.]+[A-Za-z]+\/s)/)?.[1] || "";
      const etaRaw = trimmed.match(/\sETA\s+([0-9:]+)/)?.[1];
      job.progress = Math.round(Math.min(100, parseFloat(progMatch[1])));
      job.speed = speed;
      job.eta = etaRaw ? `eta=${etaRaw}` : "";
      job.status = "downloading";
      const suffixParts = [job.speed, job.eta].filter(Boolean);
      job.statusText = `downloading${suffixParts.length ? ` (${suffixParts.join(", ")})` : ""}`;
      emitProgress(job);
    } else if (/^\[(Merger|ExtractAudio|Fixup\w*|VideoConvertor|VideoRemuxer)\]/.test(trimmed)) {
      job.status = "post-processing";
      job.statusText = "post-processing...";
      job.speed = "";
      job.eta = "";
      emitProgress(job);
    }

    log(trimmed, "progress", job.url);
  };

  readline.createInterface({ input: proc.stdout! }).on("line", handleLine);
  readline.createInterface({ input: proc.stderr! }).on("line", (line) => {
    const text = line.trim();
    if (!text || job.stopping) return;
    const isError = text.startsWith("ERROR");
    if (isError) lastError = text.replace(/^ERROR:\s*/, "");
    log(text, isError ? "error" : "warning", job.url);
  });

  let finished = false;
  const finish = (code: number | null, signal: NodeJS.Signals | null) => {
    if (finished) return;
    finished = true;
    job.process = null;
    cleanupCookies();

    if (job.stopping) {
      job.stopping = false;
      // A resume requested while stopping leaves the job queued for scheduleNext().
      if (job.status !== "queued") {
        job.status = "paused";
        job.statusText = "PAUSED: Paused by user";
        emitProgress(job);
        log("Download paused", "warning", job.url);
      }
    } else if (code === 0) {
      job.status = "completed";
      job.progress = 100;
      job.statusText = "OK: done";
      job.speed = "";
      job.eta = "";
      emitProgress(job);
      log("Download completed successfully", "success", job.url);
    } else {
      failJob(job, lastError || (signal ? `killed by ${signal}` : `exited with code ${code}`));
    }

    scheduleNext();
  };

  proc.on("error", (err) => {
    lastError = `Cannot run yt-dlp: ${err.message}`;
    if (!proc.pid) finish(null, null);
  });
  proc.on("close", finish);
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.once(sig, () => {
    for (const job of activeJobs.values()) {
      if (job.process) signalTree(job.process, "SIGTERM");
    }
    process.exit(0);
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
    ffmpegPath: hasFfmpeg ? ffmpegPath : "",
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
app.post("/api/info", (req, res) => {
  const cleanUrl = parseHttpUrl(req.body?.url);
  if (!cleanUrl) {
    return res.status(400).json({ error: "Missing or invalid URL" });
  }

  const respond = (stdout: string) => {
    if (res.headersSent) return;
    if (stdout.trim()) {
      try {
        const info = JSON.parse(stdout.trim().split("\n")[0]);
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
  };

  if (!hasYtDlp) return respond("");

  const proc = spawnYtDlp([
    "--dump-json",
    "--no-playlist",
    "--playlist-items", "1",
    "--skip-download",
    "--",
    cleanUrl,
  ]);
  const timer = setTimeout(() => signalTree(proc, "SIGKILL"), 12000);

  let stdout = "";
  proc.stdout!.setEncoding("utf-8");
  proc.stdout!.on("data", (d) => { stdout += d; });
  proc.stderr!.resume();
  proc.on("error", () => {
    clearTimeout(timer);
    respond("");
  });
  proc.on("close", (code) => {
    clearTimeout(timer);
    respond(code === 0 ? stdout : "");
  });
});

// Start batch downloads
app.post("/api/batch/start", (req, res) => {
  const { urls, config } = req.body || {};
  if (!Array.isArray(urls) || urls.length === 0) {
    return res.status(400).json({ error: "Provide at least one URL" });
  }
  if (!hasYtDlp) {
    return res.status(503).json({ error: "yt-dlp is not available on the server" });
  }

  const validUrls: string[] = [];
  for (const rawUrl of urls) {
    if (typeof rawUrl === "string" && (!rawUrl.trim() || rawUrl.trim().startsWith("#"))) continue;
    const url = parseHttpUrl(rawUrl);
    if (!url) {
      return res.status(400).json({ error: `Invalid URL (http or https expected): ${String(rawUrl).slice(0, 200)}` });
    }
    validUrls.push(url);
  }
  if (validUrls.length === 0) {
    return res.status(400).json({ error: "Provide at least one URL" });
  }

  if (config && typeof config === "object") {
    const outputDir = resolveOutputDir(config.outputDir);
    if (!outputDir) {
      return res.status(400).json({ error: `Output folder must be inside ${DOWNLOADS_DIR} (e.g. ./downloads/music)` });
    }
    activeDownloadConfig = {
      outputDir,
      quality: typeof config.quality === "string" ? config.quality : "best",
      fragmentThreads: Math.max(0, Math.min(32, Math.floor(Number(config.fragmentThreads) || 0))),
      resume: Boolean(config.resume),
      allowPlaylist: Boolean(config.allowPlaylist),
      extractMp3: Boolean(config.extractMp3),
      cookiesText: typeof config.cookiesText === "string" ? config.cookiesText : undefined,
    };
    currentWorkersLimit = Math.max(1, Math.min(16, Math.floor(Number(config.workers) || 4)));
  }

  for (const url of new Set(validUrls)) {
    let job = activeJobs.get(url);
    if (!job) {
      job = {
        url,
        config: activeDownloadConfig,
        process: null,
        stopping: false,
        status: "queued",
        progress: 0,
        statusText: "queued",
        speed: "",
        eta: "",
        forceResume: false,
      };
      activeJobs.set(url, job);
    } else if (job.process && !job.stopping) {
      emitProgress(job);
    } else {
      job.config = activeDownloadConfig;
      job.progress = 0;
      job.fileName = undefined;
      queueJob(job, "queued");
    }
  }

  log(`[GLOBAL] Started batch: ${validUrls.length} url(s), workers=${currentWorkersLimit}, quality=${activeDownloadConfig.quality}`, "info");

  scheduleNext();

  res.json({
    status: "started",
    count: validUrls.length,
    workers: currentWorkersLimit,
    activeDownloads: getRunningCount(),
  });
});

function findJob(req: express.Request, res: express.Response): ActiveJob | null {
  const url = req.body?.url;
  if (!url || typeof url !== "string") {
    res.status(400).json({ error: "Missing url" });
    return null;
  }
  const job = activeJobs.get(url);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return null;
  }
  return job;
}

// Pause a single item
app.post("/api/batch/pause", (req, res) => {
  const job = findJob(req, res);
  if (!job) return;
  if (!pauseJob(job) && job.status !== "paused") {
    return res.status(409).json({ error: `Cannot pause a ${job.status} job` });
  }
  res.json({ status: "paused", url: job.url });
});

// Resume a single item
app.post("/api/batch/resume", (req, res) => {
  const job = findJob(req, res);
  if (!job) return;
  if (job.status !== "paused" && job.status !== "failed") {
    return res.status(409).json({ error: `Cannot resume a ${job.status} job` });
  }

  job.forceResume = true;
  queueJob(job, "queued for resume");
  log("Resume requested", "info", job.url);

  scheduleNext();
  res.json({ status: "resumed", url: job.url });
});

// Remove an item from the queue, stopping it if needed
app.post("/api/batch/remove", (req, res) => {
  const job = findJob(req, res);
  if (!job) return;
  pauseJob(job);
  if (job.process) {
    job.process.once("close", () => {
      if (activeJobs.get(job.url) === job && !job.process) activeJobs.delete(job.url);
    });
  } else {
    activeJobs.delete(job.url);
  }
  res.json({ status: "removed", url: job.url });
});

// Pause all running and queued items
app.post("/api/batch/pause-all", (req, res) => {
  let count = 0;
  for (const job of activeJobs.values()) {
    if (pauseJob(job)) count++;
  }

  log(`[GLOBAL] Pause requested for all running items (${count} items)`, "warning");

  res.json({ status: "paused_all", count });
});

// Resolve a plain file name inside the output folder. Express has already decoded the param.
function resolveFile(name: string): string | null {
  if (!name || name.startsWith(".") || /[\\/\0]/.test(name) || path.basename(name) !== name) return null;
  const filePath = path.join(activeDownloadConfig.outputDir, name);
  try {
    return fs.lstatSync(filePath).isFile() ? filePath : null;
  } catch {
    return null;
  }
}

// List files in the output directory
app.get("/api/files", (req, res) => {
  const targetDir = activeDownloadConfig.outputDir || DOWNLOADS_DIR;
  if (!fs.existsSync(targetDir)) {
    return res.json({ files: [] });
  }

  try {
    const rawFiles = fs.readdirSync(targetDir);
    const files = rawFiles
      .filter((name) => !name.endsWith(".part") && !name.endsWith(".ytdl") && resolveFile(name))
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
  const filename = req.params.filename;
  const filePath = resolveFile(filename);
  if (!filePath) {
    return res.status(404).send("File not found");
  }
  res.download(filePath, filename, { dotfiles: "allow" });
});

// Delete a downloaded file
app.delete("/api/files/:filename", (req, res) => {
  const filename = req.params.filename;
  const filePath = resolveFile(filename);
  if (!filePath) {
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

  app.listen(PORT, HOST, () => {
    console.log(`YouTube Downloader server running on http://${HOST}:${PORT}`);
  });
}

startServer();
