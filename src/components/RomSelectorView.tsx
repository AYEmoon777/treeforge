import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import { ANDROID_VERSIONS } from '../data/androidVersions.ts';
import {
  CUSTOM_ROMS,
  ROM_CATEGORY_LABELS,
  ROM_STATUS_LABELS,
} from '../data/customRoms.ts';
import { resolveLunchTarget, resolveRomBranch } from '../lib/treeGenerator.ts';
import type {
  AndroidVersionSpec,
  CustomRomSpec,
  DeviceProfile,
  OptimizationOptions,
  RomCategory,
} from '../types/studio.ts';

interface RomSelectorViewProps {
  device: DeviceProfile;
  selectedRom: CustomRomSpec;
  selectedAndroid: AndroidVersionSpec;
  optimizations: OptimizationOptions;
  onSelectRom: (rom: CustomRomSpec) => void;
  onSelectAndroid: (ver: AndroidVersionSpec) => void;
  onChangeOptimizations: (next: OptimizationOptions) => void;
  onNext: () => void;
}

const CATEGORIES: Array<RomCategory | 'all'> = [
  'all',
  'mainstream',
  'pixel-style',
  'privacy',
  'performance',
  'geek-niche',
  'regional',
  'gsi-treble',
];

const GMS_LABELS: Record<CustomRomSpec['gmsFlavor'], string> = {
  vanilla: '纯净无 GApps',
  gapps: '自带 GApps',
  microg: '集成 microG',
  choice: '可选 Vanilla / GApps',
};

