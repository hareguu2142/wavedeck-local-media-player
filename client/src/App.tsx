import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Disc3,
  Film,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Home,
  ListMusic,
  ListPlus,
  Music,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Subtitles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from './lib/api';
import {
  formatDuration,
  formatFileSize,
  formatUploadedAt,
  type FolderItem,
  type MediaItem,
  type PlaylistItem,
} from './lib/types';
import { usePlayerStore } from './stores/usePlayerStore';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { FolderBrowserModal } from './components/FolderBrowserModal';
import { UploadWorkspace } from './components/UploadWorkspace';

type Tab = 'home' | 'uploads' | 'music' | 'videos' | 'playlists' | 'folders';

export default function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'title' | 'artist'>('recent');

  const [allMedia, setAllMedia] = useState<MediaItem[]>([]);
  const [resumeItems, setResumeItems] = useState<MediaItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistItem | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<MediaItem[]>([]);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const [scanning, setScanning] = useState(false);
  const [scanToast, setScanToast] = useState<string | null>(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [playlistMenuMediaId, setPlaylistMenuMediaId] = useState<string | null>(null);
  const [draggingPlIndex, setDraggingPlIndex] = useState<number | null>(null);
  const [dragOverPlIndex, setDragOverPlIndex] = useState<number | null>(null);

  // Rename & Delete Modals
  const [renameTarget, setRenameTarget] = useState<MediaItem | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Internal Upload Folder & Global Drag-and-Drop state
  const [uploadSubdir, setUploadSubdir] = useState('');
  const [uploadRefreshSignal, setUploadRefreshSignal] = useState(0);
  const [globalDragging, setGlobalDragging] = useState(false);
  const [globalUploading, setGlobalUploading] = useState(false);
  const [globalUploadPct, setGlobalUploadPct] = useState(0);

  const { currentAudio, isPlaying, playAudio, addToQueue, openVideo } = usePlayerStore();

  const loadData = useCallback(async () => {
    try {
      const [mediaRes, resumeRes, folderRes, plRes] = await Promise.all([
        api.getMedia({ sort }),
        api.getMedia({ resume: true }),
        api.getFolders(),
        api.getPlaylists(),
      ]);
      setAllMedia(mediaRes.items);
      setResumeItems(resumeRes.items);
      setFolders(folderRes.folders);
      setPlaylists(plRes.playlists);
    } catch {
      // ignore transient errors
    }
  }, [sort]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedPlaylist) {
      setPlaylistTracks([]);
      return;
    }
    api
      .getPlaylistItems(selectedPlaylist.id)
      .then((res) => setPlaylistTracks(res.items))
      .catch(() => {});
  }, [selectedPlaylist]);

  const showToast = useCallback((msg: string) => {
    setScanToast(msg);
    setTimeout(() => setScanToast(null), 3500);
  }, []);

  // Global drag-and-drop onto any tab
  useEffect(() => {
    let dragCounter = 0;
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragCounter++;
      setGlobalDragging(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setGlobalDragging(false);
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDrop = async (e: DragEvent) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      dragCounter = 0;
      setGlobalDragging(false);

      const files = Array.from(e.dataTransfer.files);
      setGlobalUploading(true);
      setGlobalUploadPct(0);
      try {
        const res = await api.uploadFiles(files, uploadSubdir, setGlobalUploadPct);
        await loadData();
        setUploadRefreshSignal((n) => n + 1);
        setTab('uploads');
        if (res.uploaded.length > 0) {
          showToast(`${res.uploaded.length}개 파일이 업로드되었습니다.`);
        } else {
          showToast('지원되는 음악·영상·자막 파일이 아닙니다.');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '업로드에 실패했습니다.');
      } finally {
        setGlobalUploading(false);
        setGlobalUploadPct(0);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [uploadSubdir, loadData, showToast]);

  const handleRescan = async () => {
    setScanning(true);
    try {
      const res = await api.scanLibrary();
      await loadData();
      showToast(`스캔 완료: 총 ${res.total}개 (추가 ${res.added}, 갱신 ${res.updated}, 제거 ${res.removed})`);
    } catch {
      showToast('라이브러리 스캔 중 오류가 발생했습니다.');
    } finally {
      setScanning(false);
    }
  };

  const handleDeleteFolder = async (id: string) => {
    await api.deleteFolder(id);
    await loadData();
    showToast('폴더가 목록에서 제거되었습니다.');
  };

  const handleCreatePlaylist = async () => {
    const name = newPlaylistName.trim();
    if (!name) return;
    await api.createPlaylist(name);
    setNewPlaylistName('');
    await loadData();
    showToast(`플레이리스트 "${name}" 생성됨`);
  };

  const handleAddToPlaylist = async (playlistId: string, mediaId: string) => {
    await api.addToPlaylist(playlistId, mediaId);
    setPlaylistMenuMediaId(null);
    await loadData();
    if (selectedPlaylist?.id === playlistId) {
      const res = await api.getPlaylistItems(playlistId);
      setPlaylistTracks(res.items);
    }
    showToast('플레이리스트에 추가되었습니다.');
  };

  const handleReorderPlaylist = async (fromIdx: number, toIdx: number) => {
    if (!selectedPlaylist || fromIdx === toIdx || toIdx < 0 || toIdx >= playlistTracks.length) return;
    const next = [...playlistTracks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setPlaylistTracks(next);
    try {
      await api.reorderPlaylistItems(
        selectedPlaylist.id,
        next.map((item) => item.id)
      );
    } catch {
      showToast('순서 저장에 실패했습니다.');
    }
  };

  const openRenameModal = (item: MediaItem) => {
    setPlaylistMenuMediaId(null);
    setRenameTarget(item);
    setRenameInput(item.title);
  };

  const handleConfirmRename = async () => {
    if (!renameTarget || !renameInput.trim()) return;
    setRenaming(true);
    try {
      await api.renameMedia(renameTarget.id, renameInput.trim());
      setRenameTarget(null);
      setRenameInput('');
      await loadData();
      setUploadRefreshSignal((n) => n + 1);
      if (selectedPlaylist) {
        const res = await api.getPlaylistItems(selectedPlaylist.id);
        setPlaylistTracks(res.items);
      }
      showToast('파일 이름이 수정되었습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '파일 이름 수정에 실패했습니다.');
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteMedia(deleteTarget.id);
      setDeleteTarget(null);
      await loadData();
      setUploadRefreshSignal((n) => n + 1);
      if (selectedPlaylist) {
        const res = await api.getPlaylistItems(selectedPlaylist.id);
        setPlaylistTracks(res.items);
      }
      showToast('파일이 삭제되었습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '파일 삭제에 실패했습니다.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredMedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allMedia;
    return allMedia.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.artist.toLowerCase().includes(q) ||
        m.album.toLowerCase().includes(q) ||
        m.file_name.toLowerCase().includes(q)
    );
  }, [allMedia, search]);

  const audioItems = useMemo(() => filteredMedia.filter((m) => m.type === 'audio'), [filteredMedia]);
  const videoItems = useMemo(() => filteredMedia.filter((m) => m.type === 'video'), [filteredMedia]);

  const totalAudioCount = useMemo(() => allMedia.filter((m) => m.type === 'audio').length, [allMedia]);
  const totalVideoCount = useMemo(() => allMedia.filter((m) => m.type === 'video').length, [allMedia]);

  const handlePlayItem = (item: MediaItem, contextList?: MediaItem[]) => {
    if (item.type === 'audio') {
      playAudio(item, contextList ?? audioItems);
    } else {
      openVideo(item, contextList ?? videoItems);
    }
  };

  const navItems: Array<{ id: Tab; label: string; icon: typeof Home; badge?: number }> = [
    { id: 'home', label: '홈', icon: Home },
    { id: 'uploads', label: '내 업로드', icon: Upload },
    { id: 'music', label: '음악', icon: Music, badge: totalAudioCount },
    { id: 'videos', label: '영상', icon: Film, badge: totalVideoCount },
    { id: 'playlists', label: '플레이리스트', icon: ListMusic, badge: playlists.length },
    { id: 'folders', label: '외부 폴더', icon: FolderOpen, badge: folders.length },
  ];

  return (
    <div className="min-h-screen flex bg-zinc-950 text-zinc-100">
      {/* Sidebar */}
      <aside className="w-68 shrink-0 border-r border-zinc-800/80 bg-zinc-950/90 flex flex-col justify-between p-5 sticky top-0 h-screen">
        <div>
          <div className="flex items-center gap-3 px-2 py-2 mb-7">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-violet-500/25">
              <Disc3 className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="font-bold tracking-tight text-lg leading-none">WaveDeck</div>
              <div className="text-xs text-zinc-500 mt-1">로컬 미디어 플레이어</div>
            </div>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-base font-medium transition ${
                    active
                      ? 'bg-violet-500/15 text-violet-300 border border-violet-500/25'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-5 h-5" />
                    {item.label}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Quick Actions */}
        <div className={`space-y-2.5 ${currentAudio ? 'pb-24' : ''}`}>
          <button
            onClick={() => setFolderModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold shadow-lg shadow-violet-600/20 transition"
          >
            <FolderPlus className="w-5 h-5" />
            <span>폴더 추가</span>
          </button>
          <button
            onClick={handleRescan}
            disabled={scanning}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-sm font-medium transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin text-violet-400' : ''}`} />
            <span>{scanning ? '스캔 중...' : '라이브러리 재스캔'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className={`flex-1 min-w-0 flex flex-col ${currentAudio ? 'pb-28' : 'pb-12'}`}>
        {/* Top Bar */}
        <header className="sticky top-0 z-20 backdrop-blur-xl bg-zinc-950/80 border-b border-zinc-800/70 px-7 py-4 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-lg">
            <Search className="w-5 h-5 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="제목, 아티스트, 앨범, 파일명 검색..."
              className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-violet-500/70 transition"
            />
          </div>

          {(tab === 'music' || tab === 'videos') && (
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as 'recent' | 'title' | 'artist')}
              className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-300 focus:outline-none focus:border-violet-500"
            >
              <option value="recent">최근 추가순</option>
              <option value="title">제목순</option>
              {tab === 'music' && <option value="artist">아티스트순</option>}
            </select>
          )}
        </header>

        {/* Toast */}
        {scanToast && (
          <div className="fixed top-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-zinc-900 border border-violet-500/40 text-sm text-violet-200 shadow-xl">
            {scanToast}
          </div>
        )}

        <div className="p-7 max-w-[1600px] w-full mx-auto space-y-8">
          {/* Empty State Onboarding */}
          {allMedia.length === 0 && tab === 'home' && (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center">
                <Upload className="w-7 h-7 text-violet-400" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">음악·영상 파일을 끌어다 놓거나 폴더를 연결해 보세요</h2>
                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                  웹앱 내부의 <strong>내 업로드</strong> 폴더에 새 폴더를 만들고 파일을 드래그 앤 드롭으로 올리거나,
                  PC의 기존 미디어 폴더를 바로 연결할 수 있습니다.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => setTab('uploads')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition"
                >
                  <Upload className="w-4 h-4" />
                  <span>내 업로드 폴더 열기</span>
                </button>
                <button
                  onClick={() => setFolderModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-semibold transition"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>PC 폴더 연결하기</span>
                </button>
              </div>
            </div>
          )}

          {/* UPLOADS TAB */}
          {tab === 'uploads' && (
            <UploadWorkspace
              currentSubdir={uploadSubdir}
              onChangeSubdir={setUploadSubdir}
              refreshSignal={uploadRefreshSignal}
              playlists={playlists}
              onAddPlaylist={handleAddToPlaylist}
              onRequestRename={openRenameModal}
              onRequestDelete={setDeleteTarget}
              onLibraryChanged={loadData}
              onToast={showToast}
            />
          )}

          {/* HOME TAB */}
          {tab === 'home' && allMedia.length > 0 && (
            <>
              {resumeItems.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2 text-base font-semibold">
                    <Clock className="w-4 h-4 text-violet-400" />
                    <h2>이어보기 / 최근 재생</h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {resumeItems.slice(0, 4).map((item) => (
                      <MediaCard
                        key={item.id}
                        item={item}
                        playlists={playlists}
                        menuOpen={playlistMenuMediaId === item.id}
                        onToggleMenu={() => setPlaylistMenuMediaId(playlistMenuMediaId === item.id ? null : item.id)}
                        onAddPlaylist={handleAddToPlaylist}
                        onRename={() => openRenameModal(item)}
                        onDelete={() => setDeleteTarget(item)}
                        onClick={() => handlePlayItem(item)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {videoItems.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold flex items-center gap-2">
                      <Film className="w-4 h-4 text-violet-400" /> 최근 영상
                    </h2>
                    <button onClick={() => setTab('videos')} className="text-xs text-violet-400 hover:underline">
                      전체 보기
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {videoItems.slice(0, 4).map((item) => (
                      <MediaCard
                        key={item.id}
                        item={item}
                        playlists={playlists}
                        menuOpen={playlistMenuMediaId === item.id}
                        onToggleMenu={() => setPlaylistMenuMediaId(playlistMenuMediaId === item.id ? null : item.id)}
                        onAddPlaylist={handleAddToPlaylist}
                        onRename={() => openRenameModal(item)}
                        onDelete={() => setDeleteTarget(item)}
                        onClick={() => openVideo(item, videoItems)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {audioItems.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold flex items-center gap-2">
                      <Music className="w-4 h-4 text-violet-400" /> 최근 음악
                    </h2>
                    <button onClick={() => setTab('music')} className="text-xs text-violet-400 hover:underline">
                      전체 보기
                    </button>
                  </div>
                  <AudioTrackTable
                    items={audioItems.slice(0, 8)}
                    currentAudioId={currentAudio?.id}
                    isPlaying={isPlaying}
                    playlists={playlists}
                    playlistMenuMediaId={playlistMenuMediaId}
                    setPlaylistMenuMediaId={setPlaylistMenuMediaId}
                    onPlay={(item) => playAudio(item, audioItems)}
                    onAddQueue={addToQueue}
                    onAddPlaylist={handleAddToPlaylist}
                    onRename={openRenameModal}
                    onDelete={setDeleteTarget}
                  />
                </section>
              )}
            </>
          )}

          {/* MUSIC TAB */}
          {tab === 'music' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold">음악 라이브러리 ({audioItems.length})</h1>
                {audioItems.length > 0 && (
                  <button
                    onClick={() => playAudio(audioItems[0], audioItems)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>전체 재생</span>
                  </button>
                )}
              </div>
              {audioItems.length === 0 ? (
                <p className="text-sm text-zinc-500 py-10 text-center">표시할 음악 파일이 없습니다.</p>
              ) : (
                <AudioTrackTable
                  items={audioItems}
                  currentAudioId={currentAudio?.id}
                  isPlaying={isPlaying}
                  playlists={playlists}
                  playlistMenuMediaId={playlistMenuMediaId}
                  setPlaylistMenuMediaId={setPlaylistMenuMediaId}
                  onPlay={(item) => playAudio(item, audioItems)}
                  onAddQueue={addToQueue}
                  onAddPlaylist={handleAddToPlaylist}
                  onRename={openRenameModal}
                  onDelete={setDeleteTarget}
                />
              )}
            </section>
          )}

          {/* VIDEOS TAB */}
          {tab === 'videos' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold">영상 라이브러리 ({videoItems.length})</h1>
                {videoItems.length > 0 && (
                  <button
                    onClick={() => openVideo(videoItems[0], videoItems)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>연속 재생</span>
                  </button>
                )}
              </div>
              {videoItems.length === 0 ? (
                <p className="text-sm text-zinc-500 py-10 text-center">표시할 영상 파일이 없습니다.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {videoItems.map((item) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      playlists={playlists}
                      menuOpen={playlistMenuMediaId === item.id}
                      onToggleMenu={() => setPlaylistMenuMediaId(playlistMenuMediaId === item.id ? null : item.id)}
                      onAddPlaylist={handleAddToPlaylist}
                      onRename={() => openRenameModal(item)}
                      onDelete={() => setDeleteTarget(item)}
                      onClick={() => openVideo(item, videoItems)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* PLAYLISTS TAB */}
          {tab === 'playlists' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-bold">플레이리스트</h1>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreatePlaylist();
                    }}
                    placeholder="새 플레이리스트 이름"
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                  />
                  <button
                    onClick={handleCreatePlaylist}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>만들기</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="space-y-2">
                  {playlists.length === 0 ? (
                    <p className="text-sm text-zinc-500 py-6">아직 생성된 플레이리스트가 없습니다.</p>
                  ) : (
                    playlists.map((pl) => (
                      <div
                        key={pl.id}
                        onClick={() => setSelectedPlaylist(pl)}
                        className={`flex items-center justify-between px-4 py-3 rounded-xl border cursor-pointer transition ${
                          selectedPlaylist?.id === pl.id
                            ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                            : 'bg-zinc-900/60 border-zinc-800/80 hover:bg-zinc-900 text-zinc-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{pl.name}</div>
                          <div className="text-xs text-zinc-400">{pl.item_count}개 항목</div>
                        </div>
                        <button
                          onClick={async (e) => {
                            e.stopPropagation();
                            await api.deletePlaylist(pl.id);
                            if (selectedPlaylist?.id === pl.id) setSelectedPlaylist(null);
                            await loadData();
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-zinc-800"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="md:col-span-2">
                  {selectedPlaylist ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-lg font-semibold">{selectedPlaylist.name}</h2>
                        <div className="flex items-center gap-2">
                          {playlistTracks.some((t) => t.type === 'video') && (
                            <button
                              onClick={() => {
                                const videos = playlistTracks.filter((t) => t.type === 'video');
                                if (videos.length) openVideo(videos[0], videos);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-semibold text-white transition"
                            >
                              <Film className="w-3.5 h-3.5" />
                              <span>영상 연속 재생</span>
                            </button>
                          )}
                          {playlistTracks.some((t) => t.type === 'audio') && (
                            <button
                              onClick={() => {
                                const audios = playlistTracks.filter((t) => t.type === 'audio');
                                if (audios.length) playAudio(audios[0], audios);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition"
                            >
                              <Music className="w-3.5 h-3.5" />
                              <span>음악 재생</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {playlistTracks.length === 0 ? (
                        <p className="text-sm text-zinc-500 py-8 text-center rounded-xl border border-zinc-800/80 bg-zinc-900/30">
                          음악·영상·내 업로드 탭에서 원하는 항목의 &quot;+&quot; 버튼을 눌러 이 플레이리스트에 추가해 보세요.
                        </p>
                      ) : (
                        <div className="rounded-xl border border-zinc-800/80 divide-y divide-zinc-800/60 overflow-hidden bg-zinc-900/40">
                          {playlistTracks.map((item, idx) => (
                            <div
                              key={item.id}
                              draggable
                              onDragStart={(e) => {
                                e.stopPropagation();
                                setDraggingPlIndex(idx);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragOver={(e) => {
                                if (draggingPlIndex === null) return;
                                e.preventDefault();
                                e.stopPropagation();
                                setDragOverPlIndex(idx);
                              }}
                              onDrop={(e) => {
                                if (draggingPlIndex === null) return;
                                e.preventDefault();
                                e.stopPropagation();
                                handleReorderPlaylist(draggingPlIndex, idx);
                                setDraggingPlIndex(null);
                                setDragOverPlIndex(null);
                              }}
                              onDragEnd={() => {
                                setDraggingPlIndex(null);
                                setDragOverPlIndex(null);
                              }}
                              onClick={() => handlePlayItem(item, playlistTracks)}
                              className={`flex items-center justify-between gap-3 px-3 py-3 hover:bg-zinc-800/50 cursor-pointer transition ${
                                draggingPlIndex === idx ? 'opacity-40' : ''
                              } ${
                                dragOverPlIndex === idx && draggingPlIndex !== idx
                                  ? 'border-t-2 border-t-violet-400 bg-violet-500/10'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="text-zinc-600 hover:text-zinc-300 cursor-grab active:cursor-grabbing shrink-0"
                                  title="드래그하여 순서 변경"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <GripVertical className="w-4 h-4" />
                                </span>
                                <span className="w-5 text-xs text-zinc-500 text-center tabular-nums shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="w-12 h-9 rounded-lg bg-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                                  {item.thumbnail_path ? (
                                    <img
                                      src={api.getThumbnailUrl(item.id)}
                                      alt={item.title}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : item.type === 'video' ? (
                                    <Film className="w-4 h-4 text-fuchsia-400" />
                                  ) : (
                                    <Music className="w-4 h-4 text-violet-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                                        item.type === 'video'
                                          ? 'bg-fuchsia-500/20 text-fuchsia-300'
                                          : 'bg-violet-500/20 text-violet-300'
                                      }`}
                                    >
                                      {item.type === 'video' ? '영상' : '음악'}
                                    </span>
                                    <span className="text-sm font-medium truncate">{item.title}</span>
                                  </div>
                                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                                    {item.artist || item.file_name} · {formatDuration(item.duration_sec)}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                <button
                                  disabled={idx === 0}
                                  onClick={() => handleReorderPlaylist(idx, idx - 1)}
                                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-25 transition"
                                  title="위로 이동"
                                >
                                  <ChevronUp className="w-4 h-4" />
                                </button>
                                <button
                                  disabled={idx === playlistTracks.length - 1}
                                  onClick={() => handleReorderPlaylist(idx, idx + 1)}
                                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-25 transition"
                                  title="아래로 이동"
                                >
                                  <ChevronDown className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={async () => {
                                    await api.removeFromPlaylist(selectedPlaylist.id, item.id);
                                    const res = await api.getPlaylistItems(selectedPlaylist.id);
                                    setPlaylistTracks(res.items);
                                    await loadData();
                                  }}
                                  className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
                                  title="플레이리스트에서 제거"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-10 text-center text-sm text-zinc-500">
                      왼쪽에서 플레이리스트를 선택하세요.
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* FOLDERS TAB */}
          {tab === 'folders' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold">등록된 로컬 폴더</h1>
                <button
                  onClick={() => setFolderModalOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>폴더 추가</span>
                </button>
              </div>

              {folders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-800 p-10 text-center text-sm text-zinc-500">
                  등록된 폴더가 없습니다. 상단의 &quot;폴더 추가&quot; 버튼을 눌러 음악/영상 폴더를 연결하세요.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {folders.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-4 p-4 rounded-xl border border-zinc-800 bg-zinc-900/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-violet-500/15 flex items-center justify-center shrink-0">
                          <FolderOpen className="w-5 h-5 text-violet-400" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-zinc-100 truncate">{f.name}</div>
                          <div className="text-xs text-zinc-400 truncate">{f.path}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-300">
                          {f.item_count}개 파일
                        </span>
                        <button
                          onClick={() => handleDeleteFolder(f.id)}
                          className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition"
                          title="폴더 제거"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      {/* Global Drag-and-Drop Overlay */}
      {(globalDragging || globalUploading) && (
        <div className="fixed inset-0 z-50 bg-zinc-950/85 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-md w-full rounded-3xl border-2 border-dashed border-violet-400 bg-violet-500/10 p-10 text-center space-y-3 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-violet-500/20 flex items-center justify-center">
              <Upload className="w-7 h-7 text-violet-300" />
            </div>
            {globalUploading ? (
              <>
                <div className="text-base font-semibold text-violet-200">업로드 중... ({globalUploadPct}%)</div>
                <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                  <div className="h-full bg-violet-500 transition-all" style={{ width: `${globalUploadPct}%` }} />
                </div>
              </>
            ) : (
              <>
                <div className="text-base font-semibold text-violet-200">여기에 파일을 놓아 업로드하세요</div>
                <div className="text-xs text-zinc-400">
                  저장 폴더: 내 업로드{uploadSubdir ? ` / ${uploadSubdir}` : ''}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !renaming && setRenameTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-sky-400" />
                <span>파일 이름 수정</span>
              </h3>
              <button
                onClick={() => setRenameTarget(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <p className="text-xs text-zinc-400 truncate">현재 파일: {renameTarget.file_name}</p>
              <input
                type="text"
                autoFocus
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmRename();
                  if (e.key === 'Escape') setRenameTarget(null);
                }}
                placeholder="새 파일 이름을 입력하세요 (확장자 자동 유지)"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-violet-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setRenameTarget(null)}
                disabled={renaming}
                className="px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
              >
                취소
              </button>
              <button
                onClick={handleConfirmRename}
                disabled={renaming || !renameInput.trim()}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white transition"
              >
                {renaming ? '저장 중...' : '변경 저장'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-red-300 flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-400" />
                <span>파일 삭제 확인</span>
              </h3>
              <button
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 text-sm text-zinc-300">
              <p className="font-medium text-zinc-100 break-all">&quot;{deleteTarget.file_name}&quot;</p>
              <p className="text-xs text-zinc-400">이 파일이 디스크와 라이브러리에서 영구적으로 삭제됩니다.</p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
              >
                취소
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white transition"
              >
                {deleting ? '삭제 중...' : '삭제'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals & Persistent Player */}
      <AudioPlayerBar />
      <VideoPlayerModal onProgressSaved={loadData} />
      <FolderBrowserModal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        onFolderAdded={() => {
          loadData();
          showToast('폴더가 추가되고 미디어 스캔이 완료되었습니다.');
        }}
      />
    </div>
  );
}

function MediaCard({
  item,
  playlists,
  menuOpen,
  onToggleMenu,
  onAddPlaylist,
  onRename,
  onDelete,
  onClick,
}: {
  item: MediaItem;
  playlists: PlaylistItem[];
  menuOpen: boolean;
  onToggleMenu: () => void;
  onAddPlaylist: (playlistId: string, mediaId: string) => void;
  onRename: () => void;
  onDelete: () => void;
  onClick: () => void;
}) {
  const progress =
    item.duration_sec > 0 && item.last_position_sec > 0
      ? Math.min((item.last_position_sec / item.duration_sec) * 100, 100)
      : 0;

  return (
    <div
      onClick={onClick}
      className="group relative rounded-2xl border border-zinc-800/80 bg-zinc-900/50 hover:bg-zinc-900 hover:border-violet-500/40 cursor-pointer transition"
    >
      <div className="relative aspect-video bg-zinc-950 rounded-t-2xl flex items-center justify-center overflow-hidden">
        {item.thumbnail_path ? (
          <img
            src={api.getThumbnailUrl(item.id)}
            alt={item.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
          />
        ) : item.type === 'video' ? (
          <Film className="w-10 h-10 text-zinc-700" />
        ) : (
          <Music className="w-10 h-10 text-zinc-700" />
        )}

        <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-violet-500 text-white flex items-center justify-center shadow-xl">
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

        {progress > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-1 bg-zinc-800">
            <div className="h-full bg-violet-500" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      <div className="p-3.5 flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="font-medium text-sm text-zinc-100 truncate">{item.title}</div>
          <div className="text-xs text-zinc-400 truncate">
            {item.type === 'audio' ? item.artist || item.file_name : formatFileSize(item.file_size)}
            {item.created_at ? ` · ${formatUploadedAt(item.created_at)}` : ''}
          </div>
        </div>
        <div className="flex items-center gap-0.5 relative shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={onToggleMenu}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-violet-300 hover:bg-zinc-800 transition"
            title="플레이리스트에 추가"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            onClick={onRename}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-sky-300 hover:bg-zinc-800 transition"
            title="파일 이름 수정"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
            title="파일 삭제"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 bottom-9 z-30 w-44 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl py-1">
              {playlists.length === 0 ? (
                <div className="px-3 py-2 text-xs text-zinc-500">플레이리스트 없음</div>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => onAddPlaylist(pl.id, item.id)}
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
  );
}

function AudioTrackTable({
  items,
  currentAudioId,
  isPlaying,
  playlists,
  playlistMenuMediaId,
  setPlaylistMenuMediaId,
  onPlay,
  onAddQueue,
  onAddPlaylist,
  onRename,
  onDelete,
}: {
  items: MediaItem[];
  currentAudioId?: string;
  isPlaying: boolean;
  playlists: PlaylistItem[];
  playlistMenuMediaId: string | null;
  setPlaylistMenuMediaId: (id: string | null) => void;
  onPlay: (item: MediaItem) => void;
  onAddQueue: (item: MediaItem) => void;
  onAddPlaylist: (playlistId: string, mediaId: string) => void;
  onRename: (item: MediaItem) => void;
  onDelete: (item: MediaItem) => void;
}) {
  return (
    <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 overflow-visible">
      <div className="divide-y divide-zinc-800/60">
        {items.map((item, idx) => {
          const active = item.id === currentAudioId;
          return (
              <div
                key={item.id}
                onClick={() => onPlay(item)}
                className={`group flex items-center gap-4 px-5 py-3.5 cursor-pointer transition ${
                  active ? 'bg-violet-500/15' : 'hover:bg-zinc-800/50'
                }`}
              >
                <span className="w-7 text-sm text-zinc-500 text-center tabular-nums">
                  {active && isPlaying ? '▶' : idx + 1}
                </span>
                <div className="w-12 h-12 rounded-xl bg-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                  {item.thumbnail_path ? (
                    <img src={api.getThumbnailUrl(item.id)} alt={item.title} className="w-full h-full object-cover" />
                  ) : (
                    <Music className="w-5 h-5 text-zinc-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className={`text-base font-medium truncate ${active ? 'text-violet-300' : 'text-zinc-100'}`}>
                    {item.title}
                  </div>
                  <div className="text-sm text-zinc-400 truncate">
                    {item.artist || '알 수 없는 아티스트'}
                    {item.album ? ` · ${item.album}` : ''}
                  </div>
                </div>
                <div className="hidden lg:block text-xs text-zinc-500 tabular-nums shrink-0">
                  {formatUploadedAt(item.created_at)}
                </div>
                <div className="hidden md:block text-sm text-zinc-500 tabular-nums w-16 text-right">
                  {formatDuration(item.duration_sec)}
                </div>
                <div className="flex items-center gap-1 relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => onAddQueue(item)}
                    className="p-2 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 transition"
                    title="대기열에 추가"
                  >
                    <ListPlus className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setPlaylistMenuMediaId(playlistMenuMediaId === item.id ? null : item.id)}
                    className="p-2 rounded-lg text-zinc-500 hover:text-violet-300 hover:bg-zinc-800 transition"
                    title="플레이리스트에 추가"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onRename(item)}
                    className="p-2 rounded-lg text-zinc-500 hover:text-sky-300 hover:bg-zinc-800 transition"
                    title="파일 이름 수정"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDelete(item)}
                    className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
                    title="파일 삭제"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  {playlistMenuMediaId === item.id && (
                    <div className="absolute right-0 top-10 z-30 w-44 rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl py-1">
                      {playlists.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-zinc-500">플레이리스트 없음</div>
                      ) : (
                        playlists.map((pl) => (
                          <button
                            key={pl.id}
                            onClick={() => onAddPlaylist(pl.id, item.id)}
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
  );
}
