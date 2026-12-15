import { useEffect, useRef, useState } from 'react';
import {
  ListMusic,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePlayerStore } from '../stores/usePlayerStore';
import { api } from '../lib/api';
import { formatDuration } from '../lib/types';

export function AudioPlayerBar() {
  const {
    currentAudio,
    queue,
    queueIndex,
    isPlaying,
    shuffle,
    repeat,
    autoNext,
    volume,
    muted,
    queueOpen,
    setIsPlaying,
    togglePlay,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    toggleAutoNext,
    setVolume,
    toggleMute,
    toggleQueueOpen,
    playAudio,
    removeFromQueue,
  } = usePlayerStore();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const lastSavedRef = useRef(0);

  // Sync audio element source when track changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentAudio) return;

    audio.src = api.getStreamUrl(currentAudio.id);
    audio.load();
    setCurrentTime(0);
    setDuration(currentAudio.duration_sec || 0);
    lastSavedRef.current = 0;

    if (isPlaying) {
      audio.play().catch(() => setIsPlaying(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentAudio?.id]);

  // Sync play/pause
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentAudio) return;
    if (isPlaying) {
      audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, [isPlaying, currentAudio, setIsPlaying]);

  // Sync volume & mute
  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = muted ? 0 : volume;
  }, [volume, muted]);

  // Media Session API (OS media keys)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentAudio) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentAudio.title,
      artist: currentAudio.artist || '알 수 없는 아티스트',
      album: currentAudio.album || 'WaveDeck',
      artwork: currentAudio.thumbnail_path
        ? [{ src: api.getThumbnailUrl(currentAudio.id), sizes: '512x512', type: 'image/jpeg' }]
        : [],
    });
    navigator.mediaSession.setActionHandler('play', () => setIsPlaying(true));
    navigator.mediaSession.setActionHandler('pause', () => setIsPlaying(false));
    navigator.mediaSession.setActionHandler('previoustrack', prevTrack);
    navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
  }, [currentAudio, setIsPlaying, prevTrack, nextTrack]);

  if (!currentAudio) return null;

  const progressPct = duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0;

  return (
    <>
      <audio
        ref={audioRef}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || currentAudio.duration_sec || 0)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          if (Math.abs(t - lastSavedRef.current) >= 5) {
            lastSavedRef.current = t;
            api.saveProgress(currentAudio.id, t).catch(() => {});
          }
        }}
        onEnded={() => {
          if (repeat === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
          } else if (autoNext) {
            nextTrack();
          } else {
            setIsPlaying(false);
          }
        }}
      />

      {/* Queue Drawer */}
      {queueOpen && (
        <div className="fixed bottom-24 right-4 z-40 w-80 max-h-[60vh] flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/95 backdrop-blur-xl shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ListMusic className="w-4 h-4 text-violet-400" />
              <span>재생 대기열 ({queue.length})</span>
            </div>
            <button
              onClick={toggleQueueOpen}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-y-auto divide-y divide-zinc-800/60">
            {queue.map((item, idx) => {
              const active = idx === queueIndex;
              return (
                <div
                  key={`${item.id}-${idx}`}
                  className={`flex items-center gap-3 px-3 py-2.5 text-sm cursor-pointer transition ${
                    active ? 'bg-violet-500/15 text-violet-200' : 'hover:bg-zinc-800/60 text-zinc-300'
                  }`}
                  onClick={() => playAudio(item, queue)}
                >
                  <span className="w-5 text-xs text-zinc-500 text-center">{idx + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{item.title}</div>
                    <div className="truncate text-xs text-zinc-400">{item.artist || item.file_name}</div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFromQueue(idx);
                    }}
                    className="p-1 rounded text-zinc-500 hover:text-red-400"
                    title="대기열에서 제거"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Mini Player Bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 h-20 border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-xl px-4 flex items-center gap-4">
        {/* Track Info */}
        <div className="flex items-center gap-3 w-64 min-w-0">
          <div className="w-12 h-12 rounded-lg bg-zinc-800 overflow-hidden flex items-center justify-center shrink-0 border border-zinc-700/60">
            {currentAudio.thumbnail_path ? (
              <img
                src={api.getThumbnailUrl(currentAudio.id)}
                alt={currentAudio.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <Music className="w-5 h-5 text-violet-400" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-100 truncate">{currentAudio.title}</div>
            <div className="text-xs text-zinc-400 truncate">
              {currentAudio.artist || currentAudio.album || currentAudio.file_name}
            </div>
          </div>
        </div>

        {/* Center Controls & Seek */}
        <div className="flex-1 flex flex-col items-center max-w-2xl mx-auto">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleShuffle}
              className={`p-1.5 rounded-lg transition ${
                shuffle ? 'text-violet-400 bg-violet-500/15' : 'text-zinc-400 hover:text-zinc-100'
              }`}
              title="셔플"
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                if (audioRef.current && audioRef.current.currentTime > 3) {
                  audioRef.current.currentTime = 0;
                } else {
                  prevTrack();
                }
              }}
              className="p-1.5 text-zinc-300 hover:text-white transition"
              title="이전 곡"
            >
              <SkipBack className="w-5 h-5" />
            </button>
            <button
              onClick={togglePlay}
              className="w-9 h-9 rounded-full bg-violet-500 hover:bg-violet-400 text-white flex items-center justify-center shadow-lg shadow-violet-500/30 transition active:scale-95"
              title={isPlaying ? '일시정지' : '재생'}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <button
              onClick={nextTrack}
              className="p-1.5 text-zinc-300 hover:text-white transition"
              title="다음 곡"
            >
              <SkipForward className="w-5 h-5" />
            </button>
            <button
              onClick={cycleRepeat}
              className={`p-1.5 rounded-lg transition ${
                repeat !== 'off' ? 'text-violet-400 bg-violet-500/15' : 'text-zinc-400 hover:text-zinc-100'
              }`}
              title={`반복: ${repeat === 'off' ? '끄기' : repeat === 'all' ? '전체' : '한 곡'}`}
            >
              {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          <div className="w-full flex items-center gap-2.5 mt-1">
            <span className="text-[11px] text-zinc-400 tabular-nums w-10 text-right">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={(e) => {
                const val = Number(e.target.value);
                setCurrentTime(val);
                if (audioRef.current) audioRef.current.currentTime = val;
              }}
              className="media-slider flex-1"
              style={{
                background: `linear-gradient(to right, #8b5cf6 ${progressPct}%, #27272a ${progressPct}%)`,
              }}
            />
            <span className="text-[11px] text-zinc-400 tabular-nums w-10">
              {formatDuration(duration)}
            </span>
          </div>
        </div>

        {/* Right Volume & Queue */}
        <div className="hidden sm:flex items-center gap-2.5 w-64 justify-end">
          <button
            onClick={toggleAutoNext}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition shrink-0 ${
              autoNext
                ? 'bg-violet-500/15 text-violet-300 border-violet-500/40'
                : 'bg-zinc-900 text-zinc-500 border-zinc-800 hover:text-zinc-300'
            }`}
            title="곡이 끝나면 자동으로 다음 곡 재생"
          >
            자동 넘기기 {autoNext ? 'ON' : 'OFF'}
          </button>
          <button
            onClick={toggleMute}
            className="p-1.5 text-zinc-400 hover:text-zinc-100 transition"
            title={muted ? '음소거 해제' : '음소거'}
          >
            {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="media-slider w-20"
            style={{
              background: `linear-gradient(to right, #a78bfa ${(muted ? 0 : volume) * 100}%, #27272a ${
                (muted ? 0 : volume) * 100
              }%)`,
            }}
          />
          <button
            onClick={toggleQueueOpen}
            className={`p-2 rounded-lg transition ${
              queueOpen ? 'text-violet-400 bg-violet-500/15' : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
            }`}
            title="재생 대기열"
          >
            <ListMusic className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );
}
