import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  Loader2,
  Radar,
  Sparkles,
  Terminal,
  Upload,
  Usb,
  AlertCircle,
} from 'lucide-react';
import { DEVICE_PRESETS, SAMPLE_PROBE_M1852 } from '../data/devicePresets.ts';
import type { Architecture, DeviceProfile, PartitionScheme } from '../types/studio.ts';

interface DeviceProbeViewProps {
  device: DeviceProfile;
  onChangeDevice: (next: DeviceProfile) => void;
  onNext: () => void;
}

const PARTITION_OPTIONS: Array<{ value: PartitionScheme; label: string }> = [
  { value: 'non-ab-legacy', label: '非 A/B 传统分区 (Oreo/早期 Treble)' },
  { value: 'a-only-system-as-root', label: 'A-only System-as-Root' },
  { value: 'ab-legacy', label: 'A/B 双槽位 (固定分区)' },
  { value: 'ab-dynamic', label: 'A/B + 动态分区 (Super)' },
];

const INLINE_ADB_CMD =
  'adb shell \'getprop | grep -E "ro\\.product\\.(brand|manufacturer|model|device|board)|ro\\.board\\.platform|ro\\.hardware|ro\\.build\\.version\\.(release|sdk)|ro\\.vndk\\.version|ro\\.treble|ro\\.build\\.ab_update|dynamic_partitions|ro\\.crypto|lcd_density|verifiedbootstate"; echo "---"; uname -a; wm size; wm density; grep MemTotal /proc/meminfo; ls /vendor/lib64/hw 2>/dev/null | head -n 30\'';

const TERMUX_INSTALL_API_CMD = 'pkg install -y termux-api';

const TERMUX_PROBE_CMD =
  'if ! command -v termux-clipboard-set >/dev/null 2>&1; then printf "[?] 未检测到 termux-api 命令行组件，是否立即一键安装? [Y/n]: "; read -r ANS; case "${ANS:-Y}" in [Yy]*) pkg install -y termux-api || echo "[!] 安装失败，请检查网络或手动执行 pkg install -y termux-api";; esac; fi; OUT=$(getprop | grep -E "ro\\.product\\.(brand|manufacturer|model|device|board)|ro\\.board\\.platform|ro\\.hardware|ro\\.build\\.version\\.(release|sdk)|ro\\.vndk\\.version|ro\\.treble|ro\\.build\\.ab_update|dynamic_partitions|ro\\.crypto|lcd_density|verifiedbootstate"; echo "---"; uname -a; grep MemTotal /proc/meminfo; ls /vendor/lib64/hw 2>/dev/null | head -n 30); printf "%s\\n" "$OUT" > ~/treeforge_probe.txt; echo "$OUT"; if command -v termux-clipboard-set >/dev/null 2>&1 && printf "%s" "$OUT" | termux-clipboard-set 2>/dev/null; then echo "[OK] 采集完成并已自动复制到剪贴板！请返回 TreeForge 点击「一键粘贴采集结果」。"; else echo "[TIP] 若提示 Termux:API 未安装，请安装 Termux:API 安卓伴侣应用（F-Droid），再手动运行一次；本次结果已保存至 ~/treeforge_probe.txt。"; fi';

const AWAITING_TERM_KEY = 'treeforge_awaiting_terminal_v1';

function getWebGLGpuInfo(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return '浏览器未暴露 WebGL GPU 信息';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    }
    return String(gl.getParameter(gl.RENDERER) || '');
  } catch {
    return '无法读取 WebGL GPU';
  }
}

