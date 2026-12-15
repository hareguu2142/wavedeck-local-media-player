import { useEffect, useState } from 'react';
import { ArrowUp, Check, Folder, FolderPlus, HardDrive, Loader2, X } from 'lucide-react';
import { api } from '../lib/api';
import type { BrowseResult } from '../lib/types';

interface FolderBrowserModalProps {
  open: boolean;
  onClose: () => void;
  onFolderAdded: () => void;
}

export function FolderBrowserModal({ open, onClose, onFolderAdded }: FolderBrowserModalProps) {
  const [browse, setBrowse] = useState<BrowseResult | null>(null);
  const [manualPath, setManualPath] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPath = async (dirPath?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.browseFs(dirPath);
      setBrowse(res);
      setManualPath(res.currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : '폴더를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadPath('');
    }
  }, [open]);

  if (!open) return null;

  const handleConfirm = async (targetPath: string) => {
    if (!targetPath.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.addFolder(targetPath.trim());
      onFolderAdded();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '폴더 등록에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            <FolderPlus className="w-5 h-5 text-violet-400" />
            <h3 className="font-semibold text-zinc-100">로컬 미디어 폴더 추가</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Manual Path Input */}
        <div className="p-4 border-b border-zinc-800 bg-zinc-950/50 flex gap-2">
          <input
            type="text"
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') loadPath(manualPath);
            }}
            placeholder="예: C:\Users\...\Music 또는 아래에서 폴더 선택"
            className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700/80 px-3.5 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-violet-500"
          />
          <button
            onClick={() => loadPath(manualPath)}
            className="px-3.5 py-2 rounded-xl text-sm font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition"
          >
            이동
          </button>
        </div>

        {error && (
          <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Directory List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="py-12 flex items-center justify-center text-zinc-400 gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
              <span>폴더 불러오는 중...</span>
            </div>
          ) : (
            <>
              {browse?.parentPath !== null && browse?.currentPath && (
                <button
                  onClick={() => loadPath(browse.parentPath ?? '')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-zinc-300 hover:bg-zinc-800 transition"
                >
                  <ArrowUp className="w-4 h-4 text-zinc-400" />
                  <span>상위 폴더로</span>
                </button>
              )}

              {browse?.shortcuts && browse.shortcuts.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-zinc-500 mb-2 px-1">자주 쓰는 폴더</div>
                  <div className="grid grid-cols-2 gap-2">
                    {browse.shortcuts.map((sc) => (
                      <button
                        key={sc.path}
                        onClick={() => loadPath(sc.path)}
                        className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-zinc-800/60 hover:bg-zinc-800 text-left text-sm text-zinc-200 transition"
                      >
                        <Folder className="w-4 h-4 text-violet-400 shrink-0" />
                        <span className="truncate">{sc.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-xs font-medium text-zinc-500 mb-2 px-1">
                  {browse?.currentPath ? '하위 폴더' : '드라이브'}
                </div>
                {browse?.directories.length === 0 ? (
                  <p className="text-xs text-zinc-500 px-2 py-4">하위 폴더가 없습니다. 현재 폴더를 선택할 수 있습니다.</p>
                ) : (
                  <div className="space-y-1">
                    {browse?.directories.map((dir) => (
                      <button
                        key={dir.path}
                        onClick={() => loadPath(dir.path)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-zinc-800/80 text-left text-sm text-zinc-200 transition"
                      >
                        {browse.currentPath ? (
                          <Folder className="w-4 h-4 text-amber-400/90 shrink-0" />
                        ) : (
                          <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
                        )}
                        <span className="truncate">{dir.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-950/70 flex items-center justify-between gap-3">
          <span className="text-xs text-zinc-400 truncate">
            {manualPath ? `선택됨: ${manualPath}` : '폴더를 선택해 주세요'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-sm text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
            >
              취소
            </button>
            <button
              disabled={!manualPath.trim() || submitting}
              onClick={() => handleConfirm(manualPath)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white transition"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>이 폴더 추가 및 스캔</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
