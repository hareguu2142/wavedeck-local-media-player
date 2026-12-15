import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronRight,
  Film,
  Folder,
  FolderPlus,
  Loader2,
  Music,
  Pencil,
  Play,
  Plus,
  Subtitles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatDuration,
  formatFileSize,
  formatUploadedAt,
  type MediaItem,
  type PlaylistItem,
  type UploadBrowseResult,
} from '../lib/types';
import { usePlayerStore } from '../stores/usePlayerStore';

interface UploadWorkspaceProps {
  currentSubdir: string;
  onChangeSubdir: (subdir: string) => void;
  refreshSignal: number;
  playlists: PlaylistItem[];
  onAddPlaylist: (playlistId: string, mediaId: string) => void;
  onRequestRename: (item: MediaItem) => void;
  onRequestDelete: (item: MediaItem) => void;
  onLibraryChanged: () => void;
  onToast: (msg: string) => void;
}

export function UploadWorkspace({
  currentSubdir,
  onChangeSubdir,
  refreshSignal,
  playlists,
  onAddPlaylist,
  onRequestRename,
  onRequestDelete,
  onLibraryChanged,
  onToast,
}: UploadWorkspaceProps) {
  const [data, setData] = useState<UploadBrowseResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [menuMediaId, setMenuMediaId] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { currentAudio, isPlaying, playAudio, openVideo } = usePlayerStore();

  const loadFolder = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.browseUploads(currentSubdir);
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '폴더를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [currentSubdir, onToast]);

  useEffect(() => {
    loadFolder();
  }, [loadFolder, refreshSignal]);

  const handleCreateFolder = async () => {
    const name = newFolderName.trim();
    if (!name) return;
    setCreatingFolder(true);
    try {
      await api.createUploadFolder(name, currentSubdir);
      setNewFolderName('');
      setShowNewFolderInput(false);
      await loadFolder();
      onToast(`새 폴더 "${name}" 생성됨`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '폴더 생성에 실패했습니다.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    setUploadProgress(0);
    try {
      const res = await api.uploadFiles(files, currentSubdir, setUploadProgress);
      await loadFolder();
      onLibraryChanged();
      if (res.uploaded.length > 0) {
        const skipMsg = res.skipped.length > 0 ? ` (미지원 ${res.skipped.length}개 제외)` : '';
        onToast(`${res.uploaded.length}개 파일 업로드 완료${skipMsg}`);
      } else {
        onToast('지원되는 음악·영상·자막 파일이 아닙니다.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '업로드에 실패했습니다.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteSubfolder = async (subdir: string, name: string) => {
    if (!window.confirm(`"${name}" 폴더와 안의 파일을 모두 삭제할까요?`)) return;
    try {
      await api.deleteUploadFolder(subdir);
      await loadFolder();
      onLibraryChanged();
      onToast(`"${name}" 폴더가 삭제되었습니다.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '폴더 삭제에 실패했습니다.');
    }
  };

  const crumbs = currentSubdir ? currentSubdir.split('/') : [];
  const audioItems = (data?.items ?? []).filter((i) => i.type === 'audio');
  const videoItems = (data?.items ?? []).filter((i) => i.type === 'video');

  return (
    <section className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">내 업로드 폴더</h1>
          {/* Breadcrumbs */}
          <div className="flex items-center flex-wrap gap-1 text-xs text-zinc-400 mt-1">
            <button
              onClick={() => onChangeSubdir('')}
              className={`hover:text-violet-300 transition ${currentSubdir === '' ? 'text-violet-300 font-semibold' : ''}`}
            >
              내 업로드
            </button>
            {crumbs.map((part, idx) => {
              const target = crumbs.slice(0, idx + 1).join('/');
              const isLast = idx === crumbs.length - 1;
              return (
                <span key={target} className="inline-flex items-center gap-1">
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
                  <button
                    onClick={() => onChangeSubdir(target)}
                    className={`hover:text-violet-300 transition ${isLast ? 'text-violet-300 font-semibold' : ''}`}
                  >
                    {part}
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {data?.parentSubdir !== null && data?.parentSubdir !== undefined && (
            <button
              onClick={() => onChangeSubdir(data.parentSubdir ?? '')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300 transition"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>상위 폴더</span>
            </button>
          )}

          <button
            onClick={() => setShowNewFolderInput((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-semibold text-zinc-200 transition"
          >
            <FolderPlus className="w-4 h-4 text-violet-400" />
            <span>새 폴더</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-semibold text-white transition"
          >
            <Upload className="w-4 h-4" />
            <span>파일 업로드</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,video/*,.mkv,.flac,.srt,.vtt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleUploadFiles(e.target.files);
            }}
          />
        </div>
      </div>

      {/* Inline New Folder Creator */}
      {showNewFolderInput && (
        <div className="flex items-center gap-2 p-3.5 rounded-2xl border border-violet-500/30 bg-violet-500/5">
          <FolderPlus className="w-5 h-5 text-violet-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFolder();
              if (e.key === 'Escape') setShowNewFolderInput(false);
            }}
            placeholder="새 폴더 이름 (예: 좋아하는 노래, 영화, 강의 영상)"
            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-violet-500"
          />
          <button
            onClick={handleCreateFolder}
            disabled={creatingFolder || !newFolderName.trim()}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white transition"
          >
            {creatingFolder ? '생성 중...' : '만들기'}
          </button>
          <button
            onClick={() => setShowNewFolderInput(false)}
            className="px-3 py-2 rounded-xl text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition"
          >
            취소
          </button>
        </div>
      )}

      {/* Drag-and-Drop Upload Zone */}
      <div
        onClick={() => !uploading && fileInputRef.current?.click()}
        className="rounded-2xl border-2 border-dashed border-zinc-800 bg-zinc-900/40 hover:border-violet-500/50 hover:bg-zinc-900/70 p-7 text-center cursor-pointer transition"
      >
        {uploading ? (
          <div className="max-w-md mx-auto space-y-3">
            <div className="flex items-center justify-center gap-2 text-sm font-semibold text-violet-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>업로드 및 미디어 분석 중... ({uploadProgress}%)</span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="w-11 h-11 mx-auto rounded-xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center">
              <Upload className="w-5 h-5 text-violet-400" />
            </div>
            <p className="text-sm font-medium text-zinc-200">
              음악·영상·자막 파일을 여기에 드래그 앤 드롭하거나 클릭해서 업로드하세요
            </p>
            <p className="text-xs text-zinc-500">
              저장 위치: <span className="text-zinc-300">내 업로드{currentSubdir ? ` / ${currentSubdir}` : ''}</span> ·
              MP3, FLAC, WAV, M4A, MP4, MKV, WebM, SRT/VTT 지원
            </p>
          </div>
        )}
      </div>

      {/* Subfolders Grid */}
      {data && data.subfolders.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold text-zinc-400">폴더 ({data.subfolders.length})</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.subfolders.map((sf) => (
              <div
                key={sf.subdir}
                onClick={() => onChangeSubdir(sf.subdir)}
                className="group flex items-center justify-between gap-3 p-3.5 rounded-xl border border-zinc-800/80 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-500/40 cursor-pointer transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/20 flex items-center justify-center shrink-0">
                    <Folder className="w-5 h-5 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-100 truncate">{sf.name}</div>
                    <div className="text-xs text-zinc-500">{sf.itemCount}개 미디어</div>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteSubfolder(sf.subdir, sf.name);
                  }}
                  className="p-1.5 rounded-lg text-zinc-600 opacity-0 group-hover:opacity-100 hover:text-red-400 hover:bg-red-500/10 transition"
                  title="폴더 삭제"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && !data && (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
          <span>폴더 내용 불러오는 중...</span>
        </div>
      )}

      {/* Videos inside current folder */}
      {videoItems.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-400 flex items-center gap-1.5">
            <Film className="w-4 h-4 text-violet-400" /> 이 폴더의 영상 ({videoItems.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {videoItems.map((item) => (
              <div
                key={item.id}
                onClick={() => openVideo(item, videoItems)}
                className="group relative rounded-2xl border border-zinc-800/80 bg-zinc-900/50 hover:bg-zinc-900 hover:border-violet-500/40 cursor-pointer transition"
              >
                <div className="relative aspect-video bg-zinc-950 rounded-t-2xl flex items-center justify-center overflow-hidden">
                  {item.thumbnail_path ? (
                    <img
                      src={api.getThumbnailUrl(item.id)}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  ) : (
                    <Film className="w-9 h-9 text-zinc-700" />
                  )}
                  <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <div className="w-11 h-11 rounded-full bg-violet-500 text-white flex items-center justify-center shadow-xl">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>
                  <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                    {item.subtitle_path && (
                      <span className="px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-medium text-violet-300 flex items-center gap-1">
                        <Subtitles className="w-3 h-3" /> 자막
                      </span>
                    )}
                    {item.duration_sec > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-black/75 text-[11px] font-medium text-zinc-100 tabular-nums">
                        {formatDuration(item.duration_sec)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-100 truncate">{item.title}</div>
                    <div className="text-xs text-zinc-500 truncate">
                      {formatFileSize(item.file_size)}
                      {item.created_at ? ` · ${formatUploadedAt(item.created_at)}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => setMenuMediaId(menuMediaId === item.id ? null : item.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-violet-300 hover:bg-zinc-800 transition"
                      title="플레이리스트에 추가"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onRequestRename(item)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-sky-300 hover:bg-zinc-800 transition"
                      title="파일 이름 수정"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onRequestDelete(item)}
                      className="p-1.5 rounded-lg text-zinc-600 hover:text-red-400 hover:bg-red-500/10 transition"
                      title="파일 삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {menuMediaId === item.id && (
                      <div className="absolute right-0 bottom-9 z-30 w-44 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl py-1">
                        {playlists.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-zinc-500">플레이리스트 없음</div>
                        ) : (
                          playlists.map((pl) => (
                            <button
                              key={pl.id}
                              onClick={() => {
                                onAddPlaylist(pl.id, item.id);
                                setMenuMediaId(null);
                              }}
                              className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-violet-500/20 truncate"
                            >
                              {pl.name}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Music inside current folder */}
      {audioItems.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-400 flex items-center gap-1.5">
              <Music className="w-4 h-4 text-violet-400" /> 이 폴더의 음악 ({audioItems.length})
            </h2>
            <button
              onClick={() => playAudio(audioItems[0], audioItems)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>이 폴더 전체 재생</span>
            </button>
          </div>
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 divide-y divide-zinc-800/60 overflow-visible">
            {audioItems.map((item, idx) => {
              const active = item.id === currentAudio?.id;
              return (
                <div
                  key={item.id}
                  onClick={() => playAudio(item, audioItems)}
                  className={`flex items-center gap-3.5 px-4 py-2.5 cursor-pointer transition ${
                    active ? 'bg-violet-500/15' : 'hover:bg-zinc-800/50'
                  }`}
                >
                  <span className="w-6 text-xs text-zinc-500 text-center tabular-nums">
                    {active && isPlaying ? '▶' : idx + 1}
                  </span>
                  <div className="w-10 h-10 rounded-lg bg-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                    {item.thumbnail_path ? (
                      <img src={api.getThumbnailUrl(item.id)} alt={item.title} className="w-full h-full object-cover" />
                    ) : (
                      <Music className="w-4 h-4 text-zinc-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm font-medium truncate ${active ? 'text-violet-300' : 'text-zinc-100'}`}>
                      {item.title}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      {item.artist || item.file_name}
                      {item.album ? ` · ${item.album}` : ''}
                    </div>
                  </div>
                  <span className="hidden lg:inline text-xs text-zinc-500 tabular-nums shrink-0">
                    {formatUploadedAt(item.created_at)}
                  </span>
                  <span className="text-xs text-zinc-500 tabular-nums">{formatDuration(item.duration_sec)}</span>
                  <div className="flex items-center gap-1 relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => setMenuMediaId(menuMediaId === item.id ? null : item.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-violet-300 hover:bg-zinc-800 transition"
                      title="플레이리스트에 추가"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onRequestRename(item)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-sky-300 hover:bg-zinc-800 transition"
                      title="파일 이름 수정"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onRequestDelete(item)}
                      className="p-1.5 rounded-lg text-zinc-600 hover:text-red-400 hover:bg-red-500/10 transition"
                      title="파일 삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {menuMediaId === item.id && (
                      <div className="absolute right-0 top-9 z-30 w-44 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl py-1">
                        {playlists.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-zinc-500">플레이리스트 없음</div>
                        ) : (
                          playlists.map((pl) => (
                            <button
                              key={pl.id}
                              onClick={() => {
                                onAddPlaylist(pl.id, item.id);
                                setMenuMediaId(null);
                              }}
                              className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-violet-500/20 truncate"
                            >
                              {pl.name}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty Folder State */}
      {data && data.subfolders.length === 0 && data.items.length === 0 && (
        <div className="text-center py-6 text-xs text-zinc-500">
          이 폴더는 비어 있습니다. 위 영역에 파일을 끌어다 놓거나 &quot;새 폴더&quot;를 만들어 정리해 보세요.
        </div>
      )}
    </section>
  );
}
