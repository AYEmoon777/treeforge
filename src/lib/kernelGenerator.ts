import type {
  AndroidVersionSpec,
  CustomRomSpec,
  DeviceProfile,
  GeneratedFile,
  KernelFeatureOptions,
  KernelStrategy,
  KernelUpgradeResult,
} from '../types/studio.ts';

function slugLower(value: string, fallback: string): string {
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return cleaned || fallback;
}

export const KERNEL_STRATEGIES: Array<{
  id: KernelStrategy;
  title: string;
  targetLabel: string;
  difficulty: string;
  halCompatibility: string;
  summary: string;
  bestFor: string;
}> = [
  {
    id: 'backport-lts',
    title: '4.9 原地升 LTS + 特性回移',
    targetLabel: 'Linux 4.9.337 (LTS) + eBPF/PSI 回移',
    difficulty: '中等（推荐首选）',
    halCompatibility: '高（继续兼容原厂 8.1/9 Vendor HAL）',
    summary:
      '保留原厂 4.9 内核树与闭源驱动 ABI，仅合并 Linux 4.9.x 最新安全补丁，并按目标 Android 版本回移 eBPF、cgroup v2、PSI、memfd 等必需特性。',
    bestFor: '魅族 X8（m1852 / SDM710）等希望保证相机、基带、指纹、快充正常工作并跑上 Android 11–14 的真机日常使用。',
  },
  {
    id: 'caf-bump-414-419',
    title: '跨小代际移植 CAF 4.14 / 4.19',
    targetLabel: 'Linux 4.14 / 4.19 (QCOM CAF)',
    difficulty: '高（资深内核开发者）',
    halCompatibility: '中低（需重新适配 DTS、相机、音频与 Wi-Fi 驱动）',
    summary:
      '基于较新的高通 CAF 分支（如 msm-4.14 / msm-4.19）重新移植设备的 DTS/DTBO、面板、触控、指纹和电源驱动，原生获得更好的 eBPF 与 LLVM 工具链支持。',
    bestFor: '愿意投入较长时间做驱动移植、参考 SDM845/SM7150 社区仓库的进阶开发者。',
  },
  {
    id: 'mainline-research',
    title: '主线内核研究路线（5.x / 6.x）',
    targetLabel: 'Linux 6.x Mainline（非标准 Android Vendor）',
    difficulty: '极高（实验研究）',
    halCompatibility: '不兼容原厂闭源 Vendor（需开源替代或裁剪）',
    summary:
      '放弃老旧高通下游闭源 ABI，转向社区主线 Linux 分支。可彻底摆脱旧内核债，但通常需要长期补齐相机 ISP、基带语音、快充与深度休眠。',
    bestFor: '极客实验、研究 postmarketOS / Linux 移动系统或纯技术探索，不建议作为主力日常安卓机。',
  },
];

