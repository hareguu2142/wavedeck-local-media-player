import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';

const execFileAsync = promisify(execFile);

export const AUDIO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
  '.wma': 'audio/x-ms-wma',
};

export const VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.m4v': 'video/mp4',
};

export function detectMediaType(filePath: string): { type: 'audio' | 'video'; mime: string } | null {
  const ext = path.extname(filePath).toLowerCase();
  if (AUDIO_MIME[ext]) return { type: 'audio', mime: AUDIO_MIME[ext] };
  if (VIDEO_MIME[ext]) return { type: 'video', mime: VIDEO_MIME[ext] };
  return null;
}

export function findSiblingSubtitle(videoPath: string): string | null {
  const dir = path.dirname(videoPath);
  const base = path.basename(videoPath, path.extname(videoPath));
  const candidates = [
    path.join(dir, `${base}.vtt`),
    path.join(dir, `${base}.srt`),
    path.join(dir, `${base}.ko.vtt`),
    path.join(dir, `${base}.ko.srt`),
    path.join(dir, `${base}.en.vtt`),
    path.join(dir, `${base}.en.srt`),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function srtToVtt(srt: string): string {
  const normalized = srt.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const converted = normalized.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${converted}`;
}

export async function probeVideoDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { timeout: 10000 }
    );
    const parsed = Number.parseFloat(stdout.trim());
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function generateVideoThumbnail(
  filePath: string,
  outPath: string,
  durationSec: number
): Promise<boolean> {
  try {
    const seekSec = durationSec > 10 ? Math.min(Math.floor(durationSec * 0.15), 30) : 1;
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        String(seekSec),
        '-i',
        filePath,
        '-vframes',
        '1',
        '-vf',
        'scale=480:-1',
        '-q:v',
        '4',
        outPath,
      ],
      { timeout: 15000 }
    );
    return fs.existsSync(outPath);
  } catch {
    return false;
  }
}
