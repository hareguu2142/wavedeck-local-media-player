import { create } from 'zustand';
import type { MediaItem } from '../lib/types';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerState {
  // Audio state
  currentAudio: MediaItem | null;
  queue: MediaItem[];
  queueIndex: number;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  autoNext: boolean;
  volume: number;
  muted: boolean;
  queueOpen: boolean;

  // Video state
  activeVideo: MediaItem | null;
  videoQueue: MediaItem[];
  videoQueueIndex: number;

  // Actions
  playAudio: (track: MediaItem, list?: MediaItem[]) => void;
  addToQueue: (track: MediaItem) => void;
  removeFromQueue: (index: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleAutoNext: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleQueueOpen: () => void;

  openVideo: (video: MediaItem, list?: MediaItem[]) => void;
  nextVideo: () => void;
  prevVideo: () => void;
  closeVideo: () => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentAudio: null,
  queue: [],
  queueIndex: -1,
  isPlaying: false,
  shuffle: false,
  repeat: 'off',
  autoNext: (() => {
    try {
      const saved = localStorage.getItem('wavedeck_autoNext');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  })(),
  volume: 0.85,
  muted: false,
  queueOpen: false,
  activeVideo: null,
  videoQueue: [],
  videoQueueIndex: -1,

  playAudio: (track, list) => {
    const queue = list && list.length > 0 ? list.filter((i) => i.type === 'audio') : [track];
    const idx = Math.max(
      0,
      queue.findIndex((i) => i.id === track.id)
    );
    set({
      currentAudio: track,
      queue,
      queueIndex: idx,
      isPlaying: true,
      activeVideo: null,
    });
  },

  addToQueue: (track) => {
    const { queue, currentAudio } = get();
    if (!currentAudio) {
      set({ currentAudio: track, queue: [track], queueIndex: 0, isPlaying: true });
      return;
    }
    set({ queue: [...queue, track] });
  },

  removeFromQueue: (index) => {
    const { queue, queueIndex } = get();
    const nextQueue = queue.filter((_, i) => i !== index);
    let nextIdx = queueIndex;
    if (index < queueIndex) nextIdx = queueIndex - 1;
    else if (index === queueIndex) {
      const nextTrack = nextQueue[nextIdx] ?? nextQueue[0] ?? null;
      set({
        queue: nextQueue,
        queueIndex: nextTrack ? Math.min(nextIdx, nextQueue.length - 1) : -1,
        currentAudio: nextTrack,
        isPlaying: Boolean(nextTrack),
      });
      return;
    }
    set({ queue: nextQueue, queueIndex: nextIdx });
  },

  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlay: () => set((s) => ({ isPlaying: s.currentAudio ? !s.isPlaying : false })),

  nextTrack: () => {
    const { queue, queueIndex, shuffle, repeat } = get();
    if (queue.length === 0) return;

    if (shuffle && queue.length > 1) {
      let nextIdx = queueIndex;
      while (nextIdx === queueIndex) {
        nextIdx = Math.floor(Math.random() * queue.length);
      }
      set({ queueIndex: nextIdx, currentAudio: queue[nextIdx], isPlaying: true });
      return;
    }

    if (queueIndex + 1 < queue.length) {
      const nextIdx = queueIndex + 1;
      set({ queueIndex: nextIdx, currentAudio: queue[nextIdx], isPlaying: true });
    } else if (repeat === 'all') {
      set({ queueIndex: 0, currentAudio: queue[0], isPlaying: true });
    } else {
      set({ isPlaying: false });
    }
  },

  prevTrack: () => {
    const { queue, queueIndex } = get();
    if (queue.length === 0) return;
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    set({ queueIndex: prevIdx, currentAudio: queue[prevIdx], isPlaying: true });
  },

  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () =>
    set((s) => ({
      repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off',
    })),
  toggleAutoNext: () =>
    set((s) => {
      const next = !s.autoNext;
      try {
        localStorage.setItem('wavedeck_autoNext', String(next));
      } catch {
        // ignore storage error
      }
      return { autoNext: next };
    }),

  setVolume: (volume) => set({ volume, muted: volume === 0 }),
  toggleMute: () => set((s) => ({ muted: !s.muted })),
  toggleQueueOpen: () => set((s) => ({ queueOpen: !s.queueOpen })),

  openVideo: (video, list) => {
    const videoQueue = list && list.length > 0 ? list.filter((i) => i.type === 'video') : [video];
    const idx = Math.max(
      0,
      videoQueue.findIndex((i) => i.id === video.id)
    );
    set({ activeVideo: video, videoQueue, videoQueueIndex: idx, isPlaying: false });
  },
  nextVideo: () => {
    const { videoQueue, videoQueueIndex } = get();
    if (videoQueue.length <= 1) return;
    if (videoQueueIndex + 1 < videoQueue.length) {
      const nextIdx = videoQueueIndex + 1;
      set({ videoQueueIndex: nextIdx, activeVideo: videoQueue[nextIdx] });
    }
  },
  prevVideo: () => {
    const { videoQueue, videoQueueIndex } = get();
    if (videoQueue.length <= 1) return;
    if (videoQueueIndex > 0) {
      const prevIdx = videoQueueIndex - 1;
      set({ videoQueueIndex: prevIdx, activeVideo: videoQueue[prevIdx] });
    }
  },
  closeVideo: () => set({ activeVideo: null, videoQueue: [], videoQueueIndex: -1 }),
}));
