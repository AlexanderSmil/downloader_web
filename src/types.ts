export type QualityPreset = 'best' | '1080p' | '720p' | '480p' | 'audio' | 'worst';

export type DownloadItemStatus = 
  | 'queued' 
  | 'starting' 
  | 'downloading' 
  | 'post-processing' 
  | 'completed' 
  | 'paused' 
  | 'failed';

export function isActiveStatus(status: string): boolean {
  return status === 'running' || status === 'starting' || status === 'downloading' || status === 'post-processing';
}

export interface DownloadConfig {
  outputDir: string;
  quality: QualityPreset;
  workers: number;
  fragmentThreads: number;
  resume: boolean;
  allowPlaylist: boolean;
  ffmpegPath: string;
  extractMp3: boolean;
  cookiesText?: string;
}

export interface VideoMetadata {
  title?: string;
  thumbnail?: string;
  duration?: number;
  durationString?: string;
  channel?: string;
  filesize?: number;
}

export interface DownloadItem {
  id: string;
  url: string;
  status: DownloadItemStatus;
  progress: number;
  statusText: string;
  speed?: string;
  eta?: string;
  downloadedBytes?: number;
  totalBytes?: number;
  error?: string;
  fileName?: string;
  fileDownloadUrl?: string;
  metadata?: VideoMetadata;
  startedAt?: number;
  completedAt?: number;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  url?: string;
  message: string;
  type: 'info' | 'progress' | 'success' | 'warning' | 'error';
}

export interface DownloadedFile {
  name: string;
  size: number;
  sizeFormatted: string;
  modifiedAt: string;
  ext: string;
  url: string;
  isVideo: boolean;
  isAudio: boolean;
}

export interface ServerHealth {
  status: string;
  hasYtDlp: boolean;
  ytDlpVersion: string;
  hasFfmpeg: boolean;
  ffmpegPath: string;
  defaultOutputDir: string;
  activeDownloads: number;
}
