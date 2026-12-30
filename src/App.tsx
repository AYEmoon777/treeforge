import { useCallback, useEffect, useRef, useState } from 'react';
import { ANDROID_VERSIONS, getAndroidVersionById } from './data/androidVersions.ts';
import { getRomById } from './data/customRoms.ts';
import { DEVICE_PRESETS } from './data/devicePresets.ts';
import { generateTemplateTree } from './lib/treeGenerator.ts';
import { generateTemplateKernelPlan } from './lib/kernelGenerator.ts';
import { DeviceProbeView } from './components/DeviceProbeView.tsx';
import { RomSelectorView } from './components/RomSelectorView.tsx';
import { KernelUpgradeView } from './components/KernelUpgradeView.tsx';
import { TreePreviewView } from './components/TreePreviewView.tsx';
import { ExportSyncView } from './components/ExportSyncView.tsx';
import { UpdateModal } from './components/UpdateModal.tsx';
import {
  APP_VERSION,
  compareVersions,
  fetchLatestRelease,
  loadUpdateSettings,
  saveUpdateSettings,
  type ReleaseInfo,
  type UpdateSettings,
} from './lib/appVersion.ts';
import type {
  AndroidVersionSpec,
  CustomRomSpec,
  DeviceProfile,
  GenerationResult,
  GitHubUser,
  KernelFeatureOptions,
  KernelStrategy,
  KernelUpgradeResult,
  OptimizationOptions,
} from './types/studio.ts';

type TabId = 'probe' | 'rom' | 'kernel' | 'preview' | 'export';

const DEFAULT_OPTS: OptimizationOptions = {
  balancedThermal: true,
  zramTuning: true,
  dex2oatSpeedProfile: true,
  debloatServices: true,
  clangLtoHints: false,
};

const DEFAULT_KERNEL_FEATURES: KernelFeatureOptions = {
  ebpfBackport: true,
  cgroupV2Psi: true,
  zramZstd: true,
  wireguardSupport: false,
  clangLlvmBuild: true,
  erofsReadOnly: false,
  binderAndMemfd: true,
};

const STORAGE_KEY = 'treeforge_studio_state_v1';

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        device?: DeviceProfile;
        romId?: string;
        androidId?: string;
        optimizations?: OptimizationOptions;
      };
      return {
        device: parsed.device ?? DEVICE_PRESETS[0],
        rom: getRomById(parsed.romId ?? 'pixelexperience'),
        android: getAndroidVersionById(parsed.androidId ?? '14'),
        optimizations: { ...DEFAULT_OPTS, ...(parsed.optimizations ?? {}) },
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    device: DEVICE_PRESETS[0],
    rom: getRomById('pixelexperience'),
    android: getAndroidVersionById('14'),
    optimizations: DEFAULT_OPTS,
  };
}

const NAV_TABS: Array<{ id: TabId; label: string }> = [
  { id: 'probe', label: '硬件探测' },
  { id: 'rom', label: 'ROM 与版本' },
  { id: 'kernel', label: '内核升级' },
  { id: 'preview', label: '生成预览' },
  { id: 'export', label: '导出与同步' },
];

