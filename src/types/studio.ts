export type PartitionScheme = 'non-ab-legacy' | 'a-only-system-as-root' | 'ab-legacy' | 'ab-dynamic';

export type Architecture = 'arm64' | 'arm' | 'x86_64';

export type RomCategory =
  | 'mainstream'
  | 'pixel-style'
  | 'privacy'
  | 'performance'
  | 'geek-niche'
  | 'regional'
  | 'gsi-treble';

export type RomStatus = 'active' | 'community' | 'archived' | 'pixel-only';

export interface AndroidVersionSpec {
  id: string;
  label: string;
  codename: string;
  apiLevel: number;
  aospTagHint: string;
  kernelMinHint: string;
  halStyle: 'hidl' | 'mixed' | 'aidl';
  notes: string;
}

export interface CustomRomSpec {
  id: string;
  name: string;
  category: RomCategory;
  status: RomStatus;
  shortDesc: string;
  makefilePrefix: string;
  manifestUrl: string;
  branchTemplate: string; // e.g. "lineage-{ver_lineage}" or "{codename_lower}"
  supportedAndroidIds: string[];
  vendorNamespace: string; // e.g. "lineage", "aosp", "evolution"
  lunchPattern: string; // e.g. "{prefix}_{codename}-bp1a-userdebug"
  gmsFlavor: 'vanilla' | 'gapps' | 'microg' | 'choice';
  highlights: string;
  caveats?: string;
}

export interface DeviceProfile {
  id: string;
  brand: string;
  manufacturer: string;
  model: string;
  codename: string;
  soc: string;
  platform: string; // e.g. sdm710
  board: string;
  architecture: Architecture;
  cpuTopology: string;
  gpu: string;
  ramGb: string;
  storageType: string;
  displaySize: string;
  resolution: string;
  densityDpi: number;
  batteryMah: number;
  launchAndroid: string;
  launchApi: number;
  currentAndroid: string;
  kernelVersion: string;
  kernelRepoHint: string;
  existingDeviceTreeHint: string;
  existingVendorHint: string;
  partitionScheme: PartitionScheme;
  vndkVersion: string;
  hasNotch: boolean;
  fingerprintType: string;
  cameraHint: string;
  encryptionType: 'fbe' | 'fde' | 'fbe-v2';
  avbSupport: 'none' | 'avb-stock-only' | 'avb-custom-key';
  notes: string;
}

export interface GeneratedFile {
  path: string;
  content: string;
  description: string;
  group: 'device' | 'vendor' | 'manifest' | 'scripts' | 'kernel';
}

export type KernelStrategy = 'backport-lts' | 'caf-bump-414-419' | 'mainline-research';

export interface KernelFeatureOptions {
  ebpfBackport: boolean;
  cgroupV2Psi: boolean;
  zramZstd: boolean;
  wireguardSupport: boolean;
  clangLlvmBuild: boolean;
  erofsReadOnly: boolean;
  binderAndMemfd: boolean;
}

export interface KernelUpgradeResult {
  strategy: KernelStrategy;
  targetKernelHint: string;
  feasibilityNote: string;
  halImpactNote: string;
  steps: string[];
  warnings: string[];
  files: GeneratedFile[];
  mode: 'template' | 'ai';
  generatedAt: string;
}

export interface OptimizationOptions {
  balancedThermal: boolean;
  zramTuning: boolean;
  dex2oatSpeedProfile: boolean;
  debloatServices: boolean;
  clangLtoHints: boolean;
}

export interface GenerationResult {
  files: GeneratedFile[];
  summary: string;
  warnings: string[];
  optimizations: string[];
  mode: 'template' | 'ai';
  generatedAt: string;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  html_url: string;
}