export function generateTemplateKernelPlan(
  device: DeviceProfile,
  rom: CustomRomSpec,
  android: AndroidVersionSpec,
  strategy: KernelStrategy,
  features: KernelFeatureOptions,
): KernelUpgradeResult {
  const brand = slugLower(device.brand, 'generic');
  const codename = slugLower(device.codename, 'device');
  const platform = slugLower(device.platform, 'qcom');
  const defconfigName = `${codename}_defconfig`;

  const isLegacy49 = /4\.9|4\.4|3\.18/.test(device.kernelVersion);

  const targetKernelHint =
    strategy === 'backport-lts'
      ? 'Linux 4.9.337 (LTS) + Android eBPF/cgroup 回移'
      : strategy === 'caf-bump-414-419'
        ? 'Linux 4.14 / 4.19 (Qualcomm CAF)'
        : 'Linux 6.x Mainline (社区主线实验分支)';

  const feasibilityNote =
    strategy === 'backport-lts'
      ? `对于当前内核为 ${device.kernelVersion} 的 ${device.model} (${codename})，原地升级到 4.9 LTS 并回移 ${android.label} 必需的内核特性是最现实、翻车概率最低的方案。`
      : strategy === 'caf-bump-414-419'
        ? `跨代升级到 4.14/4.19 并不会“自动免掉 HAL 适配”——相反，你需要同步迁徙 DTS/DTBO、qca_cld3 Wi-Fi 驱动、音频/相机内核接口，并检查原厂闭源用户态库是否还能对上 ioctl。`
        : `直接从 ${device.kernelVersion} 跳到 5.x/6.x 主线或 GKI 无法直接加载原厂 Android ${device.launchAndroid} 闭源驱动（GPU/相机/基带/ISP）。这属于独立的主线研究工程，而非简单的“升级内核省事”。`;

  const halImpactNote =
    strategy === 'backport-lts'
      ? '核心优势：最大限度保留原厂 vendor/lib64/hw 闭源驱动兼容性；缺点：Android 15/16 新版 eBPF 指令集仍可能需要额外回移 netbpfload/cgroup 补丁。'
      : strategy === 'caf-bump-414-419'
        ? '核心影响：需要同步升级或替换 qcom display/audio/camera/wlan 相关 kernel 模块与部分 vendor 属性，前期编译报错和开机卡 logo 排查量显著增加。'
        : '核心影响：完全脱离原厂 Android vendor HAL 体系，适合 Linux 发行版（如 postmarketOS）或无闭源依赖的精简测试。';

  const steps: string[] =
    strategy === 'backport-lts'
      ? [
          `确认 ${device.model} (${codename}) 的真实内核源码仓库与可用 defconfig（默认占位：${defconfigName}），先在原版本上完成一次干净编译并能正常开机。`,
          '运行 kernel_upgrade/check_kernel_compat.sh，检查当前 .config 是否缺少 BPF/cgroup/PSI/memfd 等高版本 Android 必需项。',
          '创建独立 Git 分支，分批合入 linux-4.9.y LTS（最高 4.9.337）或对应平台的 community-backports 提交，每批都要单独验证能否编译开机。',
          '使用 scripts/kconfig/merge_config.sh 将 kernel_upgrade/defconfig_overlay.fragment 合并到基础 defconfig，重新生成并审阅差异。',
          '对比 adb logcat / dmesg 中的 bpf、netd、lmkd、selinux 与 avc 报错，优先修通网络（netbpfload）和存储挂载再调试上层功能。',
          '确认续航、发热（thermal-engine）、相机、指纹、VoLTE 均正常后再合并至你的 ROM 设备树并推上 GitHub。',
        ]
      : strategy === 'caf-bump-414-419'
        ? [
            '选定同平台较近的 CAF 内核基准仓库（例如 SDM710 可参考社区维护的 sm7150/sdm845 4.14/4.19 公开移植分支）。',
            `将旧 4.9 树中与 ${codename} 硬件强相关的 DTS/DTBO、面板时序、触控/指纹/充电 IC 驱动整理成独立清单。`,
            '先只追求“内核编译通过 + UART/pstore/ramoops 可见启动日志 + 亮屏/USB ADB 上线”，不要一开始就尝试修相机和基带。',
            '逐项核对 Wi-Fi (qcacld-3.0)、蓝牙、音频 (techpack/audio) 与 GPU KGSL ABI 是否与现有 vendor blobs 匹配。',
            '用 BoardConfig_kernel.mk.snippet 校准 Clang 工具链、DTBO 打包参数与 BOARD_KERNEL_CMDLINE，再进行 ROM 全量联调。',
          ]
        : [
            '调研 SoC 在 Linux 主线（kernel.org / postmarketOS wiki / sdm845-mainline 社区）上的当前驱动支持矩阵。',
            '为目标设备编写或适配主线 DTS 文件，优先验证串口、时钟、存储、电源管理和 USB gadget。',
            '在无闭源 Android HAL 依赖前提下先用 initramfs / 极简 Linux 环境验证稳定性，避免直接混刷进主力日常分区。',
            '若目标仍是日常使用 Android Custom ROM，请切回“4.9 原地升 LTS + 特性回移”路线。',
          ];

  const warnings: string[] = [];
  if (isLegacy49 && strategy === 'mainline-research') {
    warnings.push(
      `当前设备内核为 ${device.kernelVersion}，无法直接把主线 6.x 内核塞进原有 Android ${device.launchAndroid} vendor 镜像中启动。`,
    );
  }
  if (isLegacy49 && (android.id === '15' || android.id === '16') && strategy === 'backport-lts') {
    warnings.push(
      `${android.label} 对内核 eBPF / netbpfload 版本要求较高，仅靠 defconfig 开关不足以通过，还需向 4.9 内核源码手动回移对应的 BPF C 语言补丁（或改用社区已回移的 4.9/4.14 分支）。`,
    );
  }
  if (strategy === 'caf-bump-414-419') {
    warnings.push(
      '注意：升到 4.14/4.19 可以减少部分高版本 Android 框架层的 BPF/cgroup 补丁，但通常会增加 DTS、Wi-Fi、相机与音频驱动层的工作量，总体工作量并不一定比 4.9 回移更低。',
    );
  }
  if (!device.kernelRepoHint || device.kernelRepoHint.includes('待核实')) {
    warnings.push(
      `尚未填写确切的内核仓库地址，请先在“硬件探测”或设备树仓库依赖文件中核实 kernel/${brand}/${platform} 的实际来源。`,
    );
  }

  // Build defconfig overlay fragment
  const cfgLines: string[] = [
    `# Kernel defconfig overlay fragment generated by TreeForge`,
    `# Device: ${device.model} (${codename}) | Platform: ${platform}`,
    `# Strategy: ${targetKernelHint}`,
    `# Target ROM: ${rom.name} — ${android.label} (API ${android.apiLevel})`,
    `# Apply with: ./scripts/kconfig/merge_config.sh -m arch/arm64/configs/${defconfigName} kernel_upgrade/defconfig_overlay.fragment`,
    '',
  ];

  if (features.ebpfBackport) {
    cfgLines.push(
      '# eBPF / netd / traffic accounting requirements (verify backport patches on 4.9!)',
      'CONFIG_BPF=y',
      'CONFIG_BPF_SYSCALL=y',
      'CONFIG_BPF_JIT=y',
      'CONFIG_CGROUP_BPF=y',
      'CONFIG_NET_CLS_BPF=y',
      'CONFIG_NET_ACT_BPF=y',
      'CONFIG_NETFILTER_XT_MATCH_BPF=y',
      'CONFIG_BPF_EVENTS=y',
      'CONFIG_HAVE_EBPF_JIT=y',
      '',
    );
  }
  if (features.cgroupV2Psi) {
    cfgLines.push(
      '# cgroup v2 & Pressure Stall Information (for lmkd & modern ActivityManager)',
      'CONFIG_CGROUPS=y',
      'CONFIG_CGROUP_SCHED=y',
      'CONFIG_CGROUP_CPUACCT=y',
      'CONFIG_MEMCG=y',
      'CONFIG_PSI=y',
      'CONFIG_PSI_DEFAULT_DISABLED=n',
      '',
    );
  }
  if (features.binderAndMemfd) {
    cfgLines.push(
      '# Binder IPC, ASHMEM & memfd compatibility',
      'CONFIG_ANDROID_BINDER_IPC=y',
      'CONFIG_ANDROID_BINDERFS=y',
      'CONFIG_MEMFD_CREATE=y',
      'CONFIG_TMPFS_POSIX_ACL=y',
      '',
    );
  }
  if (features.zramZstd) {
    cfgLines.push(
      '# Memory compression (zRAM with LZ4/ZSTD — safer than over-aggressive LMK tweaks)',
      'CONFIG_ZRAM=y',
      'CONFIG_ZRAM_WRITEBACK=y',
      'CONFIG_CRYPTO_LZ4=y',
      'CONFIG_CRYPTO_ZSTD=y',
      'CONFIG_ZSTD_COMPRESS=y',
      'CONFIG_ZSTD_DECOMPRESS=y',
      '',
    );
  }
  if (features.erofsReadOnly) {
    cfgLines.push(
      '# EROFS read-only filesystem support (commonly used on newer AOSP builds)',
      'CONFIG_EROFS_FS=y',
      'CONFIG_EROFS_FS_ZIP=y',
      '',
    );
  }
  if (features.wireguardSupport) {
    cfgLines.push(
      '# Built-in WireGuard (supported natively in 5.6+; requires backport patch on 4.9/4.14)',
      'CONFIG_WIREGUARD=y',
      '',
    );
  }
  if (features.clangLlvmBuild) {
    cfgLines.push(
      '# Compiler hardening / safety defaults (test LLD/ThinLTO carefully on 4.9!)',
      'CONFIG_CC_OPTIMIZE_FOR_PERFORMANCE=y',
      'CONFIG_STACKPROTECTOR_STRONG=y',
      '',
    );
  }

  const files: GeneratedFile[] = [
    {
      path: 'kernel_upgrade/KERNEL_MIGRATION_PLAN.md',
      group: 'kernel',
      description: '结合当前机型与目标安卓版本的内核升级路线图、风险说明与分步执行清单',
      content: `# ${device.model} (${codename}) 内核升级与兼容性规划

- **当前已知内核**：\`${device.kernelVersion}\`
- **芯片平台**：${device.soc} (\`${platform}\`)
- **目标系统**：${rom.name} — ${android.label} (${android.codename}, API ${android.apiLevel})
- **选定升级路线**：${targetKernelHint}

## 1. 现实可行性评估
${feasibilityNote}

## 2. 对 HAL 与闭源驱动（Vendor Blobs）的影响
${halImpactNote}

## 3. 分步实施建议
${steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')}

## 4. 关键风险提示
${warnings.length > 0 ? warnings.map((w) => `- ${w}`).join('\n') : '- 建议分小步提交验证，每次修改 defconfig 或合入回移补丁后保留 pstore/ramoops 日志以便排错。'}
`,
    },
    {
      path: 'kernel_upgrade/defconfig_overlay.fragment',
      group: 'kernel',
      description: '可直接通过 merge_config.sh 叠加到基础 defconfig 的内核配置片段',
      content: cfgLines.join('\n'),
    },
    {
      path: 'kernel_upgrade/check_kernel_compat.sh',
      group: 'kernel',
      description: '在本地内核源码目录运行的兼容性体检脚本（扫描缺失的 eBPF/cgroup/PSI 配置与版本）',
      content: `#!/usr/bin/env bash
set -euo pipefail

# Run inside your Android kernel source directory:
#   bash /path/to/kernel_upgrade/check_kernel_compat.sh [path/to/.config]

CFG="\${1:-arch/arm64/configs/${defconfigName}}"
if [ ! -f "\${CFG}" ]; then
  echo "Error: config file not found at \${CFG}"
  exit 1
fi

echo "==> Kernel Makefile version:"
grep -E "^(VERSION|PATCHLEVEL|SUBLEVEL|EXTRAVERSION) =" Makefile 2>/dev/null | head -n 4 || true

echo ""
echo "==> Checking target ${android.label} (API ${android.apiLevel}) related configs in \${CFG}:"
REQUIRED=(
  "CONFIG_BPF"
  "CONFIG_BPF_SYSCALL"
  "CONFIG_BPF_JIT"
  "CONFIG_CGROUP_BPF"
  "CONFIG_NET_CLS_BPF"
  "CONFIG_NET_ACT_BPF"
  "CONFIG_CGROUPS"
  "CONFIG_MEMCG"
  "CONFIG_PSI"
  "CONFIG_ANDROID_BINDER_IPC"
  "CONFIG_ANDROID_BINDERFS"
  "CONFIG_MEMFD_CREATE"
  "CONFIG_ZRAM"
  "CONFIG_CRYPTO_LZ4"
  "CONFIG_CRYPTO_ZSTD"
  "CONFIG_EROFS_FS"
)

MISSING=0
for sym in "\${REQUIRED[@]}"; do
  if grep -qE "^\${sym}=(y|m)" "\${CFG}"; then
    echo "  [OK]      \${sym}"
  else
    echo "  [MISSING] \${sym}  (check if supported by your kernel version or requires backport)"
    MISSING=$((MISSING + 1))
  fi
done

echo ""
echo "==> Done. Missing/unset items: \${MISSING}"
echo "Reminder: enabling CONFIG_BPF* in 4.9 defconfig does NOT replace C-level eBPF backports needed by Android 13-16."
`,
    },
    {
      path: 'kernel_upgrade/build_kernel_clang.sh',
      group: 'kernel',
      description: 'arm64 内核独立交叉编译脚本模板（支持生成 Image.gz-dtb 与快速验证 defconfig）',
      content: `#!/usr/bin/env bash
set -euo pipefail

# Standalone kernel build helper for ${device.model} (${codename})
# Update CLANG_DIR to match your prebuilt AOSP/ZyC/Neutron Clang path.

ARCH="arm64"
DEFCONFIG="${defconfigName}"
OUT_DIR="\${PWD}/out"
CLANG_DIR="\${CLANG_DIR:-\${HOME}/toolchains/clang/bin}"
export PATH="\${CLANG_DIR}:\${PATH}"

echo "==> Step 1: Prepare base defconfig"
make O="\${OUT_DIR}" ARCH="\${ARCH}" "\${DEFCONFIG}"

echo "==> Step 2: Optional — merge TreeForge overlay fragment"
echo "    ./scripts/kconfig/merge_config.sh -O \${OUT_DIR} -m \${OUT_DIR}/.config /path/to/kernel_upgrade/defconfig_overlay.fragment"

echo "==> Step 3: Build kernel image & dtbs"
make -j"$(nproc)" \\
  O="\${OUT_DIR}" \\
  ARCH="\${ARCH}" \\
  CC=clang \\
  CLANG_TRIPLE=aarch64-linux-gnu- \\
  CROSS_COMPILE=aarch64-linux-gnu- \\
  CROSS_COMPILE_ARM32=arm-linux-gnueabi- \\
  Image.gz-dtb

echo "==> Output check:"
ls -lh "\${OUT_DIR}/arch/arm64/boot/Image.gz-dtb" 2>/dev/null || true
`,
    },
    {
      path: 'kernel_upgrade/BoardConfig_kernel.mk.snippet',
      group: 'kernel',
      description: '可合并至设备树 BoardConfig.mk 的内核编译参数片段',
      content: `# Merge into device/${brand}/${codename}/BoardConfig.mk
# Strategy: ${targetKernelHint}

TARGET_KERNEL_SOURCE := kernel/${brand}/${platform}
TARGET_KERNEL_CONFIG := ${defconfigName}
TARGET_KERNEL_ARCH := arm64
TARGET_KERNEL_HEADER_ARCH := arm64
TARGET_KERNEL_IMAGE_NAME := Image.gz-dtb
TARGET_KERNEL_CLANG_COMPILE := true
${
  features.clangLlvmBuild
    ? '# Note: Enable full LLVM=1 only after verifying your kernel tree supports Clang integrated assembler\n# TARGET_KERNEL_ADDITIONAL_FLAGS += LLVM=1 LLVM_IAS=1'
    : ''
}

# Keep legacy recovery/bootimg header flags synced with stock boot.img unpack info
BOARD_KERNEL_PAGESIZE := 4096
BOARD_BOOTIMG_HEADER_VERSION := ${device.launchApi >= 29 ? '2' : '1'}
`,
    },
    {
      path: 'kernel_upgrade/backport_checklist.sh',
      group: 'kernel',
      description: '分阶段管理 LTS 合并、defconfig 叠加与补丁回滚的 Git 工作流参考脚本',
      content: `#!/usr/bin/env bash
# Reference workflow — review commands before running inside your kernel repo.

set -e

echo "1) Create an isolated upgrade branch from your working stock-based branch:"
echo "   git checkout -b upgrade/${codename}-${strategy}"
echo ""
echo "2) Add linux-stable remote (for 4.9 LTS minor upgrades only, NOT major jumps):"
echo "   git remote add stable https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git"
echo "   git fetch --depth=1 stable linux-4.9.y"
echo ""
echo "3) Run compatibility audit before merging changes:"
echo "   bash ../kernel_upgrade/check_kernel_compat.sh arch/arm64/configs/${defconfigName}"
echo ""
echo "4) Merge config fragment safely:"
echo "   ./scripts/kconfig/merge_config.sh -m arch/arm64/configs/${defconfigName} ../kernel_upgrade/defconfig_overlay.fragment"
echo ""
echo "5) Test boot immediately with AnyKernel3 or rebuilt boot.img before stacking more patches!"
`,
    },
  ];

  return {
    strategy,
    targetKernelHint,
    feasibilityNote,
    halImpactNote,
    steps,
    warnings,
    files,
    mode: 'template',
    generatedAt: new Date().toISOString(),
  };
}