export default function App() {
  const initial = useRef(loadInitialState()).current;

  const [tab, setTab] = useState<TabId>('probe');
  const [device, setDevice] = useState<DeviceProfile>(initial.device);
  const [selectedRom, setSelectedRom] = useState<CustomRomSpec>(initial.rom);
  const [selectedAndroid, setSelectedAndroid] = useState<AndroidVersionSpec>(initial.android);
  const [optimizations, setOptimizations] = useState<OptimizationOptions>(initial.optimizations);

  const [result, setResult] = useState<GenerationResult | null>(() =>
    generateTemplateTree(initial.device, initial.rom, initial.android, initial.optimizations),
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Kernel upgrade state
  const [kernelStrategy, setKernelStrategy] = useState<KernelStrategy>('backport-lts');
  const [kernelFeatures, setKernelFeatures] = useState<KernelFeatureOptions>(DEFAULT_KERNEL_FEATURES);
  const [kernelResult, setKernelResult] = useState<KernelUpgradeResult | null>(() =>
    generateTemplateKernelPlan(
      initial.device,
      initial.rom,
      initial.android,
      'backport-lts',
      DEFAULT_KERNEL_FEATURES,
    ),
  );
  const [kernelAiLoading, setKernelAiLoading] = useState(false);
  const [kernelAiError, setKernelAiError] = useState<string | null>(null);
  const [kernelMergedNotice, setKernelMergedNotice] = useState<string | null>(null);

  // GitHub OAuth state
  const [githubConnected, setGithubConnected] = useState(false);
  const [githubConfigured, setGithubConfigured] = useState(true);
  const [githubUser, setGithubUser] = useState<GitHubUser | null>(null);
  const [connectingGitHub, setConnectingGitHub] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // In-app GitHub Releases auto-update state
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateSettings, setUpdateSettings] = useState<UpdateSettings>(() => loadUpdateSettings());
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [latestRelease, setLatestRelease] = useState<ReleaseInfo | null>(null);
  const autoCheckDoneRef = useRef(false);

  const handleChangeUpdateSettings = (next: UpdateSettings) => {
    setUpdateSettings(next);
    saveUpdateSettings(next);
  };

  const runUpdateCheck = useCallback(async (repoValue: string, silent = false) => {
    if (!repoValue.trim()) return;
    setCheckingUpdate(true);
    if (!silent) setUpdateError(null);
    try {
      const info = await fetchLatestRelease(repoValue);
      setLatestRelease(info);
      setUpdateError(null);
      const updated = {
        ...loadUpdateSettings(),
        repo: repoValue.trim(),
        lastCheckedAt: new Date().toISOString(),
      };
      setUpdateSettings(updated);
      saveUpdateSettings(updated);
    } catch (err) {
      if (!silent) {
        setUpdateError(err instanceof Error ? err.message : '检查更新失败');
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  useEffect(() => {
    if (autoCheckDoneRef.current) return;
    autoCheckDoneRef.current = true;
    if (updateSettings.autoCheck && updateSettings.repo.trim()) {
      void runUpdateCheck(updateSettings.repo, true);
    }
  }, [runUpdateCheck, updateSettings.autoCheck, updateSettings.repo]);

  const hasAvailableUpdate = latestRelease
    ? compareVersions(APP_VERSION, latestRelease.tagName) > 0
    : false;

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          device,
          romId: selectedRom.id,
          androidId: selectedAndroid.id,
          optimizations,
        }),
      );
    } catch {
      // Ignore storage write errors
    }
  }, [device, selectedRom.id, selectedAndroid.id, optimizations]);

  const checkAuthStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/status', { credentials: 'include' });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        connected: boolean;
        configured: boolean;
        user?: GitHubUser;
      };
      setGithubConnected(data.connected);
      setGithubConfigured(data.configured);
      setGithubUser(data.user ?? null);
    } catch {
      // Keep UI usable when offline
    }
  }, []);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnectingGitHub(false);
        setOauthError(null);
        void checkAuthStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingGitHub(false);
        setOauthError(typeof event.data.error === 'string' ? event.data.error : 'GitHub 授权失败');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [checkAuthStatus]);

  const handleConnectGitHub = async () => {
    setOauthError(null);
    setConnectingGitHub(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || '无法获取 GitHub 授权链接');
      }

      const popup = window.open(data.url, 'github_oauth_popup', 'width=640,height=720');
      if (!popup) {
        setConnectingGitHub(false);
        setOauthError('浏览器拦截了授权弹窗，请允许弹出窗口后重试。');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingGitHub(false);
        void checkAuthStatus();
      }, 500);
    } catch (err) {
      setConnectingGitHub(false);
      setOauthError(err instanceof Error ? err.message : 'GitHub OAuth 初始化失败');
    }
  };

  const handleDisconnectGitHub = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } finally {
      setGithubConnected(false);
      setGithubUser(null);
    }
  };

  const handleGenerateTemplate = () => {
    setAiError(null);
    setResult(generateTemplateTree(device, selectedRom, selectedAndroid, optimizations));
  };

  const handleGenerateAi = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const resp = await fetch('/api/generate/tree', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device,
          rom: selectedRom,
          androidVersion: selectedAndroid,
          optimizations,
        }),
      });
      const data = (await resp.json()) as GenerationResult & { error?: string };
      if (!resp.ok || !Array.isArray(data.files)) {
        throw new Error(data.error || 'AI 生成失败');
      }
      setResult(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 生成请求失败，请检查网络或配置后重试。');
    } finally {
      setAiLoading(false);
    }
  };

  const handleUpdateFileContent = (path: string, content: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        files: prev.files.map((f) => (f.path === path ? { ...f, content } : f)),
      };
    });
  };

  const handleGenerateKernelTemplate = () => {
    setKernelAiError(null);
    setKernelMergedNotice(null);
    setKernelResult(
      generateTemplateKernelPlan(
        device,
        selectedRom,
        selectedAndroid,
        kernelStrategy,
        kernelFeatures,
      ),
    );
  };

  const handleGenerateKernelAi = async () => {
    setKernelAiLoading(true);
    setKernelAiError(null);
    setKernelMergedNotice(null);
    try {
      const resp = await fetch('/api/kernel/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device,
          rom: selectedRom,
          androidVersion: selectedAndroid,
          strategy: kernelStrategy,
          features: kernelFeatures,
        }),
      });
      const data = (await resp.json()) as KernelUpgradeResult & { error?: string };
      if (!resp.ok || !Array.isArray(data.files)) {
        throw new Error(data.error || 'AI 内核方案生成失败');
      }
      setKernelResult(data);
    } catch (err) {
      setKernelAiError(err instanceof Error ? err.message : 'AI 内核规划请求失败，请重试。');
    } finally {
      setKernelAiLoading(false);
    }
  };

  const handleUpdateKernelFile = (path: string, content: string) => {
    setKernelResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        files: prev.files.map((f) => (f.path === path ? { ...f, content } : f)),
      };
    });
  };

  const handleMergeKernelIntoTree = () => {
    if (!kernelResult) return;
    setResult((prev) => {
      const base = prev ?? generateTemplateTree(device, selectedRom, selectedAndroid, optimizations);
      const nonKernelFiles = base.files.filter((f) => !f.path.startsWith('kernel_upgrade/'));
      return {
        ...base,
        files: [...nonKernelFiles, ...kernelResult.files],
        summary: `${base.summary.replace(/（已含.*）/g, '')}（已含 ${kernelResult.files.length} 个 kernel_upgrade 文件）`,
      };
    });
    setKernelMergedNotice(
      `已将 ${kernelResult.files.length} 个 kernel_upgrade/ 文件合并到“生成预览”与“导出 / GitHub 同步”列表中。`,
    );
  };

  const goToKernel = () => {
    setKernelMergedNotice(null);
    setKernelResult(
      generateTemplateKernelPlan(
        device,
        selectedRom,
        selectedAndroid,
        kernelStrategy,
        kernelFeatures,
      ),
    );
    setTab('kernel');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToPreview = () => {
    const base = generateTemplateTree(device, selectedRom, selectedAndroid, optimizations);
    setResult((prev) => {
      const existingKernel = prev?.files.filter((f) => f.path.startsWith('kernel_upgrade/')) ?? [];
      return existingKernel.length > 0
        ? { ...base, files: [...base.files, ...existingKernel] }
        : base;
    });
    setTab('preview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToTab = (next: TabId) => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => goToTab('probe')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            TreeForge
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium h-full">
            {NAV_TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goToTab(item.id)}
                  className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => goToTab('export')}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {githubConnected && githubUser ? `同步 @${githubUser.login}` : '同步 GitHub'}
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center gap-1 overflow-x-auto">
          {NAV_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goToTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Active Target Context Bar (clean unboxed text metadata, zero pills) */}
      <div className="border-b border-slate-200/80 bg-white">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span className="font-semibold text-slate-900">{device.model}</span>
            <span className="font-mono text-slate-500">({device.codename})</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono">{device.platform}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>{selectedRom.name}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>{selectedAndroid.label} ({selectedAndroid.codename})</span>
          </div>
          <div className="text-slate-500">
            目标文件：<span className="font-mono text-slate-800 tabular-nums">{result?.files.length ?? 0}</span> 个骨架配置
          </div>
        </div>
      </div>

      {/* Update available banner (only shown when a newer GitHub Release exists) */}
      {hasAvailableUpdate && latestRelease && (
        <div className="bg-blue-50 border-b border-blue-200">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
            <span>
              发现新版本 <strong className="font-mono font-semibold">{latestRelease.tagName}</strong>（当前 {APP_VERSION}）
            </span>
            <button
              type="button"
              onClick={() => setUpdateModalOpen(true)}
              className="font-medium text-blue-700 hover:text-blue-900 underline cursor-pointer whitespace-nowrap"
            >
              查看更新日志并下载
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8">
        {tab === 'probe' && (
          <DeviceProbeView
            device={device}
            onChangeDevice={setDevice}
            onNext={() => goToTab('rom')}
          />
        )}
        {tab === 'rom' && (
          <RomSelectorView
            device={device}
            selectedRom={selectedRom}
            selectedAndroid={selectedAndroid}
            optimizations={optimizations}
            onSelectRom={setSelectedRom}
            onSelectAndroid={setSelectedAndroid}
            onChangeOptimizations={setOptimizations}
            onNext={goToKernel}
          />
        )}
        {tab === 'kernel' && (
          <KernelUpgradeView
            device={device}
            rom={selectedRom}
            androidVersion={selectedAndroid}
            strategy={kernelStrategy}
            features={kernelFeatures}
            result={kernelResult}
            aiLoading={kernelAiLoading}
            aiError={kernelAiError}
            mergedNotice={kernelMergedNotice}
            onChangeStrategy={(next) => {
              setKernelStrategy(next);
              setKernelMergedNotice(null);
              setKernelResult(
                generateTemplateKernelPlan(device, selectedRom, selectedAndroid, next, kernelFeatures),
              );
            }}
            onChangeFeatures={setKernelFeatures}
            onGenerateTemplate={handleGenerateKernelTemplate}
            onGenerateAi={handleGenerateKernelAi}
            onUpdateFileContent={handleUpdateKernelFile}
            onMergeIntoTree={handleMergeKernelIntoTree}
            onNext={goToPreview}
          />
        )}
        {tab === 'preview' && (
          <TreePreviewView
            device={device}
            rom={selectedRom}
            androidVersion={selectedAndroid}
            optimizations={optimizations}
            result={result}
            onGenerateTemplate={handleGenerateTemplate}
            onGenerateAi={handleGenerateAi}
            aiLoading={aiLoading}
            aiError={aiError}
            onUpdateFileContent={handleUpdateFileContent}
            onNext={() => goToTab('export')}
          />
        )}
        {tab === 'export' && (
          <ExportSyncView
            device={device}
            rom={selectedRom}
            androidVersion={selectedAndroid}
            result={result}
            githubConnected={githubConnected}
            githubConfigured={githubConfigured}
            githubUser={githubUser}
            onConnectGitHub={handleConnectGitHub}
            onDisconnectGitHub={handleDisconnectGitHub}
            connectingGitHub={connectingGitHub}
            oauthError={oauthError}
          />
        )}
      </main>

      {/* Quiet minimal footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
          <span>TreeForge — 仅生成设备树与 Vendor 配置骨架，不包含任何闭源驱动或可直接刷入的 ROM 镜像。</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
            <span>支持 Android 8.1 – {ANDROID_VERSIONS[0].label.replace('Android ', '')}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() => setUpdateModalOpen(true)}
              className="text-slate-700 hover:text-blue-600 transition-colors cursor-pointer whitespace-nowrap"
            >
              {APP_VERSION} · {hasAvailableUpdate ? '有新版本' : '检查更新'}
            </button>
          </div>
        </div>
      </footer>

      <UpdateModal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        settings={updateSettings}
        onChangeSettings={handleChangeUpdateSettings}
        checking={checkingUpdate}
        error={updateError}
        release={latestRelease}
        onCheckNow={() => runUpdateCheck(updateSettings.repo, false)}
      />
    </div>
  );
}
