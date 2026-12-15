import { useEffect, useRef, useState } from 'react';
import { Gauge, PictureInPicture2, SkipBack, SkipForward, Subtitles, X } from 'lucide-react';
import { usePlayerStore } from '../stores/usePlayerStore';
import { api } from '../lib/api';
import { formatDuration, formatFileSize } from '../lib/types';

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface VideoPlayerModalProps {
  onProgressSaved?: () => void;
}

export function VideoPlayerModal({ onProgressSaved }: VideoPlayerModalProps) {
  const { activeVideo, videoQueue, videoQueueIndex, autoNext, toggleAutoNext, nextVideo, prevVideo, closeVideo } =
    usePlayerStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedRef = useRef(0);
  const [rate, setRate] = useState(1);
  const [subtitlesOn, setSubtitlesOn] = useState(true);
  const [resumedFrom, setResumedFrom] = useState<number | null>(null);

  useEffect(() => {
    if (!activeVideo) return;
    setRate(1);
    setSubtitlesOn(Boolean(activeVideo.subtitle_path));
    setResumedFrom(activeVideo.last_position_sec > 5 ? activeVideo.last_position_sec : null);
    lastSavedRef.current = activeVideo.last_position_sec || 0;
  }, [activeVideo]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!activeVideo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const video = videoRef.current;
      if (!video) return;
      if (e.key === 'Escape') {
        closeVideo();
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault();
          if (video.paused) video.play().catch(() => {});
          else video.pause();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          video.currentTime = Math.max(0, video.currentTime - 5);
          break;
        case 'ArrowRight':
          e.preventDefault();
          video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
          break;
        case 'ArrowUp':
          e.preventDefault();
          video.volume = Math.min(1, video.volume + 0.1);
          break;
        case 'ArrowDown':
          e.preventDefault();
          video.volume = Math.max(0, video.volume - 0.1);
          break;
        case 'm':
        case 'M':
          video.muted = !video.muted;
          break;
        case 'f':
        case 'F':
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          else video.requestFullscreen().catch(() => {});
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeVideo, closeVideo]);

  // Toggle subtitle track
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks || video.textTracks.length === 0) return;
    video.textTracks[0].mode = subtitlesOn ? 'showing' : 'hidden';
  }, [subtitlesOn]);

  if (!activeVideo) return null;

  const handleClose = () => {
    const t = videoRef.current?.currentTime ?? 0;
    if (t > 1) {
      api
        .saveProgress(activeVideo.id, t)
        .then(() => onProgressSaved?.())
        .catch(() => {});
    }
    closeVideo();
  };

  const cycleRate = () => {
    const nextIdx = (PLAYBACK_RATES.indexOf(rate) + 1) % PLAYBACK_RATES.length;
    const next = PLAYBACK_RATES[nextIdx];
    setRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const togglePiP = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      }
    } catch {
      // ignore PiP errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col">
      {/* Header Bar */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800/80 bg-zinc-950/90">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-zinc-100 truncate">{activeVideo.title}</h2>
          <p className="text-xs text-zinc-400 truncate">
            {activeVideo.file_name} · {formatFileSize(activeVideo.file_size)}
            {resumedFrom ? ` · ${formatDuration(resumedFrom)}부터 이어보기` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {videoQueue.length > 1 && (
            <div className="flex items-center gap-1 mr-1 px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-800">
              <button
                onClick={prevVideo}
                disabled={videoQueueIndex <= 0}
                className="p-1 text-zinc-300 hover:text-white disabled:opacity-30 transition"
                title="이전 영상"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] text-zinc-400 tabular-nums px-1">
                {videoQueueIndex + 1} / {videoQueue.length}
              </span>
              <button
                onClick={nextVideo}
                disabled={videoQueueIndex >= videoQueue.length - 1}
                className="p-1 text-zinc-300 hover:text-white disabled:opacity-30 transition"
                title="다음 영상"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            onClick={toggleAutoNext}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              autoNext
                ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                : 'bg-zinc-800 text-zinc-400 border-zinc-700/60 hover:text-zinc-200'
            }`}
            title="영상이 끝나면 자동으로 다음 영상 재생"
          >
            자동 넘기기 {autoNext ? 'ON' : 'OFF'}
          </button>

          <button
            onClick={cycleRate}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition"
            title="재생 속도 변경"
          >
            <Gauge className="w-3.5 h-3.5 text-violet-400" />
            <span>{rate}x</span>
          </button>

          {activeVideo.subtitle_path && (
            <button
              onClick={() => setSubtitlesOn((s) => !s)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                subtitlesOn
                  ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                  : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
              title="자막 토글"
            >
              <Subtitles className="w-3.5 h-3.5" />
              <span>자막</span>
            </button>
          )}

          <button
            onClick={togglePiP}
            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition"
            title="PIP 모드"
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>

          <button
            onClick={handleClose}
            className="p-2 rounded-lg bg-zinc-800 hover:bg-red-500/20 hover:text-red-300 text-zinc-300 transition"
            title="닫기 (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Video Stage */}
      <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
        <video
          ref={videoRef}
          src={api.getStreamUrl(activeVideo.id)}
          controls
          autoPlay
          playsInline
          className="max-w-full max-h-full rounded-xl shadow-2xl bg-black outline-none"
          onLoadedMetadata={(e) => {
            if (activeVideo.last_position_sec > 5 && activeVideo.last_position_sec < e.currentTarget.duration - 5) {
              e.currentTarget.currentTime = activeVideo.last_position_sec;
            }
            if (e.currentTarget.textTracks.length > 0) {
              e.currentTarget.textTracks[0].mode = subtitlesOn ? 'showing' : 'hidden';
            }
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            if (Math.abs(t - lastSavedRef.current) >= 5) {
              lastSavedRef.current = t;
              api.saveProgress(activeVideo.id, t).catch(() => {});
            }
          }}
          onEnded={() => {
            if (autoNext && videoQueue.length > 1 && videoQueueIndex < videoQueue.length - 1) {
              nextVideo();
            }
          }}
        >
          {activeVideo.subtitle_path && (
            <track
              label="자막"
              kind="subtitles"
              srcLang="ko"
              src={api.getSubtitleUrl(activeVideo.id)}
              default
            />
          )}
        </video>
      </div>

      {/* Shortcuts Hint */}
      <div className="px-5 py-2 text-center text-[11px] text-zinc-500 border-t border-zinc-900 bg-zinc-950/80">
        단축키: <span className="text-zinc-300">Space</span> 재생/일시정지 ·{' '}
        <span className="text-zinc-300">←/→</span> 5초 이동 · <span className="text-zinc-300">↑/↓</span> 볼륨 ·{' '}
        <span className="text-zinc-300">F</span> 전체화면 · <span className="text-zinc-300">M</span> 음소거 ·{' '}
        <span className="text-zinc-300">Esc</span> 닫기
      </div>
    </div>
  );
}
