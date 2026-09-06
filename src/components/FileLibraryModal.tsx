import React, { useState } from "react";
import {
  FolderDown,
  Download,
  Trash2,
  Play,
  RotateCw,
  Film,
  Music,
  File,
  X,
} from "lucide-react";
import { DownloadedFile } from "../types";

interface FileLibraryModalProps {
  files: DownloadedFile[];
  onRefreshFiles: () => void;
  onDeleteFile: (name: string) => void;
}

export const FileLibraryModal: React.FC<FileLibraryModalProps> = ({
  files,
  onRefreshFiles,
  onDeleteFile,
}) => {
  const [activePreview, setActivePreview] = useState<DownloadedFile | null>(null);

  return (
    <div className="space-y-4">
      {/* Top Banner & Refresh */}
      <div className="flex items-center justify-between bg-[#0D121F] rounded-lg border border-slate-800/80 p-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <FolderDown className="w-4 h-4 text-blue-400" />
          <div>
            <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider">
              STORAGE REPOSITORY & ARTIFACTS
            </h2>
            <p className="text-[10px] text-slate-400 font-mono">
              Local filesystem artifacts in ./downloads directory ready for browser playback and direct download.
            </p>
          </div>
        </div>

        <button
          id="btn-refresh-files"
          type="button"
          onClick={onRefreshFiles}
          className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono uppercase font-bold text-slate-300 hover:text-white bg-[#131929] hover:bg-slate-800 border border-slate-700/80 rounded shadow-2xs transition-all cursor-pointer"
        >
          <RotateCw className="w-3 h-3 text-slate-400" />
          <span>REFRESH</span>
        </button>
      </div>

      {/* In-Browser Media Preview Player (if active) */}
      {activePreview && (
        <div className="bg-[#080C14] rounded-lg p-3 text-white shadow-lg border border-slate-800 animate-in fade-in duration-200">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              {activePreview.isVideo ? (
                <Film className="w-3.5 h-3.5 text-blue-400" />
              ) : (
                <Music className="w-3.5 h-3.5 text-purple-400" />
              )}
              <span className="text-xs font-mono font-semibold truncate max-w-md text-slate-200">
                PLAYING: {activePreview.name}
              </span>
            </div>
            <button
              onClick={() => setActivePreview(null)}
              className="p-1 text-slate-400 hover:text-white rounded transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-w-2xl mx-auto rounded overflow-hidden bg-black border border-slate-800">
            {activePreview.isVideo ? (
              <video
                src={activePreview.url}
                controls
                autoPlay
                className="w-full max-h-80 object-contain"
              />
            ) : (
              <audio src={activePreview.url} controls autoPlay className="w-full p-3" />
            )}
          </div>
        </div>
      )}

      {/* Files List Table */}
      <div className="bg-[#0D121F] rounded-lg border border-slate-800/80 overflow-hidden shadow-md">
        {files.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <div className="w-10 h-10 mx-auto rounded bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-slate-400 mb-2">
              <FolderDown className="w-5 h-5" />
            </div>
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider font-mono">
              NO MEDIA ARTIFACTS FOUND
            </h3>
            <p className="text-[11px] text-slate-500 mt-1 max-w-sm mx-auto font-mono">
              Completed downloads will appear here with browser playback and direct download.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#0B0F1A] border-b border-slate-800/80 text-slate-400 font-mono text-[10px] uppercase tracking-wider">
                  <th className="py-2.5 px-3 w-6/12 font-bold">File Name</th>
                  <th className="py-2.5 px-3 w-2/12 font-bold">Size</th>
                  <th className="py-2.5 px-3 w-2/12 font-bold">Format</th>
                  <th className="py-2.5 px-3 w-2/12 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {files.map((file) => (
                  <tr key={file.name} className="hover:bg-slate-800/25 transition-colors">
                    <td className="py-2.5 px-3 align-middle font-medium text-slate-200">
                      <div className="flex items-center gap-2">
                        {file.isVideo ? (
                          <Film className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        ) : file.isAudio ? (
                          <Music className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        ) : (
                          <File className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                        <span className="truncate max-w-sm font-mono text-xs" title={file.name}>
                          {file.name}
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 align-middle font-mono text-slate-400 text-xs">
                      {file.sizeFormatted}
                    </td>

                    <td className="py-2.5 px-3 align-middle">
                      <span className="uppercase text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/60 font-bold">
                        {file.ext}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 align-middle text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {(file.isVideo || file.isAudio) && (
                          <button
                            id={`btn-play-${file.name}`}
                            type="button"
                            onClick={() => setActivePreview(file)}
                            className="p-1 text-blue-400 hover:text-blue-300 hover:bg-blue-600/20 rounded transition-colors"
                            title="Play in browser"
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                        )}

                        <a
                          id={`btn-download-${file.name}`}
                          href={file.url}
                          download={file.name}
                          className="p-1 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
                          title="Save to computer"
                        >
                          <Download className="w-3 h-3" />
                        </a>

                        <button
                          id={`btn-delete-${file.name}`}
                          type="button"
                          onClick={() => onDeleteFile(file.name)}
                          className="p-1 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded transition-colors"
                          title="Delete file"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