export function RomSelectorView({
  device,
  selectedRom,
  selectedAndroid,
  optimizations,
  onSelectRom,
  onSelectAndroid,
  onChangeOptimizations,
  onNext,
}: RomSelectorViewProps) {
  const [category, setCategory] = useState<RomCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [onlySupportedVersion, setOnlySupportedVersion] = useState(false);

  const filteredRoms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CUSTOM_ROMS.filter((rom) => {
      if (category !== 'all' && rom.category !== category) return false;
      if (onlySupportedVersion && !rom.supportedAndroidIds.includes(selectedAndroid.id)) return false;
      if (!q) return true;
      return (
        rom.name.toLowerCase().includes(q) ||
        rom.shortDesc.toLowerCase().includes(q) ||
        rom.highlights.toLowerCase().includes(q) ||
        rom.makefilePrefix.toLowerCase().includes(q)
      );
    });
  }, [category, search, onlySupportedVersion, selectedAndroid.id]);

  const branchPreview = resolveRomBranch(selectedRom, selectedAndroid);
  const lunchPreview = resolveLunchTarget(selectedRom, device, selectedAndroid);
  const versionGap = selectedAndroid.apiLevel - device.launchApi;

  const optItems: Array<{ key: keyof OptimizationOptions; title: string; desc: string }> = [
    {
      key: 'balancedThermal',
      title: '保留原厂安全温控阈值',
      desc: '避免暴力关闭 thermal-engine 导致发热、降频与电池损耗。',
    },
    {
      key: 'zramTuning',
      title: '内存与 zRAM 均衡调优',
      desc: '针对 4/6 GB 运存补充 lz4/zstd 压缩交换与 LMK 提示参数。',
    },
    {
      key: 'dex2oatSpeedProfile',
      title: 'dex2oat 分级预编译',
      desc: '启用 speed-profile，在不大幅膨胀存储占用前提下改善启动流畅度。',
    },
    {
      key: 'debloatServices',
      title: '精简非必要后台诊断服务',
      desc: '关闭冗余追踪与统计项，降低日常待机唤醒与内存占用。',
    },
    {
      key: 'clangLtoHints',
      title: 'Clang / LTO 编译配置提示',
      desc: '在 BoardConfig.mk 预留 LLVM/ThinLTO 参考注释（需按内核版本验证）。',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            选择 Custom ROM 与目标 Android 版本
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            已收录 <span className="font-mono tabular-nums text-slate-900">{CUSTOM_ROMS.length}</span> 款主流、类原生、隐私安全、性能向及极客小众系统，覆盖 Android 8.1 至 Android 16，并自动匹配分支与兼容性提示。
          </p>
        </div>
        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>下一步：生成设备树文件</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Android Version Selector */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">目标 Android 版本</h2>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {selectedAndroid.label} ({selectedAndroid.codename}) · API {selectedAndroid.apiLevel} · {selectedAndroid.aospTagHint}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ANDROID_VERSIONS.map((ver) => {
            const active = ver.id === selectedAndroid.id;
            return (
              <button
                key={ver.id}
                type="button"
                onClick={() => onSelectAndroid(ver)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {ver.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-600">
          <span>
            HAL 架构倾向：<strong className="font-medium text-slate-800">{selectedAndroid.halStyle.toUpperCase()}</strong>
            <span className="mx-2 text-slate-300">·</span>
            内核建议：<span className="font-mono text-slate-700">{selectedAndroid.kernelMinHint}</span>
          </span>
          {versionGap >= 5 && (
            <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              较出厂跨 {versionGap} 个 API 代际，需重点评估内核回移
            </span>
          )}
        </div>
      </section>

      {/* Main Split: Catalog + Selected Summary/Tuning */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Catalog */}
        <section className="lg:col-span-8 space-y-4">
          {/* Search + Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索 ROM 名称、特色或前缀（如 Pixel、Lineage、Graphene、YAAP、MoKee）"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 whitespace-nowrap shrink-0 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlySupportedVersion}
                  onChange={(e) => setOnlySupportedVersion(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>仅显示支持 {selectedAndroid.label}</span>
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {ROM_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ROM Grid */}
          {filteredRoms.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <div className="text-sm font-medium text-slate-800">没有匹配的 Custom ROM</div>
              <p className="text-xs text-slate-500">请清空搜索关键词，或关闭“仅显示支持当前版本”筛选。</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('all');
                  setOnlySupportedVersion(false);
                }}
                className="mt-2 px-4 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
              >
                重置筛选
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredRoms.map((rom) => {
                const active = rom.id === selectedRom.id;
                const supportsVer = rom.supportedAndroidIds.includes(selectedAndroid.id);
                return (
                  <button
                    key={rom.id}
                    type="button"
                    onClick={() => onSelectRom(rom)}
                    className={`text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 cursor-pointer ${
                      active
                        ? 'bg-blue-50/50 border-blue-500'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">{rom.name}</h3>
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                          rom.status === 'active'
                            ? 'text-emerald-700'
                            : rom.status === 'pixel-only'
                              ? 'text-amber-700'
                              : rom.status === 'archived'
                                ? 'text-slate-500'
                                : 'text-blue-700'
                        }`}
                      >
                        {ROM_STATUS_LABELS[rom.status]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{rom.shortDesc}</p>
                    <div className="mt-auto pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 tabular-nums">
                      <span>{ROM_CATEGORY_LABELS[rom.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{GMS_LABELS[rom.gmsFlavor]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{rom.makefilePrefix}_</span>
                      {!supportsVer && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 font-medium">无官方 {selectedAndroid.label} 分支</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Selected ROM Details & Optimization Toggles */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="space-y-1 border-b border-slate-100 pb-3">
              <div className="text-xs text-slate-500">当前选中目标</div>
              <h2 className="text-lg font-semibold text-slate-900">{selectedRom.name}</h2>
              <div className="text-xs text-slate-600">
                {selectedAndroid.label} ({selectedAndroid.codename}) · {ROM_STATUS_LABELS[selectedRom.status]}
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">{selectedRom.highlights}</p>

            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 shrink-0">参考分支</dt>
                <dd className="font-mono text-slate-900 truncate">{branchPreview}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 shrink-0">Lunch 目标</dt>
                <dd className="font-mono text-slate-900 truncate">{lunchPreview}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 shrink-0">GApps 策略</dt>
                <dd className="text-slate-900">{GMS_LABELS[selectedRom.gmsFlavor]}</dd>
              </div>
              <div className="flex flex-col gap-1 pt-1">
                <dt className="text-slate-500">支持版本</dt>
                <dd className="font-mono text-slate-700 leading-relaxed">
                  {selectedRom.supportedAndroidIds.join(' / ')}
                </dd>
              </div>
            </dl>

            {selectedRom.caveats && (
              <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{selectedRom.caveats}</span>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-slate-900">稳妥功耗与流畅度调优项</h3>
              <p className="text-xs text-slate-500">写入生成的 prop 与 Makefile 注释模板中。</p>
            </div>
            <div className="space-y-2.5">
              {optItems.map((item) => (
                <label key={item.key} className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={optimizations[item.key]}
                    onChange={(e) =>
                      onChangeOptimizations({ ...optimizations, [item.key]: e.target.checked })
                    }
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="space-y-0.5">
                    <span className="block text-xs font-medium text-slate-800">{item.title}</span>
                    <span className="block text-[11px] text-slate-500 leading-relaxed">{item.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
