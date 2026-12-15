import type { BrowseResult, FolderItem, MediaItem, PlaylistItem, UploadBrowseResult } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: '요청 처리 중 오류가 발생했습니다.' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getStreamUrl: (id: string) => `/api/stream/${id}`,
  getThumbnailUrl: (id: string) => `/api/thumbnail/${id}`,
  getSubtitleUrl: (id: string) => `/api/subtitles/${id}`,

  browseFs: (dirPath?: string) =>
    request<BrowseResult>(`/api/fs/browse${dirPath ? `?path=${encodeURIComponent(dirPath)}` : ''}`),

  getFolders: () => request<{ folders: FolderItem[] }>('/api/folders'),

  addFolder: (folderPath: string, name?: string) =>
    request<{ folder: FolderItem; scan: { added: number; updated: number; removed: number } }>('/api/folders', {
      method: 'POST',
      body: JSON.stringify({ path: folderPath, name }),
    }),

  deleteFolder: (id: string) => request<{ ok: boolean }>(`/api/folders/${id}`, { method: 'DELETE' }),

  scanLibrary: () =>
    request<{ foldersScanned: number; added: number; updated: number; removed: number; total: number }>(
      '/api/library/scan',
      { method: 'POST' }
    ),

  getMedia: (params?: { type?: 'audio' | 'video'; q?: string; sort?: string; resume?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.type) qs.set('type', params.type);
    if (params?.q) qs.set('q', params.q);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.resume) qs.set('resume', 'true');
    const query = qs.toString();
    return request<{ items: MediaItem[] }>(`/api/media${query ? `?${query}` : ''}`);
  },

  saveProgress: (id: string, positionSec: number) =>
    request<{ ok: boolean }>(`/api/media/${id}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({ positionSec }),
    }),

  renameMedia: (id: string, name: string) =>
    request<{ item: MediaItem }>(`/api/media/${id}/rename`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  deleteMedia: (id: string) =>
    request<{ ok: boolean }>(`/api/media/${id}`, {
      method: 'DELETE',
    }),

  getPlaylists: () => request<{ playlists: PlaylistItem[] }>('/api/playlists'),

  createPlaylist: (name: string) =>
    request<{ playlist: PlaylistItem }>('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  deletePlaylist: (id: string) => request<{ ok: boolean }>(`/api/playlists/${id}`, { method: 'DELETE' }),

  getPlaylistItems: (id: string) => request<{ items: MediaItem[] }>(`/api/playlists/${id}/items`),

  addToPlaylist: (playlistId: string, mediaId: string) =>
    request<{ ok: boolean }>(`/api/playlists/${playlistId}/items`, {
      method: 'POST',
      body: JSON.stringify({ mediaId }),
    }),

  removeFromPlaylist: (playlistId: string, mediaId: string) =>
    request<{ ok: boolean }>(`/api/playlists/${playlistId}/items/${mediaId}`, {
      method: 'DELETE',
    }),

  reorderPlaylistItems: (playlistId: string, mediaIds: string[]) =>
    request<{ ok: boolean }>(`/api/playlists/${playlistId}/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ mediaIds }),
    }),

  // Internal Upload Folder & File Upload APIs
  browseUploads: (subdir = '') =>
    request<UploadBrowseResult>(`/api/uploads/browse${subdir ? `?subdir=${encodeURIComponent(subdir)}` : ''}`),

  createUploadFolder: (name: string, parent = '') =>
    request<{ name: string; subdir: string }>('/api/uploads/folders', {
      method: 'POST',
      body: JSON.stringify({ name, parent }),
    }),

  deleteUploadFolder: (subdir: string) =>
    request<{ ok: boolean }>(`/api/uploads/folders?subdir=${encodeURIComponent(subdir)}`, {
      method: 'DELETE',
    }),

  deleteUploadedItem: (id: string) =>
    request<{ ok: boolean }>(`/api/uploads/items/${id}`, {
      method: 'DELETE',
    }),

  uploadFiles: (
    files: File[],
    subdir = '',
    onProgress?: (pct: number) => void
  ): Promise<{ uploaded: Array<{ fileName: string }>; skipped: string[] }> =>
    new Promise((resolve, reject) => {
      const formData = new FormData();
      for (const file of files) {
        formData.append('files', file);
      }
      const xhr = new XMLHttpRequest();
      const url = `/api/uploads${subdir ? `?subdir=${encodeURIComponent(subdir)}` : ''}`;
      xhr.open('POST', url);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            resolve({ uploaded: [], skipped: [] });
          }
        } else {
          try {
            const err = JSON.parse(xhr.responseText);
            reject(new Error(err.error || `업로드 실패 (HTTP ${xhr.status})`));
          } catch {
            reject(new Error(`업로드 실패 (HTTP ${xhr.status})`));
          }
        }
      };

      xhr.onerror = () => reject(new Error('네트워크 오류로 업로드에 실패했습니다.'));
      xhr.send(formData);
    }),
};
