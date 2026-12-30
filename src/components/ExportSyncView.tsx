import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Github,
  Loader2,
  LogOut,
  UploadCloud,
} from 'lucide-react';
import {
  buildLocalGitPushScript,
  exportFilesAsZip,
  resolveRomBranch,
} from '../lib/treeGenerator.ts';
import type {
  AndroidVersionSpec,
  CustomRomSpec,
  DeviceProfile,
  GenerationResult,
  GitHubRepoItem,
  GitHubUser,
} from '../types/studio.ts';

interface ExportSyncViewProps {
  device: DeviceProfile;
  rom: CustomRomSpec;
  androidVersion: AndroidVersionSpec;
  result: GenerationResult | null;
  githubConnected: boolean;
  githubConfigured: boolean;
  githubUser: GitHubUser | null;
  onConnectGitHub: () => void;
  onDisconnectGitHub: () => void;
  connectingGitHub: boolean;
  oauthError: string | null;
}

export function ExportSyncView({
  device,
  rom,
  androidVersion,
  result,
  githubConnected,
  githubConfigured,
  githubUser,
  onConnectGitHub,
  onDisconnectGitHub,
  connectingGitHub,
  oauthError,
}: ExportSyncViewProps) {
  const defaultBranch = resolveRomBranch(rom, androidVersion);
  const defaultRepo = `android_device_${device.brand.toLowerCase()}_${device.codename.toLowerCase()}_${rom.id}`;

  const [mode, setMode] = useState<'create' | 'existing'>('create');
  const [repoName, setRepoName] = useState(defaultRepo);
  const [existingFullName, setExistingFullName] = useState('');
  const [branch, setBranch] = useState(defaultBranch);
  const [isPrivate, setIsPrivate] = useState(false);
  const [commitMessage, setCommitMessage] = useState(
    `feat(${device.codename}): scaffold ${rom.name} ${androidVersion.label} device tree & vendor`,
  );
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncSuccess, setSyncSuccess] = useState<{
    repoUrl: string;
    commitUrl: string;
    filesPushed: number;
    branch: string;
  } | null>(null);

  const [exportingZip, setExportingZip] = useState(false);
  const [copiedGitCmd, setCopiedGitCmd] = useState(false);

  useEffect(() => {
    setRepoName(`android_device_${device.brand.toLowerCase()}_${device.codename.toLowerCase()}_${rom.id}`);
    setBranch(resolveRomBranch(rom, androidVersion));
  }, [device.brand, device.codename, rom, androidVersion]);

  useEffect(() => {
    if (!githubConnected) {
      setRepos([]);
      return;
    }
    let cancelled = false;
    setLoadingRepos(true);
    fetch('/api/github/repos', { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) return;
        const data = (await r.json()) as { repos?: GitHubRepoItem[] };
        if (!cancelled && Array.isArray(data.repos)) {
          setRepos(data.repos);
          if (data.repos.length > 0 && !existingFullName) {
            setExistingFullName(data.repos[0].full_name);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRepos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [githubConnected]);

  const handleDownloadZip = async () => {
    if (!result) return;
    setExportingZip(true);
    try {
      await exportFilesAsZip(result.files, `${repoName}.zip`);
    } finally {
      setExportingZip(false);
    }
  };

  const localGitScript = buildLocalGitPushScript(repoName, branch, commitMessage);

  const handleCopyGitScript = async () => {
    await navigator.clipboard.writeText(localGitScript);
    setCopiedGitCmd(true);
    window.setTimeout(() => setCopiedGitCmd(false), 1800);
  };

  const handleSyncToGitHub = async () => {
    if (!result) return;
    setSyncing(true);
    setSyncError(null);
    setSyncSuccess(null);
    try {
      const resp = await fetch('/api/github/sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          repoName,
          existingFullName,
          branch,
          isPrivate,
          commitMessage,
          description: `${device.model} (${device.codename}) ${rom.name} ${androidVersion.label} device tree & vendor scaffolding`,
          files: result.files.map((f) => ({ path: f.path, content: f.content })),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        repoUrl?: string;
        commitUrl?: string;
        filesPushed?: number;
        branch?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || '同步失败');
      }
      setSyncSuccess({
        repoUrl: data.repoUrl || '',
        commitUrl: data.commitUrl || '',
        filesPushed: data.filesPushed || result.files.length,
        branch: data.branch || branch,
      });
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '推送到 GitHub 时出错');
    } finally {
      setSyncing(false);
    }
  };

  const callbackOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="space-y-8">
      <div className="space-y-1.5 max-w-2xl">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
          导出 ZIP 或一键同步到 GitHub
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          导出保留完整 <span className="font-mono text-slate-800">device/</span>、<span className="font-mono text-slate-800">vendor/</span> 与 <span className="font-mono text-slate-800">local_manifests/</span> 目录结构的 ZIP 压缩包，或通过 GitHub OAuth 授权后一键新建仓库并原子提交所有文件。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: ZIP Export & Local Git Script */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">本地导出 ZIP 与推送脚本</h2>
            <p className="text-xs text-slate-500">
              无需授权即可立即下载完整工程目录（包含 {result?.files.length ?? 0} 个文件）。
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={!result || exportingZip}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            {exportingZip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>{exportingZip ? '正在打包...' : `下载 ${repoName}.zip`}</span>
          </button>

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">本地 Git 手动推送命令</span>
              <button
                type="button"
                onClick={handleCopyGitScript}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                {copiedGitCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedGitCmd ? '已复制' : '复制脚本'}</span>
              </button>
            </div>
            <pre className="bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed p-3.5 rounded-lg overflow-x-auto studio-scroll">
              {localGitScript}
            </pre>
          </div>
        </section>

        {/* Right: One-Click GitHub OAuth Sync */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <Github className="w-5 h-5 text-slate-900" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">GitHub 一键同步</h2>
                <p className="text-xs text-slate-500">通过官方 OAuth 弹窗授权，访问令牌仅保存在服务端会话中。</p>
              </div>
            </div>

            {githubConnected && githubUser ? (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <img
                    src={githubUser.avatar_url}
                    alt={githubUser.login}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full border border-slate-200"
                  />
                  <span className="font-medium text-slate-900">{githubUser.login}</span>
                </div>
                <button
                  type="button"
                  onClick={onDisconnectGitHub}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>断开</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onConnectGitHub}
                disabled={connectingGitHub}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {connectingGitHub ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Github className="w-3.5 h-3.5" />}
                <span>{connectingGitHub ? '等待授权...' : '连接 GitHub 账号'}</span>
              </button>
            )}
          </div>

          {oauthError && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{oauthError}</span>
            </div>
          )}

          {!githubConfigured && !githubConnected && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs text-slate-600 leading-relaxed">
              <div className="font-semibold text-slate-800">启用在线 OAuth 同步提示</div>
              <p>
                若尚未配置 GitHub OAuth App，请先在 GitHub Developer Settings 创建 OAuth App 并填入当前环境的 <span className="font-mono">Settings &gt; Secrets</span>（<span className="font-mono">GITHUB_CLIENT_ID</span> / <span className="font-mono">GITHUB_CLIENT_SECRET</span>）：
              </p>
              <div className="font-mono text-[11px] bg-white border border-slate-200 rounded px-2.5 py-1.5 text-slate-800 break-all">
                {callbackOrigin}/auth/callback
              </div>
              <p>在未配置前，你仍可使用左侧“下载 ZIP”与本地 Git 命令随时推送。</p>
            </div>
          )}

          {/* Repo Config Form */}
          <div className="space-y-4">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('create')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'create' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                新建仓库并推送
              </button>
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'existing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                推送到已有仓库
              </button>
            </div>

            {mode === 'create' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600">新仓库名称</label>
                  <input
                    value={repoName}
                    onChange={(e) => setRepoName(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600">目标分支</label>
                  <input
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isPrivate}
                      onChange={(e) => setIsPrivate(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>设为私有仓库 (Private)</span>
                  </label>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600">选择已有仓库</label>
                  {loadingRepos ? (
                    <div className="px-3 py-2 text-xs text-slate-500 border border-slate-200 rounded-lg">
                      正在加载仓库列表...
                    </div>
                  ) : repos.length > 0 ? (
                    <select
                      value={existingFullName}
                      onChange={(e) => setExistingFullName(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    >
                      {repos.map((r) => (
                        <option key={r.id} value={r.full_name}>
                          {r.full_name} {r.private ? '(私有)' : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={existingFullName}
                      onChange={(e) => setExistingFullName(e.target.value)}
                      placeholder="owner/repo"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600">目标分支</label>
                  <input
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600">Commit 提交说明</label>
              <input
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={handleSyncToGitHub}
              disabled={!githubConnected || !result || syncing}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-45 rounded-lg transition-colors cursor-pointer"
            >
              {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>
                {syncing
                  ? '正在推送文件至 GitHub...'
                  : `一键同步 ${result?.files.length ?? 0} 个文件到 GitHub`}
              </span>
            </button>

            {syncError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{syncError}</span>
              </div>
            )}

            {syncSuccess && (
              <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Check className="w-4 h-4 text-emerald-700" />
                  <span>已成功推送 {syncSuccess.filesPushed} 个文件到分支 {syncSuccess.branch}</span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <a
                    href={syncSuccess.repoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-800 underline hover:text-emerald-950 font-medium"
                  >
                    <span>打开仓库</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={syncSuccess.commitUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-800 underline hover:text-emerald-950 font-medium"
                  >
                    <span>查看本次 Commit</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
