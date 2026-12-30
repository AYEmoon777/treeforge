import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileCode2,
  GitMerge,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { KERNEL_STRATEGIES } from '../lib/kernelGenerator.ts';
import type {
  AndroidVersionSpec,
  CustomRomSpec,
  DeviceProfile,
  KernelFeatureOptions,
  KernelStrategy,
  KernelUpgradeResult,
} from '../types/studio.ts';

interface KernelUpgradeViewProps {
  device: DeviceProfile;
  rom: CustomRomSpec;
  androidVersion: AndroidVersionSpec;
  strategy: KernelStrategy;
  features: KernelFeatureOptions;
  result: KernelUpgradeResult | null;
  aiLoading: boolean;
  aiError: string | null;
  mergedNotice: string | null;
  onChangeStrategy: (next: KernelStrategy) => void;
  onChangeFeatures: (next: KernelFeatureOptions) => void;
  onGenerateTemplate: () => void;
  onGenerateAi: () => Promise<void>;
  onUpdateFileContent: (path: string, content: string) => void;
  onMergeIntoTree: () => void;
  onNext: () => void;
}

const FEATURE_ITEMS: Array<{
  key: keyof KernelFeatureOptions;
  title: string;
  desc: string;
}> = [
  {
    key: 'ebpfBackport',
    title: 'eBPF / netbpfload 必备项',
    desc: '开启 BPF syscall、JIT、CGROUP_BPF 等网络与流量统计开关（4.9 仍需回移 C 补丁）。',
  },
  {
    key: 'cgroupV2Psi',
    title: 'cgroup v2 与 PSI 压力感知',
    desc: '支持新版 lmkd 与后台调度器准确识别内存/IO 压力。',
  },
  {
    key: 'binderAndMemfd',
    title: 'BinderFS 与 memfd 兼容',
    desc: '为 Android 11+ IPC 与共享内存机制补齐配置项。',
  },
  {
    key: 'zramZstd',
    title: 'zRAM (LZ4 / ZSTD)',
    desc: '适合 4/6 GB 运存老机型均衡缓解杀后台。',
  },
  {
    key: 'erofsReadOnly',
    title: 'EROFS 只读文件系统',
    desc: '兼容较新 AOSP 分支中常见的只读压缩分区方案。',
  },
  {
    key: 'wireguardSupport',
    title: 'WireGuard 内核模块支持',
    desc: '5.6+ 原生自带，4.9/4.14 需额外应用 WireGuard backport 补丁。',
  },
  {
    key: 'clangLlvmBuild',
    title: 'Clang / LLVM 安全编译提示',
    desc: '启用 STACKPROTECTOR_STRONG，并在脚本中预留 LLVM 交叉编译参数。',
  },
];

