import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseFile } from 'music-metadata';
import { db, THUMBNAILS_DIR, type FolderRow } from '../db/database.js';
import {
  detectMediaType,
  findSiblingSubtitle,
  generateVideoThumbnail,
  probeVideoDuration,
} from './mediaUtils.js';

export interface ScanSummary {
  foldersScanned: number;
  added: number;
  updated: number;
  removed: number;
  total: number;
}

async function collectFiles(dir: string, results: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '$RECYCLE.BIN') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(fullPath, results);
    } else if (entry.isFile()) {
      if (detectMediaType(fullPath)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

export async function scanFolder(folder: FolderRow): Promise<Omit<ScanSummary, 'foldersScanned' | 'total'>> {
  let added = 0;
  let updated = 0;
  let removed = 0;

  const existingRows = db
    .prepare('SELECT id, file_path, mtime_ms FROM media_items WHERE folder_id = ?')
    .all(folder.id) as Array<{ id: string; file_path: string; mtime_ms: number }>;

  const existingMap = new Map(existingRows.map((row) => [row.file_path, row]));
  const discoveredPaths = new Set<string>();

  const files = await collectFiles(folder.path);

  const upsertStmt = db.prepare(`
    INSERT INTO media_items (
      id, folder_id, type, file_path, file_name, title, artist, album,
      duration_sec, file_size, mime_type, thumbnail_path, subtitle_path,
      mtime_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(file_path) DO UPDATE SET
      file_name = excluded.file_name,
      title = excluded.title,
      artist = excluded.artist,
      album = excluded.album,
      duration_sec = excluded.duration_sec,
      file_size = excluded.file_size,
      mime_type = excluded.mime_type,
      thumbnail_path = excluded.thumbnail_path,
      subtitle_path = excluded.subtitle_path,
      mtime_ms = excluded.mtime_ms
  `);

  for (const filePath of files) {
    discoveredPaths.add(filePath);
    let stat;
    try {
      stat = await fs.stat(filePath);
    } catch {
      continue;
    }
    const mtimeMs = Math.floor(stat.mtimeMs);
    const existing = existingMap.get(filePath);
    if (existing && existing.mtime_ms === mtimeMs) {
      continue;
    }

    const detected = detectMediaType(filePath);
    if (!detected) continue;

    const id = existing ? existing.id : crypto.randomUUID();
    const fileName = path.basename(filePath);
    const defaultTitle = path.basename(filePath, path.extname(filePath));
    let title = defaultTitle;
    let artist = '';
    let album = '';
    let durationSec = 0;
    let thumbnailPath: string | null = null;
    let subtitlePath: string | null = null;

    if (detected.type === 'audio') {
      try {
        const meta = await parseFile(filePath, { duration: true });
        if (meta.common.title) title = meta.common.title;
        if (meta.common.artist) artist = meta.common.artist;
        if (meta.common.album) album = meta.common.album;
        if (meta.format.duration) durationSec = meta.format.duration;

        const picture = meta.common.picture?.[0];
        if (picture && picture.data?.length) {
          const ext = picture.format?.includes('png') ? 'png' : 'jpg';
          const outFile = path.join(THUMBNAILS_DIR, `${id}.${ext}`);
          await fs.writeFile(outFile, picture.data);
          thumbnailPath = outFile;
        }
      } catch {
        // Fallback to filename if metadata parsing fails
      }
    } else {
      subtitlePath = findSiblingSubtitle(filePath);
      durationSec = await probeVideoDuration(filePath);
      const outFile = path.join(THUMBNAILS_DIR, `${id}.jpg`);
      if (fsSync.existsSync(outFile) || (await generateVideoThumbnail(filePath, outFile, durationSec))) {
        thumbnailPath = outFile;
      }
    }

    upsertStmt.run(
      id,
      folder.id,
      detected.type,
      filePath,
      fileName,
      title,
      artist,
      album,
      durationSec,
      stat.size,
      detected.mime,
      thumbnailPath,
      subtitlePath,
      mtimeMs,
      new Date().toISOString()
    );

    if (existing) updated++;
    else added++;
  }

  const deleteStmt = db.prepare('DELETE FROM media_items WHERE id = ?');
  for (const row of existingRows) {
    if (!discoveredPaths.has(row.file_path)) {
      deleteStmt.run(row.id);
      removed++;
    }
  }

  return { added, updated, removed };
}

export async function scanAllFolders(): Promise<ScanSummary> {
  const folders = db.prepare('SELECT * FROM folders ORDER BY created_at ASC').all() as unknown as FolderRow[];
  let added = 0;
  let updated = 0;
  let removed = 0;

  for (const folder of folders) {
    const res = await scanFolder(folder);
    added += res.added;
    updated += res.updated;
    removed += res.removed;
  }

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM media_items').get() as { cnt: number };
  return {
    foldersScanned: folders.length,
    added,
    updated,
    removed,
    total: countRow.cnt,
  };
}
