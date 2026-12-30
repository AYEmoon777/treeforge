import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  compareVersions,
  formatBytes,
  type ReleaseInfo,
  type UpdateSettings,
} from '../lib/appVersion.ts';

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
  settings: UpdateSettings;
  onChangeSettings: (next: UpdateSettings) => void;
  checking: boolean;
  error: string | null;
  release: ReleaseInfo | null;
  onCheckNow: () => Promise<void>;
}

function isSafeHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function UpdateModal({
  open,
  onClose,
  settings,
  onChangeSettings,
  checking,
  error,
  release,
  onCheckNow,
}: UpdateModalProps) {
  if (!open) return null;

  const hasUpdate = release ? compareVersions(APP_VERSION, release.tagName) > 0 : false;
  const formattedTime = settings.lastCheckedAt
    ? new Date(settings.lastCheckedAt).toLocaleString('zh-CN', { hour12: false })
    : '尚未检查';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-dialog-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 id="update-dialog-title" className="text-base font-semibold text-slate-900">
              软件版本与自动更新
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              当前版本：<span className="font-mono text-slate-800">{APP_VERSION}</span>
              <span className="mx-1.5 text-slate-300">·</span>
              上次检查：{formattedTime}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto studio-scroll">
          <div className="space-y-2">
            <label htmlFor="update-repo-input" className="block text-xs font-medium text-slate-700">
              GitHub 发布仓库（owner/repo）
            </label>
            <div className="flex gap-2">
              <input
                id="update-repo-input"
                value={settings.repo}
                onChange={(e) => onChangeSettings({ ...settings, repo: e.target.value })}
                placeholder="例如：yourname/treeforge"
                className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
              <button
                type="button"
                onClick={onCheckNow}
                disabled={checking || !settings.repo.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>{checking ? '检查中...' : '检查更新'}</span>
              </button>
            </div>
            <label className="inline-flex items-center gap-2 pt-1 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.autoCheck}
                onChange={(e) => onChangeSettings({ ...settings, autoCheck: e.target.checked })}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>应用启动时自动检查 GitHub Releases 新版本</span>
            </label>
          </div>

          {error && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {release && !error && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    {hasUpdate ? (
                      <Download className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <span>
                      {hasUpdate
                        ? `发现新版本：${release.tagName}`
                        : `当前已是最新版本（${release.tagName}）`}
                    </span>
                  </div>
                  {release.publishedAt && (
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      发布于 {new Date(release.publishedAt).toLocaleString('zh-CN', { hour12: false })}
                    </div>
                  )}
                </div>
                {isSafeHttpsUrl(release.htmlUrl) && (
                  <a
                    href={release.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                  >
                    <span>Release 页</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700">更新日志 (Changelog)</div>
                <pre className="bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed p-3 rounded-lg max-h-48 overflow-y-auto whitespace-pre-wrap break-words studio-scroll">
                  {release.body}
                </pre>
              </div>

              {release.apkAsset && isSafeHttpsUrl(release.apkAsset.downloadUrl) && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <div className="text-xs text-slate-600 font-mono truncate tabular-nums">
                    {release.apkAsset.name} · {formatBytes(release.apkAsset.size)}
                  </div>
                  <a
                    href={release.apkAsset.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      hasUpdate
                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                        : 'bg-white border border-slate-300 hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{hasUpdate ? '下载新版 APK' : '重新下载此 APK'}</span>
                  </a>
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                在 Android 设备上下载新版 APK 后，点击通知栏或文件管理器中的安装包即可覆盖升级（需保持相同的调试签名）。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
