export interface MediaItem {
  id: string;
  folder_id: string;
  type: 'audio' | 'video';
  file_path: string;
  file_name: string;
  title: string;
  artist: string;
  album: string;
  duration_sec: number;
  file_size: number;
  mime_type: string;
  thumbnail_path: string | null;
  subtitle_path: string | null;
  last_position_sec: number;
  last_played_at: string | null;
  created_at: string;
}

export interface FolderItem {
  id: string;
  path: string;
  name: string;
  item_count: number;
  created_at: string;
}

export interface PlaylistItem {
  id: string;
  name: string;
  item_count: number;
  created_at: string;
}

export interface BrowseResult {
  currentPath: string;
  parentPath: string | null;
  shortcuts: Array<{ name: string; path: string }>;
  directories: Array<{ name: string; path: string }>;
}

export interface UploadSubfolder {
  name: string;
  subdir: string;
  itemCount: number;
}

export interface UploadBrowseResult {
  currentSubdir: string;
  parentSubdir: string | null;
  rootPath: string;
  subfolders: UploadSubfolder[];
  items: MediaItem[];
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

export function formatUploadedAt(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd} ${hh}:${mi}`;
}
