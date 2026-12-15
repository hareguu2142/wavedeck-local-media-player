import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '../../../data');
export const THUMBNAILS_DIR = path.join(DATA_DIR, 'thumbnails');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const INTERNAL_UPLOADS_FOLDER_ID = 'internal-uploads';

fs.mkdirSync(THUMBNAILS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'library.db'));

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    path TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_items (
    id TEXT PRIMARY KEY,
    folder_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('audio', 'video')),
    file_path TEXT UNIQUE NOT NULL,
    file_name TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT DEFAULT '',
    album TEXT DEFAULT '',
    duration_sec REAL DEFAULT 0,
    file_size INTEGER DEFAULT 0,
    mime_type TEXT NOT NULL,
    thumbnail_path TEXT,
    subtitle_path TEXT,
    last_position_sec REAL DEFAULT 0,
    last_played_at TEXT,
    mtime_ms INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY(folder_id) REFERENCES folders(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_media_type ON media_items(type);
  CREATE INDEX IF NOT EXISTS idx_media_folder ON media_items(folder_id);
  CREATE INDEX IF NOT EXISTS idx_media_last_played ON media_items(last_played_at);

  CREATE TABLE IF NOT EXISTS playlists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS playlist_items (
    playlist_id TEXT NOT NULL,
    media_id TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    PRIMARY KEY(playlist_id, media_id),
    FOREIGN KEY(playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
    FOREIGN KEY(media_id) REFERENCES media_items(id) ON DELETE CASCADE
  );
`);

// Ensure built-in internal uploads folder is always registered
db.prepare(
  `INSERT OR IGNORE INTO folders (id, path, name, created_at) VALUES (?, ?, ?, ?)`
).run(INTERNAL_UPLOADS_FOLDER_ID, UPLOADS_DIR, '내 업로드 (웹앱 폴더)', new Date().toISOString());

// Keep path synced if project folder was moved to another computer
db.prepare(`UPDATE folders SET path = ? WHERE id = ?`).run(UPLOADS_DIR, INTERNAL_UPLOADS_FOLDER_ID);

export interface FolderRow {
  id: string;
  path: string;
  name: string;
  created_at: string;
}

export interface MediaItemRow {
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
  mtime_ms: number;
  created_at: string;
}

export interface PlaylistRow {
  id: string;
  name: string;
  created_at: string;
  item_count?: number;
}
