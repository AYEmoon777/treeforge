import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  AndroidVersionSpec,
  CustomRomSpec,
  DeviceProfile,
  GeneratedFile,
  GenerationResult,
  OptimizationOptions,
} from '../types/studio.ts';

interface TreePreviewViewProps {
  device: DeviceProfile;
  rom: CustomRomSpec;
  androidVersion: AndroidVersionSpec;
  optimizations: OptimizationOptions;
  result: GenerationResult | null;
  onGenerateTemplate: () => void;
  onGenerateAi: () => Promise<void>;
  aiLoading: boolean;
  aiError: string | null;
  onUpdateFileContent: (path: string, content: string) => void;
  onNext: () => void;
}

const GROUP_LABELS: Record<GeneratedFile['group'], string> = {
  device: 'Device Tree (设备树)',
  vendor: 'Vendor (闭源配置骨架)',
  manifest: 'Local Manifests (依赖清单)',
  kernel: 'Kernel Upgrade (内核升级方案)',
  scripts: '构建脚本与审计报告',
};

export function TreePreviewView({
  device,
  rom,
  androidVersion,
  result,
  onGenerateTemplate,
  onGenerateAi,
  aiLoading,
  aiError,
  onUpdateFileContent,
  onNext,
}: TreePreviewViewProps) {
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [copiedFile, setCopiedFile] = useState(false);

  const activeFile = useMemo(() => {
    if (!result || result.files.length === 0) return null;
    return result.files.find((f) => f.path === selectedPath) ?? result.files[0];
  }, [result, selectedPath]);

  const groupedFiles = useMemo(() => {
    const groups: Record<GeneratedFile['group'], GeneratedFile[]> = {
      device: [],
      vendor: [],
      manifest: [],
      kernel: [],
      scripts: [],
    };
    if (!result) return groups;
    for (const f of result.files) {
      groups[f.group].push(f);
    }
    return groups;
  }, [result]);

  const handleCopyActive = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedFile(true);
    window.setTimeout(() => setCopiedFile(false), 1600);
  };

  const handleDownloadActive = () => {
    if (!activeFile) return;
    const filename = activeFile.path.split('/').pop() || 'file.txt';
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            生成与审查设备树和 Vendor 文件
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            可随时在“标准模板快速生成”与“AI 深度定制生成”之间切换。所有生成的 Makefile、属性与脚本均可在右侧直接编辑。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGenerateTemplate}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>标准模板重新生成</span>
          </button>
          <button
            type="button"
            onClick={onGenerateAi}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{aiLoading ? 'AI 定制生成中...' : 'AI 深度定制生成'}</span>
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!result}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>导出 / 同步 GitHub</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {aiError && (
        <div className="flex items-start gap-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-4">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">AI 深度定制生成失败</div>
            <p className="mt-0.5 leading-relaxed">{aiError}</p>
          </div>
        </div>
      )}

      {/* Summary + Warnings */}
      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
            <div className="text-xs text-slate-500">
              {result.mode === 'ai' ? 'AI 深度定制生成' : '标准模板生成'} · 共 {result.files.length} 个文件
            </div>
            <p className="text-sm text-slate-800 leading-relaxed">{result.summary}</p>
            <div className="text-[11px] text-slate-500 font-mono">
              {device.brand}/{device.codename} · {rom.name} · {androidVersion.label}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>兼容性与刷机前核对提示（{result.warnings.length}）</span>
            </div>
            {result.warnings.length === 0 ? (
              <p className="text-xs text-slate-600">未检测到明显跨代阻断风险，仍请在编译前核对分区字节大小、kernel defconfig 与 SELinux。</p>
            ) : (
              <ul className="space-y-1 text-xs text-slate-700 leading-relaxed list-disc pl-4">
                {result.warnings.slice(0, 4).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* IDE Split View */}
      {!result ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <div className="text-base font-semibold text-slate-900">尚未生成文件</div>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            点击上方“标准模板重新生成”即时构建骨架，或使用“AI 深度定制生成”结合芯片与目标 ROM 版本生成定制建议。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 rounded-xl overflow-hidden bg-white">
          {/* File Tree */}
          <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/60 max-h-[620px] overflow-y-auto studio-scroll p-3 space-y-4">
            {(['device', 'vendor', 'manifest', 'kernel', 'scripts'] as const).map((groupKey) => {
              const items = groupedFiles[groupKey];
              if (items.length === 0) return null;
              return (
                <div key={groupKey} className="space-y-1">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-slate-500">
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{GROUP_LABELS[groupKey]}</span>
                  </div>
                  <div className="space-y-0.5">
                    {items.map((file) => {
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
                  </div>
                </div>
              );
            })}
          </aside>

          {/* Code Editor */}
          <div className="lg:col-span-8 flex flex-col bg-slate-950 min-h-[480px] max-h-[620px]">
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
      )}
    </div>
  );
}
