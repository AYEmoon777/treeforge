import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Loader2,
  Sparkles,
  Upload,
  Usb,
  AlertCircle,
} from 'lucide-react';
import { ADB_PROBE_SCRIPT, DEVICE_PRESETS, SAMPLE_PROBE_M1852 } from '../data/devicePresets.ts';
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

export function DeviceProbeView({ device, onChangeDevice, onNext }: DeviceProbeViewProps) {
  const [rawProbe, setRawProbe] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeMessage, setAnalyzeMessage] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const [usbMessage, setUsbMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCopyScript = async () => {
    await navigator.clipboard.writeText(ADB_PROBE_SCRIPT);
    setCopiedScript(true);
    window.setTimeout(() => setCopiedScript(false), 1800);
  };

  const handleDownloadScript = () => {
    const blob = new Blob([ADB_PROBE_SCRIPT], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'probe_device.sh';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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
        '当前浏览器不支持 WebUSB 或处于受限预览窗口。请下载右侧 probe_device.sh，通过电脑 adb shell 或手机 Termux 运行后粘贴输出。',
      );
      return;
    }
    try {
      const usbDevice = await nav.usb.requestDevice({
        filters: [{ classCode: 0xff, subclassCode: 0x42, protocolCode: 0x01 }],
      });
      setUsbMessage(
        `已识别 USB ADB 设备：${usbDevice.manufacturerName || 'Android'} ${usbDevice.productName || 'Device'} (VID: 0x${usbDevice.vendorId.toString(16)}, PID: 0x${usbDevice.productId.toString(16)})。由于浏览器沙箱限制无法直接执行 adb shell 读取 getprop，请在终端运行 probe_device.sh 并粘贴结果进行深度解析。`,
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'NotFoundError') {
        setUsbMessage('未选择任何 ADB 设备，请确认手机已开启 USB 调试并连接电脑。');
      } else {
        setUsbMessage('当前环境拦截了 WebUSB 访问，建议直接使用 probe_device.sh 导出文本并粘贴解析。');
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
      setAnalyzeError('请先粘贴 adb shell / getprop 输出，或点击“填入 m1852 示例输出”。');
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
            上传或粘贴 <span className="font-mono text-slate-800">adb shell getprop</span> 探测日志，自动提取芯片平台、分区方案、内核与 Treble 版本；也可直接载入参考设备模板后按需微调。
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
            <h2 className="text-base font-semibold text-slate-900">智能探测日志解析</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              先用脚本在真机采集参数，再粘贴到下方自动提取结构化配置。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadScript}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下载 probe_device.sh</span>
            </button>
            <button
              type="button"
              onClick={handleCopyScript}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedScript ? '已复制脚本' : '复制采集脚本'}</span>
            </button>
            <button
              type="button"
              onClick={handleWebUsbProbe}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Usb className="w-3.5 h-3.5" />
              <span>检测 USB 设备</span>
            </button>
          </div>

          {usbMessage && (
            <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
              {usbMessage}
            </div>
          )}

          <div className="text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            adb shell sh &lt; probe_device.sh &gt; device_probe.txt
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="raw-probe" className="text-xs font-medium text-slate-700">
                粘贴 getprop / build.prop / 采集文本
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRawProbe(SAMPLE_PROBE_M1852);
                    setAnalyzeError(null);
                  }}
                  className="text-xs text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap cursor-pointer"
                >
                  填入 m1852 示例输出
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
