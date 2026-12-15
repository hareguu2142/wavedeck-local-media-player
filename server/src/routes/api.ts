import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import {
  db,
  INTERNAL_UPLOADS_FOLDER_ID,
  THUMBNAILS_DIR,
  UPLOADS_DIR,
  type FolderRow,
  type MediaItemRow,
  type PlaylistRow,
} from '../db/database.js';
import { scanAllFolders, scanFolder } from '../services/scanner.js';
import { detectMediaType, srtToVtt } from '../services/mediaUtils.js';

function resolveUploadSubdir(subdir?: string): string | null {
  const clean = (subdir ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const resolved = path.resolve(UPLOADS_DIR, clean);
  const rel = path.relative(UPLOADS_DIR, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return resolved;
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  return base || `file_${Date.now()}`;
}

function getUniqueFilePath(dir: string, fileName: string): string {
  const safe = sanitizeFileName(fileName);
  const ext = path.extname(safe);
  const stem = path.basename(safe, ext);
  let candidate = path.join(dir, safe);
  let idx = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem} (${idx})${ext}`);
    idx++;
  }
  return candidate;
}

function getInternalFolderRow(): FolderRow {
  return db
    .prepare('SELECT * FROM folders WHERE id = ?')
    .get(INTERNAL_UPLOADS_FOLDER_ID) as unknown as FolderRow;
}

export async function registerApiRoutes(app: FastifyInstance) {
  app.get('/api/health', async () => {
    const counts = db
      .prepare(
        `SELECT
          SUM(CASE WHEN type = 'audio' THEN 1 ELSE 0 END) as audioCount,
          SUM(CASE WHEN type = 'video' THEN 1 ELSE 0 END) as videoCount
         FROM media_items`
      )
      .get() as { audioCount: number | null; videoCount: number | null };
    return {
      ok: true,
      audioCount: counts.audioCount ?? 0,
      videoCount: counts.videoCount ?? 0,
    };
  });

  // Local folder browser helper (for selecting directories in UI)
  app.get<{ Querystring: { path?: string } }>('/api/fs/browse', async (req, reply) => {
    const target = req.query.path?.trim();

    if (!target) {
      if (process.platform === 'win32') {
        const drives: Array<{ name: string; path: string }> = [];
        for (const code of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
          const drivePath = `${code}:\\`;
          try {
            fs.accessSync(drivePath);
            drives.push({ name: `${code}: 드라이브`, path: drivePath });
          } catch {
            // drive not available
          }
        }
        const home = os.homedir();
        const shortcuts = [
          { name: '음악 (Music)', path: path.join(home, 'Music') },
          { name: '동영상 (Videos)', path: path.join(home, 'Videos') },
          { name: '다운로드 (Downloads)', path: path.join(home, 'Downloads') },
          { name: '바탕 화면 (Desktop)', path: path.join(home, 'Desktop') },
        ].filter((s) => fs.existsSync(s.path));

        return { currentPath: '', parentPath: null, shortcuts, directories: drives };
      }
      return {
        currentPath: '/',
        parentPath: null,
        shortcuts: [{ name: 'Home', path: os.homedir() }],
        directories: [],
      };
    }

    const resolved = path.resolve(target);
    try {
      const entries = await fsp.readdir(resolved, { withFileTypes: true });
      const directories = entries
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== '$RECYCLE.BIN')
        .map((e) => ({ name: e.name, path: path.join(resolved, e.name) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'));

      const parent = path.dirname(resolved);
      return {
        currentPath: resolved,
        parentPath: parent === resolved ? '' : parent,
        shortcuts: [],
        directories,
      };
    } catch {
      return reply.code(400).send({ error: '폴더를 읽을 수 없습니다. 경로와 권한을 확인해 주세요.' });
    }
  });

  // Folders CRUD
  app.get('/api/folders', async () => {
    const folders = db
      .prepare(
        `SELECT f.*, COUNT(m.id) as item_count
         FROM folders f
         LEFT JOIN media_items m ON m.folder_id = f.id
         GROUP BY f.id
         ORDER BY f.created_at DESC`
      )
      .all();
    return { folders };
  });

  app.post<{ Body: { path: string; name?: string } }>('/api/folders', async (req, reply) => {
    const rawPath = req.body?.path?.trim();
    if (!rawPath) return reply.code(400).send({ error: '폴더 경로를 입력해 주세요.' });

    const resolved = path.resolve(rawPath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      return reply.code(400).send({ error: '존재하지 않거나 폴더가 아닌 경로입니다.' });
    }

    const existing = db.prepare('SELECT * FROM folders WHERE path = ?').get(resolved) as FolderRow | undefined;
    if (existing) {
      const scan = await scanFolder(existing);
      return { folder: existing, scan };
    }

    const folder: FolderRow = {
      id: crypto.randomUUID(),
      path: resolved,
      name: req.body.name?.trim() || path.basename(resolved) || resolved,
      created_at: new Date().toISOString(),
    };

    db.prepare('INSERT INTO folders (id, path, name, created_at) VALUES (?, ?, ?, ?)').run(
      folder.id,
      folder.path,
      folder.name,
      folder.created_at
    );

    const scan = await scanFolder(folder);
    return reply.code(201).send({ folder, scan });
  });

  app.delete<{ Params: { id: string } }>('/api/folders/:id', async (req, reply) => {
    if (req.params.id === INTERNAL_UPLOADS_FOLDER_ID) {
      return reply.code(400).send({ error: '웹앱 기본 업로드 폴더는 삭제할 수 없습니다.' });
    }
    db.prepare('DELETE FROM folders WHERE id = ?').run(req.params.id);
    return { ok: true };
  });

  // =========================================================
  // Internal Upload Folders & Drag-and-Drop Upload Endpoints
  // =========================================================

  app.get<{ Querystring: { subdir?: string } }>('/api/uploads/browse', async (req, reply) => {
    const targetDir = resolveUploadSubdir(req.query.subdir);
    if (!targetDir) return reply.code(400).send({ error: '잘못된 폴더 경로입니다.' });
    fs.mkdirSync(targetDir, { recursive: true });

    const currentSubdir = path.relative(UPLOADS_DIR, targetDir).replace(/\\/g, '/');
    const entries = await fsp.readdir(targetDir, { withFileTypes: true });

    const subfolders: Array<{ name: string; subdir: string; itemCount: number }> = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const subPath = currentSubdir ? `${currentSubdir}/${entry.name}` : entry.name;
      const absSub = path.join(targetDir, entry.name);
      const prefix = `${absSub}${path.sep}`;
      const row = db
        .prepare('SELECT COUNT(*) as cnt FROM media_items WHERE folder_id = ? AND file_path LIKE ?')
        .get(INTERNAL_UPLOADS_FOLDER_ID, `${prefix}%`) as { cnt: number };
      subfolders.push({ name: entry.name, subdir: subPath, itemCount: row.cnt });
    }
    subfolders.sort((a, b) => a.name.localeCompare(b.name, 'ko'));

    // Media items directly inside targetDir
    const allInternal = db
      .prepare('SELECT * FROM media_items WHERE folder_id = ? ORDER BY created_at DESC')
      .all(INTERNAL_UPLOADS_FOLDER_ID) as unknown as MediaItemRow[];

    const items = allInternal.filter((m) => path.resolve(path.dirname(m.file_path)) === targetDir);

    const parentSubdir =
      currentSubdir === '' ? null : path.posix.dirname(currentSubdir) === '.' ? '' : path.posix.dirname(currentSubdir);

    return {
      currentSubdir,
      parentSubdir,
      rootPath: UPLOADS_DIR,
      subfolders,
      items,
    };
  });

  app.post<{ Body: { name: string; parent?: string } }>('/api/uploads/folders', async (req, reply) => {
    const rawName = req.body?.name?.trim();
    if (!rawName) return reply.code(400).send({ error: '폴더 이름을 입력해 주세요.' });
    if (/[<>:"/\\|?*\x00-\x1F]/.test(rawName) || rawName === '.' || rawName === '..') {
      return reply.code(400).send({ error: '폴더 이름에 사용할 수 없는 문자가 포함되어 있습니다.' });
    }

    const parentDir = resolveUploadSubdir(req.body?.parent);
    if (!parentDir) return reply.code(400).send({ error: '잘못된 상위 폴더 경로입니다.' });

    const newDir = path.join(parentDir, rawName);
    if (fs.existsSync(newDir)) {
      return reply.code(409).send({ error: '같은 이름의 폴더가 이미 존재합니다.' });
    }

    await fsp.mkdir(newDir, { recursive: true });
    const subdir = path.relative(UPLOADS_DIR, newDir).replace(/\\/g, '/');
    return reply.code(201).send({ name: rawName, subdir });
  });

  app.delete<{ Querystring: { subdir?: string } }>('/api/uploads/folders', async (req, reply) => {
    const targetDir = resolveUploadSubdir(req.query.subdir);
    if (!targetDir || targetDir === UPLOADS_DIR) {
      return reply.code(400).send({ error: '삭제할 수 없는 폴더입니다.' });
    }
    if (fs.existsSync(targetDir)) {
      await fsp.rm(targetDir, { recursive: true, force: true });
    }
    await scanFolder(getInternalFolderRow());
    return { ok: true };
  });

  app.post<{ Querystring: { subdir?: string } }>('/api/uploads', async (req, reply) => {
    const targetDir = resolveUploadSubdir(req.query.subdir);
    if (!targetDir) return reply.code(400).send({ error: '잘못된 업로드 대상 폴더입니다.' });
    fs.mkdirSync(targetDir, { recursive: true });

    const parts = req.parts();
    const uploaded: Array<{ fileName: string; savedPath: string }> = [];
    const skipped: string[] = [];

    for await (const part of parts) {
      if (part.type !== 'file') continue;
      const ext = path.extname(part.filename).toLowerCase();
      const isSubtitle = ext === '.srt' || ext === '.vtt';
      const isMedia = Boolean(detectMediaType(part.filename));

      if (!isMedia && !isSubtitle) {
        // Drain stream so multipart parser stays healthy
        part.file.resume();
        skipped.push(part.filename);
        continue;
      }

      const destPath = getUniqueFilePath(targetDir, part.filename);
      await pipeline(part.file, fs.createWriteStream(destPath));
      uploaded.push({ fileName: path.basename(destPath), savedPath: destPath });
    }

    const scan = await scanFolder(getInternalFolderRow());
    return reply.code(201).send({ uploaded, skipped, scan });
  });

  app.delete<{ Params: { id: string } }>('/api/uploads/items/:id', async (req, reply) => {
    const item = db
      .prepare('SELECT id, file_path, folder_id FROM media_items WHERE id = ?')
      .get(req.params.id) as { id: string; file_path: string; folder_id: string } | undefined;

    if (!item || item.folder_id !== INTERNAL_UPLOADS_FOLDER_ID) {
      return reply.code(404).send({ error: '업로드된 파일만 삭제할 수 있습니다.' });
    }

    const rel = path.relative(UPLOADS_DIR, path.resolve(item.file_path));
    if (!rel.startsWith('..') && !path.isAbsolute(rel) && fs.existsSync(item.file_path)) {
      await fsp.unlink(item.file_path);
    }
    db.prepare('DELETE FROM media_items WHERE id = ?').run(item.id);
    return { ok: true };
  });

  // Scan all folders
  app.post('/api/library/scan', async () => {
    const summary = await scanAllFolders();
    return summary;
  });

  // Media listing & search
  app.get<{
    Querystring: { type?: string; q?: string; sort?: string; resume?: string };
  }>('/api/media', async (req) => {
    const { type, q, sort, resume } = req.query;
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (type === 'audio' || type === 'video') {
      conditions.push('type = ?');
      params.push(type);
    }

    if (resume === 'true') {
      conditions.push('last_played_at IS NOT NULL');
    }

    if (q?.trim()) {
      const like = `%${q.trim()}%`;
      conditions.push('(title LIKE ? OR artist LIKE ? OR album LIKE ? OR file_name LIKE ?)');
      params.push(like, like, like, like);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    let orderBy = 'ORDER BY created_at DESC';
    if (resume === 'true') orderBy = 'ORDER BY last_played_at DESC LIMIT 12';
    else if (sort === 'title') orderBy = 'ORDER BY title COLLATE NOCASE ASC';
    else if (sort === 'artist') orderBy = 'ORDER BY artist COLLATE NOCASE ASC, title COLLATE NOCASE ASC';
    else if (sort === 'duration') orderBy = 'ORDER BY duration_sec DESC';

    const items = db
      .prepare(`SELECT * FROM media_items ${where} ${orderBy}`)
      .all(...params) as unknown as MediaItemRow[];

    return { items };
  });

  app.get<{ Params: { id: string } }>('/api/media/:id', async (req, reply) => {
    const item = db.prepare('SELECT * FROM media_items WHERE id = ?').get(req.params.id) as
      | MediaItemRow
      | undefined;
    if (!item) return reply.code(404).send({ error: '미디어를 찾을 수 없습니다.' });
    return { item };
  });

  app.patch<{ Params: { id: string }; Body: { positionSec: number } }>(
    '/api/media/:id/progress',
    async (req, reply) => {
      const position = Number(req.body?.positionSec ?? 0);
      if (!Number.isFinite(position) || position < 0) {
        return reply.code(400).send({ error: '잘못된 재생 위치입니다.' });
      }
      db.prepare('UPDATE media_items SET last_position_sec = ?, last_played_at = ? WHERE id = ?').run(
        position,
        new Date().toISOString(),
        req.params.id
      );
      return { ok: true };
    }
  );

  // Rename media file on disk & update DB
  app.patch<{ Params: { id: string }; Body: { name: string } }>(
    '/api/media/:id/rename',
    async (req, reply) => {
      const rawName = req.body?.name?.trim();
      if (!rawName) return reply.code(400).send({ error: '새 파일 이름을 입력해 주세요.' });

      const item = db.prepare('SELECT * FROM media_items WHERE id = ?').get(req.params.id) as
        | MediaItemRow
        | undefined;
      if (!item) return reply.code(404).send({ error: '미디어를 찾을 수 없습니다.' });

      const origExt = path.extname(item.file_path);
      const cleanInput = rawName.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
      if (!cleanInput || cleanInput === '.' || cleanInput === '..') {
        return reply.code(400).send({ error: '유효하지 않은 파일 이름입니다.' });
      }

      const hasSameExt = origExt && cleanInput.toLowerCase().endsWith(origExt.toLowerCase());
      const newFileName = hasSameExt ? cleanInput : `${cleanInput}${origExt}`;
      const newTitle = path.basename(newFileName, origExt);
      const newFilePath = path.join(path.dirname(item.file_path), newFileName);

      if (newFilePath.toLowerCase() !== item.file_path.toLowerCase() && fs.existsSync(newFilePath)) {
        return reply.code(409).send({ error: '같은 이름의 파일이 이미 존재합니다.' });
      }

      if (fs.existsSync(item.file_path) && newFilePath !== item.file_path) {
        await fsp.rename(item.file_path, newFilePath);
      }

      // If sibling subtitle has same base name, rename it too
      let newSubtitlePath = item.subtitle_path;
      if (item.subtitle_path && fs.existsSync(item.subtitle_path)) {
        const subDir = path.dirname(item.subtitle_path);
        const subExt = path.extname(item.subtitle_path);
        const oldStem = path.basename(item.file_path, origExt);
        const subBase = path.basename(item.subtitle_path, subExt);
        if (subBase === oldStem) {
          const candidateSub = path.join(subDir, `${newTitle}${subExt}`);
          if (!fs.existsSync(candidateSub)) {
            await fsp.rename(item.subtitle_path, candidateSub);
            newSubtitlePath = candidateSub;
          }
        }
      }

      const stat = fs.existsSync(newFilePath) ? await fsp.stat(newFilePath) : null;
      db.prepare(
        `UPDATE media_items
         SET file_path = ?, file_name = ?, title = ?, subtitle_path = ?, mtime_ms = ?
         WHERE id = ?`
      ).run(
        newFilePath,
        newFileName,
        newTitle,
        newSubtitlePath,
        stat ? Math.floor(stat.mtimeMs) : item.mtime_ms,
        item.id
      );

      const updated = db.prepare('SELECT * FROM media_items WHERE id = ?').get(item.id) as unknown as MediaItemRow;
      return { item: updated };
    }
  );

  // Delete media file from disk & DB
  app.delete<{ Params: { id: string } }>('/api/media/:id', async (req, reply) => {
    const item = db.prepare('SELECT id, file_path, thumbnail_path FROM media_items WHERE id = ?').get(req.params.id) as
      | { id: string; file_path: string; thumbnail_path: string | null }
      | undefined;

    if (!item) return reply.code(404).send({ error: '미디어를 찾을 수 없습니다.' });

    if (fs.existsSync(item.file_path)) {
      await fsp.unlink(item.file_path);
    }
    if (item.thumbnail_path && fs.existsSync(item.thumbnail_path)) {
      const relThumb = path.relative(THUMBNAILS_DIR, path.resolve(item.thumbnail_path));
      if (!relThumb.startsWith('..') && !path.isAbsolute(relThumb)) {
        await fsp.unlink(item.thumbnail_path).catch(() => {});
      }
    }

    db.prepare('DELETE FROM media_items WHERE id = ?').run(item.id);
    return { ok: true };
  });

  // HTTP Range Streaming (206 Partial Content)
  app.get<{ Params: { id: string } }>('/api/stream/:id', async (req, reply) => {
    const item = db.prepare('SELECT file_path, mime_type FROM media_items WHERE id = ?').get(req.params.id) as
      | Pick<MediaItemRow, 'file_path' | 'mime_type'>
      | undefined;

    if (!item || !fs.existsSync(item.file_path)) {
      return reply.code(404).send({ error: '파일이 존재하지 않습니다.' });
    }

    const stat = fs.statSync(item.file_path);
    const fileSize = stat.size;
    const range = req.headers.range;

    reply.header('Accept-Ranges', 'bytes');
    reply.header('Content-Type', item.mime_type);

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Number.parseInt(parts[0], 10);
      const end = parts[1] ? Number.parseInt(parts[1], 10) : Math.min(start + 4 * 1024 * 1024 - 1, fileSize - 1);

      if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
        reply.header('Content-Range', `bytes */${fileSize}`);
        return reply.code(416).send();
      }

      const chunkSize = end - start + 1;
      reply.code(206);
      reply.header('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      reply.header('Content-Length', chunkSize);

      return reply.send(fs.createReadStream(item.file_path, { start, end }));
    }

    reply.code(200);
    reply.header('Content-Length', fileSize);
    return reply.send(fs.createReadStream(item.file_path));
  });

  // Thumbnail endpoint
  app.get<{ Params: { id: string } }>('/api/thumbnail/:id', async (req, reply) => {
    const item = db.prepare('SELECT thumbnail_path FROM media_items WHERE id = ?').get(req.params.id) as
      | { thumbnail_path: string | null }
      | undefined;

    if (!item?.thumbnail_path || !fs.existsSync(item.thumbnail_path)) {
      return reply.code(404).send({ error: '썸네일이 없습니다.' });
    }

    const ext = path.extname(item.thumbnail_path).toLowerCase();
    reply.header('Content-Type', ext === '.png' ? 'image/png' : 'image/jpeg');
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(fs.createReadStream(item.thumbnail_path));
  });

  // Subtitles endpoint (converts .srt -> .vtt on the fly)
  app.get<{ Params: { id: string } }>('/api/subtitles/:id', async (req, reply) => {
    const item = db.prepare('SELECT subtitle_path FROM media_items WHERE id = ?').get(req.params.id) as
      | { subtitle_path: string | null }
      | undefined;

    if (!item?.subtitle_path || !fs.existsSync(item.subtitle_path)) {
      return reply.code(404).send({ error: '자막 파일이 없습니다.' });
    }

    const content = await fsp.readFile(item.subtitle_path, 'utf-8');
    const isSrt = path.extname(item.subtitle_path).toLowerCase() === '.srt';
    reply.header('Content-Type', 'text/vtt; charset=utf-8');
    return reply.send(isSrt ? srtToVtt(content) : content);
  });

  // Playlists CRUD
  app.get('/api/playlists', async () => {
    const playlists = db
      .prepare(
        `SELECT p.*, COUNT(pi.media_id) as item_count
         FROM playlists p
         LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
         GROUP BY p.id
         ORDER BY p.created_at DESC`
      )
      .all() as unknown as PlaylistRow[];
    return { playlists };
  });

  app.post<{ Body: { name: string } }>('/api/playlists', async (req, reply) => {
    const name = req.body?.name?.trim();
    if (!name) return reply.code(400).send({ error: '플레이리스트 이름을 입력해 주세요.' });
    const playlist = {
      id: crypto.randomUUID(),
      name,
      created_at: new Date().toISOString(),
    };
    db.prepare('INSERT INTO playlists (id, name, created_at) VALUES (?, ?, ?)').run(
      playlist.id,
      playlist.name,
      playlist.created_at
    );
    return reply.code(201).send({ playlist });
  });

  app.delete<{ Params: { id: string } }>('/api/playlists/:id', async (req) => {
    db.prepare('DELETE FROM playlists WHERE id = ?').run(req.params.id);
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/api/playlists/:id/items', async (req) => {
    const items = db
      .prepare(
        `SELECT m.*
         FROM playlist_items pi
         JOIN media_items m ON m.id = pi.media_id
         WHERE pi.playlist_id = ?
         ORDER BY pi.sort_order ASC`
      )
      .all(req.params.id) as unknown as MediaItemRow[];
    return { items };
  });

  app.post<{ Params: { id: string }; Body: { mediaId: string } }>(
    '/api/playlists/:id/items',
    async (req, reply) => {
      const mediaId = req.body?.mediaId;
      if (!mediaId) return reply.code(400).send({ error: 'mediaId가 필요합니다.' });
      const row = db
        .prepare('SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM playlist_items WHERE playlist_id = ?')
        .get(req.params.id) as { maxOrder: number };

      db.prepare(
        'INSERT OR IGNORE INTO playlist_items (playlist_id, media_id, sort_order) VALUES (?, ?, ?)'
      ).run(req.params.id, mediaId, row.maxOrder + 1);
      return { ok: true };
    }
  );

  app.delete<{ Params: { id: string; mediaId: string } }>(
    '/api/playlists/:id/items/:mediaId',
    async (req) => {
      db.prepare('DELETE FROM playlist_items WHERE playlist_id = ? AND media_id = ?').run(
        req.params.id,
        req.params.mediaId
      );
      return { ok: true };
    }
  );

  app.put<{ Params: { id: string }; Body: { mediaIds: string[] } }>(
    '/api/playlists/:id/reorder',
    async (req, reply) => {
      const mediaIds = req.body?.mediaIds;
      if (!Array.isArray(mediaIds)) {
        return reply.code(400).send({ error: 'mediaIds 배열이 필요합니다.' });
      }
      const updateStmt = db.prepare(
        'UPDATE playlist_items SET sort_order = ? WHERE playlist_id = ? AND media_id = ?'
      );
      db.exec('BEGIN');
      try {
        mediaIds.forEach((mediaId, index) => {
          updateStmt.run(index + 1, req.params.id, mediaId);
        });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { ok: true };
    }
  );
}