export function KernelUpgradeView({
  device,
  rom,
  androidVersion,
  strategy,
  features,
  result,
  aiLoading,
  aiError,
  mergedNotice,
  onChangeStrategy,
  onChangeFeatures,
  onGenerateTemplate,
  onGenerateAi,
  onUpdateFileContent,
  onMergeIntoTree,
  onNext,
}: KernelUpgradeViewProps) {
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [copiedFile, setCopiedFile] = useState(false);

  const activeFile = useMemo(() => {
    if (!result || result.files.length === 0) return null;
    return result.files.find((f) => f.path === selectedPath) ?? result.files[0];
  }, [result, selectedPath]);

  const handleCopyActive = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedFile(true);
    window.setTimeout(() => setCopiedFile(false), 1600);
  };

  const handleDownloadActive = () => {
    if (!activeFile) return;
    const filename = activeFile.path.split('/').pop() || 'kernel_file.txt';
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            内核升级与兼容性前置规划
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            在高通 4.9 老机型上，强行把内核大版本跳到 5.x/6.x 通常<strong>不会</strong>减少 HAL 适配，反而会破坏闭源相机、GPU 与基带驱动 ABI。这里提供 3 条真实工程路线及自动生成的检查脚本、<span className="font-mono text-slate-800">defconfig</span> 叠加片段与编译模板。
          </p>
        </div>
        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>下一步：生成预览</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Strategy Selector */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">选择内核升级路线</h2>
          <span className="text-xs font-mono text-slate-500">
            当前已知内核：{device.kernelVersion} → 目标系统：{androidVersion.label}
          </span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {KERNEL_STRATEGIES.map((item) => {
            const active = strategy === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeStrategy(item.id)}
                className={`text-left p-5 rounded-xl border transition-colors flex flex-col gap-2.5 cursor-pointer ${
                  active
                    ? 'bg-blue-50/50 border-blue-500'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                  <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap shrink-0">
                    {item.difficulty}
                  </span>
                </div>
                <div className="text-xs font-mono text-blue-700">{item.targetLabel}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                <div className="mt-auto pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
                  HAL 兼容：{item.halCompatibility}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Feature Checklist + Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-900">目标内核特性配置项</h2>
            <p className="text-xs text-slate-500">勾选后将自动写入 defconfig_overlay.fragment 与兼容性体检脚本。</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onGenerateTemplate}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>标准模板生成</span>
            </button>
            <button
              type="button"
              onClick={onGenerateAi}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{aiLoading ? 'AI 分析生成中...' : 'AI 深度定制内核方案'}</span>
            </button>
            <button
              type="button"
              onClick={onMergeIntoTree}
              disabled={!result}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>合并到导出与 GitHub 列表</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {FEATURE_ITEMS.map((item) => (
            <label
              key={item.key}
              className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 hover:border-slate-300 cursor-pointer select-none transition-colors"
            >
              <input
                type="checkbox"
                checked={features[item.key]}
                onChange={(e) => onChangeFeatures({ ...features, [item.key]: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="space-y-0.5">
                <span className="block text-xs font-medium text-slate-900">{item.title}</span>
                <span className="block text-[11px] text-slate-500 leading-relaxed">{item.desc}</span>
              </span>
            </label>
          ))}
        </div>

        {aiError && (
          <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{aiError}</span>
          </div>
        )}
        {mergedNotice && (
          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
            <Check className="w-4 h-4 shrink-0" />
            <span>{mergedNotice}</span>
          </div>
        )}
      </section>

      {/* Analysis Summary + Generated Kernel Files */}
      {result && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="text-xs text-slate-500">
                {result.mode === 'ai' ? 'AI 深度定制分析' : '标准工程模板'} · {result.targetKernelHint}
              </div>
              <p className="text-sm text-slate-800 leading-relaxed">{result.feasibilityNote}</p>
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
                <strong className="font-semibold text-slate-800">对 HAL / Vendor 的影响：</strong>
                {result.halImpactNote}
              </div>
            </div>

            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>关键风险与执行要点</span>
              </div>
              {result.warnings.length > 0 && (
                <ul className="space-y-1 text-xs text-amber-900 list-disc pl-4 leading-relaxed">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              <ol className="space-y-1 text-xs text-slate-700 list-decimal pl-4 leading-relaxed pt-2 border-t border-slate-100">
                {result.steps.slice(0, 6).map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
          </div>

          {/* File Tree & Code Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 rounded-xl overflow-hidden bg-white">
            <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/60 p-3 space-y-1 max-h-[540px] overflow-y-auto studio-scroll">
              <div className="px-2 py-1 text-[11px] font-semibold text-slate-500">
                kernel_upgrade/（{result.files.length} 个文件）
              </div>
              {result.files.map((file) => {
                const active = activeFile?.path === file.path;
                const shortName = file.path.split('/').pop() || file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white font-medium'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                    title={file.path}
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span className="font-mono truncate">{shortName}</span>
                  </button>
                );
              })}
              <div className="px-2 pt-3 text-[11px] text-slate-500 leading-relaxed">
                当前目标：{device.model} · {rom.name} · {androidVersion.label}
              </div>
            </aside>

            <div className="lg:col-span-8 flex flex-col bg-slate-950 min-h-[420px] max-h-[540px]">
              {activeFile && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900">
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-slate-100 truncate">{activeFile.path}</div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">{activeFile.description}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyActive}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {copiedFile ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedFile ? '已复制' : '复制'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadActive}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>单文件下载</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={activeFile.content}
                    onChange={(e) => onUpdateFileContent(activeFile.path, e.target.value)}
                    spellCheck={false}
                    className="flex-1 w-full bg-slate-950 text-slate-100 font-mono text-xs leading-6 p-4 resize-none focus:outline-none studio-scroll"
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