export function DeviceProbeView({ device, onChangeDevice, onNext }: DeviceProbeViewProps) {
  const [rawProbe, setRawProbe] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [probingSelf, setProbingSelf] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeMessage, setAnalyzeMessage] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [usbMessage, setUsbMessage] = useState<string | null>(null);
  const [awaitingTerminal, setAwaitingTerminal] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(AWAITING_TERM_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [returnedFromTerminal, setReturnedFromTerminal] = useState(false);
  const [terminalTip, setTerminalTip] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible' && awaitingTerminal) {
        setReturnedFromTerminal(true);
      }
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [awaitingTerminal]);

  const handleCopyInlineCmd = async () => {
    await navigator.clipboard.writeText(INLINE_ADB_CMD);
    setCopiedCmd(true);
    window.setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleOpenExternalTerminal = async (pkg: string, label: string) => {
    setAnalyzeError(null);
    setTerminalTip(null);
    try {
      await navigator.clipboard.writeText(TERMUX_PROBE_CMD);
    } catch {
      // Clipboard write may require focus/permission in restricted iframes
    }
    setAwaitingTerminal(true);
    setReturnedFromTerminal(false);
    try {
      sessionStorage.setItem(AWAITING_TERM_KEY, '1');
    } catch {
      // Ignore storage errors
    }

    const isAndroid = /android/i.test(navigator.userAgent);
    if (isAndroid) {
      const intentUrl = `intent://#Intent;package=${pkg};action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;end`;
      const link = document.createElement('a');
      link.href = intentUrl;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTerminalTip(
        `已复制采集命令并尝试唤起 ${label}。打开后长按粘贴并回车运行（若装有 Termux:API 会自动复制输出），完成后返回本页点击「一键粘贴采集结果」。`,
      );
    } else {
      setTerminalTip(
        `已复制采集命令（当前非 Android 设备，请手动打开电脑/手机终端粘贴回车运行）。完成后回到本页点击「一键粘贴采集结果」。`,
      );
    }
  };

  const handlePasteClipboard = async () => {
    setAnalyzeError(null);
    if (!navigator.clipboard?.readText) {
      setAnalyzeError('当前环境不支持自动读取剪贴板，请直接长按下方输入框手动粘贴。');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setAnalyzeError('剪贴板当前为空，请先在终端复制采集输出。');
        return;
      }
      if (
        text.trim() === TERMUX_PROBE_CMD.trim() ||
        text.trim() === INLINE_ADB_CMD.trim() ||
        text.trim() === TERMUX_INSTALL_API_CMD.trim()
      ) {
        setAnalyzeError('剪贴板里仍是命令本身，请先在终端粘贴回车运行并复制输出结果后再点粘贴。');
        return;
      }
      setRawProbe(text.slice(0, 35_000));
      setAwaitingTerminal(false);
      setReturnedFromTerminal(false);
      setTerminalTip(null);
      try {
        sessionStorage.removeItem(AWAITING_TERM_KEY);
      } catch {
        // Ignore storage errors
      }
      setAnalyzeMessage(
        `已从剪贴板一键粘贴 ${text.length} 个字符，请点击下方「智能识别硬件与软件配置」解析。`,
      );
    } catch {
      setAnalyzeError('浏览器拦截了剪贴板读取权限，请允许访问或直接长按下方输入框手动粘贴。');
    }
  };

  const handleDirectSelfProbe = async () => {
    setProbingSelf(true);
    setAnalyzeError(null);
    setAnalyzeMessage(null);
    try {
      const nav = navigator as Navigator & {
        deviceMemory?: number;
        userAgentData?: {
          platform?: string;
          mobile?: boolean;
          getHighEntropyValues?: (hints: string[]) => Promise<Record<string, string>>;
        };
      };

      let uaDetails: Record<string, string> = {};
      if (nav.userAgentData?.getHighEntropyValues) {
        try {
          uaDetails = await nav.userAgentData.getHighEntropyValues([
            'model',
            'platform',
            'platformVersion',
            'architecture',
            'bitness',
          ]);
        } catch {
          uaDetails = {};
        }
      }

      const dpr = window.devicePixelRatio || 1;
      const physW = Math.round(window.screen.width * dpr);
      const physH = Math.round(window.screen.height * dpr);
      const cores = navigator.hardwareConcurrency || 0;
      const memGb = nav.deviceMemory ? `${nav.deviceMemory} GB (浏览器近似值)` : '浏览器未公开';
      const gpu = getWebGLGpuInfo();
      const modelHint = uaDetails.model?.trim() || '';
      const platformHint = uaDetails.platform || nav.userAgentData?.platform || '';
      const androidVerHint = uaDetails.platformVersion || '';

      const lines = [
        '=== IN-APP DIRECT PROBE ===',
        `platform=${platformHint || 'unknown'}`,
        `platformVersion=${androidVerHint || 'unknown'}`,
        `model=${modelHint || 'unknown (sandboxed)'}`,
        `architecture=${uaDetails.architecture || 'unknown'} (${uaDetails.bitness || '?'} bit)`,
        `cpu_logical_cores=${cores || 'unknown'}`,
        `device_memory_approx=${memGb}`,
        `screen_css=${window.screen.width}x${window.screen.height}`,
        `device_pixel_ratio=${dpr}`,
        `screen_physical_est=${physW}x${physH}`,
        `gpu_webgl_renderer=${gpu}`,
        `user_agent=${navigator.userAgent}`,
        '',
        '# 说明：受浏览器/WebView 沙箱安全限制，无法直接读取 ro.board.platform、内核精确版本号、',
        '# 分区布局 (/dev/block/by-name)、VNDK 或 /vendor/lib64/hw。如需补全，可复制上方单行命令',
        '# 在电脑 ADB 或手机 Termux 中运行，将结果粘贴到此处并点击“智能识别”。',
      ];
      setRawProbe(lines.join('\n'));

      const patch: Partial<DeviceProfile> = {
        resolution: `${physW}x${physH}`,
      };
      if (gpu && !gpu.includes('无法读取') && !gpu.includes('未暴露')) {
        patch.gpu = gpu.replace(/^ANGLE\s*\(|\)$/g, '').trim();
      }
      if (nav.deviceMemory) {
        patch.ramGb = `${nav.deviceMemory} GB (近似)`;
      }
      if (cores > 0) {
        patch.cpuTopology = `${cores} 逻辑核心（来自浏览器直接探测）`;
      }
      if (modelHint) {
        patch.model = modelHint;
      }
      if (platformHint.toLowerCase().includes('android') && androidVerHint) {
        patch.currentAndroid = androidVerHint.split('.')[0];
      }
      onChangeDevice({ ...device, ...patch });

      setAnalyzeMessage(
        '已直接采集本机公开硬件参数（分辨率、GPU、核心数、近似内存等）并写入文本框与规格表；底层分区/platform/内核版本受系统沙箱限制，如需补全可复制单行命令粘贴解析。',
      );
    } finally {
      setProbingSelf(false);
    }
  };

  const handleWebUsbProbe = async () => {
    setUsbMessage(null);
    const nav = navigator as Navigator & {
      usb?: {
        requestDevice: (opts: { filters: Array<Record<string, number>> }) => Promise<{
          productName?: string;
          manufacturerName?: string;
          vendorId: number;
          productId: number;
        }>;
      };
    };
    if (!nav.usb) {
      setUsbMessage(
        '当前浏览器不支持 WebUSB 或处于受限预览窗口。可直接使用“一键采集本机参数”，或复制单行命令在终端运行后粘贴输出。',
      );
      return;
    }
    try {
      const usbDevice = await nav.usb.requestDevice({
        filters: [{ classCode: 0xff, subclassCode: 0x42, protocolCode: 0x01 }],
      });
      setUsbMessage(
        `已识别 USB ADB 设备：${usbDevice.manufacturerName || 'Android'} ${usbDevice.productName || 'Device'} (VID: 0x${usbDevice.vendorId.toString(16)}, PID: 0x${usbDevice.productId.toString(16)})。由于沙箱限制无法直接执行 adb shell，请复制单行命令在终端运行并粘贴结果。`,
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'NotFoundError') {
        setUsbMessage('未选择任何 ADB 设备，请确认手机已开启 USB 调试并连接电脑。');
      } else {
        setUsbMessage('当前环境拦截了 WebUSB 访问，建议直接使用“一键采集本机参数”或粘贴终端输出。');
      }
    }
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawProbe(reader.result.slice(0, 35_000));
        setAnalyzeError(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAnalyze = async () => {
    if (!rawProbe.trim()) {
      setAnalyzeError('请先点击“一键采集本机参数”，或粘贴 adb shell / getprop 输出。');
      return;
    }
    setAnalyzing(true);
    setAnalyzeError(null);
    setAnalyzeMessage(null);
    try {
      const resp = await fetch('/api/probe/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: rawProbe }),
      });
      const data = (await resp.json()) as { profile?: Partial<DeviceProfile>; error?: string };
      if (!resp.ok || !data.profile) {
        throw new Error(data.error || '解析失败');
      }
      onChangeDevice({
        ...device,
        ...data.profile,
        id: `probed-${(data.profile.codename || device.codename).toLowerCase()}`,
      });
      setAnalyzeMessage(
        `已完成智能识别：${data.profile.manufacturer || ''} ${data.profile.model || ''} (${data.profile.codename || ''})，请核对下方字段后进入下一步。`,
      );
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : '智能解析请求失败');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateField = <K extends keyof DeviceProfile>(key: K, value: DeviceProfile[K]) => {
    onChangeDevice({ ...device, [key]: value });
  };

  return (
    <div className="space-y-8">
      {/* Section Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            探测或配置目标手机硬件参数
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            可直接在应用内一键采集当前设备基础硬件信息（GPU/分辨率/核心数/近似内存），也可粘贴 <span className="font-mono text-slate-800">adb shell getprop</span> 完整输出进行底层识别。
          </p>
        </div>
        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>下一步：选择 Custom ROM</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Reference Presets Row */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">参考设备模板</h2>
          <span className="text-xs text-slate-500">点击即可载入完整硬件参数与已知仓库线索</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {DEVICE_PRESETS.map((preset) => {
            const active = device.codename.toLowerCase() === preset.codename.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onChangeDevice(preset);
                  setAnalyzeMessage(`已载入参考模板：${preset.model} (${preset.codename})`);
                  setAnalyzeError(null);
                }}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50/60 border-blue-500 text-slate-900'
                    : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
                }`}
              >
                <div className="text-sm font-semibold truncate">{preset.model}</div>
                <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums truncate">
                  {preset.codename} · {preset.platform}
                </div>
                <div className="mt-2 text-xs text-slate-600">
                  Android {preset.launchAndroid} · {preset.partitionScheme === 'ab-dynamic' ? '动态分区' : preset.partitionScheme === 'ab-legacy' ? 'A/B' : '非 A/B'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: Probe Input + Editable Spec Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Smart Probe Input */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">应用内直采与日志解析</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              无需下载脚本文件：可直接采集当前设备公开参数，或复制单行命令在终端提取完整底层属性。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDirectSelfProbe}
              disabled={probingSelf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {probingSelf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
              <span>{probingSelf ? '正在采集...' : '一键采集本机参数'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenExternalTerminal('com.termux', 'Termux')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>打开 Termux 采集</span>
            </button>
            <button
              type="button"
              onClick={handleCopyInlineCmd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCmd ? '已复制命令' : '复制 ADB 命令'}</span>
            </button>
            <button
              type="button"
              onClick={handleWebUsbProbe}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Usb className="w-3.5 h-3.5" />
              <span>检测 USB</span>
            </button>
          </div>

          {(awaitingTerminal || returnedFromTerminal) && (
            <div className="space-y-3 text-xs text-blue-950 bg-blue-50 border border-blue-200 rounded-lg p-3.5">
              <p className="leading-relaxed">
                {returnedFromTerminal
                  ? '欢迎返回！若已在 Termux 完成采集（未装 termux-api 时命令内会提示一键安装），请点击下方「一键粘贴采集结果」。'
                  : terminalTip || '已在外部终端运行采集后，返回本页点击「一键粘贴采集结果」。'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>一键粘贴采集结果</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenExternalTerminal('com.termux', 'Termux')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-200 hover:bg-blue-100/60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>重新运行一次</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(TERMUX_INSTALL_API_CMD);
                      setTerminalTip(
                        '已复制安装命令：pkg install -y termux-api。若系统仍提示 Termux:API 应用缺失，请点击下方 F-Droid 链接安装伴侣应用后再重新运行采集。',
                      );
                    } catch {
                      setTerminalTip('请手动在 Termux 中执行：pkg install -y termux-api');
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-200 hover:bg-blue-100/60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>复制安装 termux-api</span>
                </button>
                <a
                  href="https://f-droid.org/packages/com.termux.api/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center text-[11px] font-medium text-blue-700 hover:text-blue-900 underline whitespace-nowrap"
                >
                  安装 Termux:API 应用 (F-Droid)
                </a>
              </div>
            </div>
          )}

          {!awaitingTerminal && terminalTip && (
            <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
              {terminalTip}
            </div>
          )}

          {usbMessage && (
            <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
              {usbMessage}
            </div>
          )}

          <div className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-all leading-relaxed">
            {INLINE_ADB_CMD}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="raw-probe" className="text-xs font-medium text-slate-700">
                粘贴 getprop / build.prop / 采集文本
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>粘贴剪贴板</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRawProbe(SAMPLE_PROBE_M1852);
                    setAnalyzeError(null);
                  }}
                  className="text-xs text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap cursor-pointer"
                >
                  示例 m1852
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>上传文件</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.prop,.log,.sh"
                  className="hidden"
                  onChange={handleUploadFile}
                />
              </div>
            </div>
            <textarea
              id="raw-probe"
              value={rawProbe}
              onChange={(e) => setRawProbe(e.target.value)}
              rows={11}
              placeholder={'ro.product.model=Meizu X8\nro.product.device=m1852\nro.board.platform=sdm710\nro.build.version.release=8.1.0\n...'}
              className="w-full rounded-lg border border-slate-200 bg-slate-950 text-slate-100 placeholder:text-slate-500 p-3 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 studio-scroll"
            />
          </div>

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{analyzing ? '正在智能识别硬件参数...' : '智能识别硬件与软件配置'}</span>
          </button>

          {analyzeError && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{analyzeError}</span>
            </div>
          )}
          {analyzeMessage && !analyzeError && (
            <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{analyzeMessage}</span>
            </div>
          )}
        </section>

        {/* Right: Editable Structured Hardware Profile */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">当前设备规格档案</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                所有字段均可直接修改，生成设备树与 Vendor 配置时会实时使用这里的参数。
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
              {device.brand}/{device.codename}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="品牌 (brand)">
              <input
                value={device.brand}
                onChange={(e) => updateField('brand', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="制造商 (manufacturer)">
              <input
                value={device.manufacturer}
                onChange={(e) => updateField('manufacturer', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="设备型号 (model)">
              <input
                value={device.model}
                onChange={(e) => updateField('model', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="内部代号 (codename)">
              <input
                value={device.codename}
                onChange={(e) => updateField('codename', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="芯片平台 (platform)">
              <input
                value={device.platform}
                onChange={(e) => updateField('platform', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="架构 (arch)">
              <select
                value={device.architecture}
                onChange={(e) => updateField('architecture', e.target.value as Architecture)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              >
                <option value="arm64">arm64 (aarch64)</option>
                <option value="arm">arm (32-bit)</option>
                <option value="x86_64">x86_64</option>
              </select>
            </Field>
            <Field label="SoC 完整型号" span="sm:col-span-2">
              <input
                value={device.soc}
                onChange={(e) => updateField('soc', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="内核版本">
              <input
                value={device.kernelVersion}
                onChange={(e) => updateField('kernelVersion', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="分区方案" span="sm:col-span-2">
              <select
                value={device.partitionScheme}
                onChange={(e) => updateField('partitionScheme', e.target.value as PartitionScheme)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              >
                {PARTITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="VNDK 版本">
              <input
                value={device.vndkVersion}
                onChange={(e) => updateField('vndkVersion', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="出厂 Android 版本">
              <input
                value={device.launchAndroid}
                onChange={(e) => updateField('launchAndroid', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="出厂 API Level">
              <input
                type="number"
                value={device.launchApi}
                onChange={(e) => updateField('launchApi', Number.parseInt(e.target.value || '27', 10) || 27)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="屏幕分辨率 / DPI">
              <div className="flex gap-2">
                <input
                  value={device.resolution}
                  onChange={(e) => updateField('resolution', e.target.value)}
                  className="w-2/3 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                <input
                  type="number"
                  value={device.densityDpi}
                  onChange={(e) => updateField('densityDpi', Number.parseInt(e.target.value || '401', 10) || 401)}
                  className="w-1/3 px-2 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>
            </Field>
            <Field label="内存规格">
              <input
                value={device.ramGb}
                onChange={(e) => updateField('ramGb', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="电池容量 (mAh)">
              <input
                type="number"
                value={device.batteryMah}
                onChange={(e) => updateField('batteryMah', Number.parseInt(e.target.value || '3210', 10) || 3210)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="AVB 重锁能力">
              <select
                value={device.avbSupport}
                onChange={(e) => updateField('avbSupport', e.target.value as DeviceProfile['avbSupport'])}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              >
                <option value="avb-stock-only">仅原厂密钥 (不可自定义重锁)</option>
                <option value="avb-custom-key">支持自定义 AVB 根密钥</option>
                <option value="none">不支持 / 已关闭</option>
              </select>
            </Field>
            <Field label="现有 Device Tree 仓库线索" span="sm:col-span-3">
              <input
                value={device.existingDeviceTreeHint}
                onChange={(e) => updateField('existingDeviceTreeHint', e.target.value)}
                placeholder="https://github.com/..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="现有 Vendor 仓库线索" span="sm:col-span-3">
              <input
                value={device.existingVendorHint}
                onChange={(e) => updateField('existingVendorHint', e.target.value)}
                placeholder="https://github.com/..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
            <Field label="内核源码仓库线索 (Kernel Tree)" span="sm:col-span-3">
              <input
                value={device.kernelRepoHint}
                onChange={(e) => updateField('kernelRepoHint', e.target.value)}
                placeholder="https://github.com/..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </Field>
          </div>
        </section>
      </div>
    </div>
  );
}

function Field({
  label,
  span = '',
  children,
}: {
  label: string;
  span?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`space-y-1.5 ${span}`}>
      <label className="block text-xs font-medium text-slate-600">{label}</label>
      {children}
    </div>
  );
}
