import JSZip from 'jszip';
import type {
  AndroidVersionSpec,
  CustomRomSpec,
  DeviceProfile,
  GeneratedFile,
  GenerationResult,
  OptimizationOptions,
} from '../types/studio.ts';

function slugLower(value: string, fallback: string): string {
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return cleaned || fallback;
}

export function resolveRomBranch(rom: CustomRomSpec, android: AndroidVersionSpec): string {
  const num = android.id === '12L' ? '12.1' : android.id;
  const lineageMap: Record<string, string> = {
    '16': '23.0',
    '15': '22.2',
    '14': '21.0',
    '13': '20.0',
    '12L': '19.1',
    '12': '19.0',
    '11': '18.1',
    '10': '17.1',
    '9': '16.0',
    '8.1': '15.1',
  };
  const peMap: Record<string, string> = {
    '14': 'fourteen',
    '13': 'thirteen',
    '12L': 'twelve',
    '12': 'twelve',
    '11': 'eleven',
    '10': 'ten',
    '9': 'pie',
  };
  const paMap: Record<string, string> = {
    '15': 'vauxite',
    '14': 'uvite',
    '13': 'topaz',
    '12L': 'sapphire',
    '11': 'ruby',
    '10': 'quartz',
  };
  const codenameTagMap: Record<string, string> = {
    '16': 'baklava',
    '15': 'vic',
    '14': 'udc',
    '13': 'tiramisu',
    '12L': 'sc-v2',
    '12': 'sc',
    '11': 'r',
  };
  const mkMap: Record<string, string> = {
    '11': 'mkr',
    '10': 'mkq',
    '9': 'mkp',
    '8.1': 'mko-mr1',
  };
  const blissMap: Record<string, string> = {
    '15': 'v',
    '14': 'u',
    '13': 't',
    '12L': 's',
    '11': 'r',
  };

  return rom.branchTemplate
    .replace('{lineage_ver}', lineageMap[android.id] || `${num}.0`)
    .replace('{ver_num}', num)
    .replace('{pe_branch}', peMap[android.id] || `android-${num}`)
    .replace('{pos_branch}', peMap[android.id] || `android-${num}`)
    .replace('{pb_branch}', android.id === '14' ? 'unity' : android.id === '15' ? 'vic' : `android-${num}`)
    .replace('{pa_codename}', paMap[android.id] || `android-${num}`)
    .replace('{codename_tag}', codenameTagMap[android.id] || num)
    .replace('{rising_branch}', peMap[android.id] || num)
    .replace('{cherish_branch}', peMap[android.id] || num)
    .replace('{yaap_branch}', peMap[android.id] || num)
    .replace('{carbon_ver}', String(Math.max(6, Number.parseInt(num, 10) - 4)) + '.0')
    .replace('{aicp_branch}', `${num.charAt(0)}${num.replace('.', '')}`)
    .replace('{havoc_branch}', peMap[android.id] || num)
    .replace('{stag_branch}', peMap[android.id] || num)
    .replace('{bliss_branch}', blissMap[android.id] || num)
    .replace('{mk_branch}', mkMap[android.id] || 'mkq');
}

export function resolveLunchTarget(
  rom: CustomRomSpec,
  device: DeviceProfile,
  android: AndroidVersionSpec,
): string {
  const codename = slugLower(device.codename, 'device');
  if (rom.lunchPattern.includes('{prefix}')) {
    return rom.lunchPattern
      .replace('{prefix}', rom.makefilePrefix)
      .replace('{codename}', codename);
  }
  const base = rom.lunchPattern.replace('{codename}', codename);
  // Newer Android 15/16 AOSP release configs often include release tag (e.g. -bp1a-userdebug)
  if ((android.id === '15' || android.id === '16') && !base.includes('bp1a') && !base.includes('ap') && base.endsWith('-userdebug')) {
    return base.replace('-userdebug', android.id === '16' ? '-bp2a-userdebug' : '-ap4a-userdebug');
  }
  return base;
}

export function generateTemplateTree(
  device: DeviceProfile,
  rom: CustomRomSpec,
  android: AndroidVersionSpec,
  opts: OptimizationOptions,
): GenerationResult {
  const brand = slugLower(device.brand, 'generic');
  const codename = slugLower(device.codename, 'device');
  const platform = slugLower(device.platform, 'qcom');
  const board = slugLower(device.board, platform);
  const branch = resolveRomBranch(rom, android);
  const lunchTarget = resolveLunchTarget(rom, device, android);
  const productName = `${rom.makefilePrefix}_${codename}`;
  const isAb = device.partitionScheme === 'ab-legacy' || device.partitionScheme === 'ab-dynamic';
  const isDynamic = device.partitionScheme === 'ab-dynamic';
  const [resW, resH] = (device.resolution || '1080x2220').split(/[x×]/i).map((v) => v.trim());
  const screenW = Number.parseInt(resW || '1080', 10) || 1080;
  const screenH = Number.parseInt(resH || '2220', 10) || 2220;
  const androidGap = android.apiLevel - device.launchApi;

  const warnings: string[] = [];
  if (rom.status === 'pixel-only' && brand !== 'google') {
    warnings.push(
      `${rom.name} 官方严格仅支持 Google Pixel 机型。${device.model} (${codename}) 缺少自定义 AVB 根密钥重锁、硬件防回滚与 StrongBox 安全芯片，仅可作研究参考，切勿盲目上锁 Bootloader。`,
    );
  }
  if (rom.status === 'archived') {
    warnings.push(
      `${rom.name} 官方项目已归档停更，建议优先参考活跃替代分支（例如 LineageOS / PixelOS / crDroid / Evolution X）。`,
    );
  }
  if (!rom.supportedAndroidIds.includes(android.id)) {
    warnings.push(
      `${rom.name} 目录中未标注对 ${android.label} 的官方分支支持，生成的 manifest 分支名 (${branch}) 需要手动核对上游仓库实际分支。`,
    );
  }
  if (androidGap >= 5) {
    warnings.push(
      `出厂版本（Android ${device.launchAndroid} / API ${device.launchApi}）与目标版本（${android.label} / API ${android.apiLevel}）跨度达 ${androidGap} 个大版本。旧版内核（${device.kernelVersion}）编译高版本通常需要手动回移 eBPF、cgroup、binder 与 AIDL HAL 补丁。`,
    );
  }
  if (!device.kernelRepoHint || device.kernelRepoHint.includes('待核实')) {
    warnings.push(
      `当前尚未指定确定的内核源码仓库（kernel tree），请先检查现有设备树仓库中的 dependencies 文件并补充到 local_manifests/roomservice.xml。`,
    );
  }
  if (device.avbSupport !== 'avb-custom-key' && rom.id === 'grapheneos') {
    warnings.push(`当前设备 AVB 状态为 ${device.avbSupport}，不满足 GrapheneOS 重锁 Bootloader 条件。`);
  }

  const optimizations: string[] = [];
  if (opts.balancedThermal) {
    optimizations.push('保留原厂 thermal-engine 安全温控阈值，避免高负载下过热降频或损伤电池。');
  }
  if (opts.zramTuning) {
    optimizations.push('针对 4/6 GB 运存配置 lz4/zstd zRAM 与 vm.swappiness 参数，缓解后台频繁杀进程。');
  }
  if (opts.dex2oatSpeedProfile) {
    optimizations.push('启用 speed-profile 分级 DEX 预编译，平衡启动流畅度与 /data 分区占用。');
  }
  if (opts.debloatServices) {
    optimizations.push('在 device.mk 与属性中精简非必要的诊断/统计后台服务，降低待机耗电。');
  }
  if (opts.clangLtoHints) {
    optimizations.push('在 BoardConfig.mk 预留 Clang 编译器与安全 LTO 提示（旧 4.9 内核需验证兼容）。');
  }

  const commonVendorPath = `vendor/${rom.vendorNamespace}/config/common_full_phone.mk`;
  const archPrimary =
    device.architecture === 'arm64'
      ? `TARGET_ARCH := arm64\nTARGET_ARCH_VARIANT := armv8-a\nTARGET_CPU_ABI := arm64-v8a\nTARGET_CPU_ABI2 :=\nTARGET_CPU_VARIANT := generic\nTARGET_2ND_ARCH := arm\nTARGET_2ND_ARCH_VARIANT := armv8-a\nTARGET_2ND_CPU_ABI := armeabi-v7a\nTARGET_2ND_CPU_ABI2 := armeabi\nTARGET_2ND_CPU_VARIANT := generic`
      : device.architecture === 'x86_64'
        ? `TARGET_ARCH := x86_64\nTARGET_ARCH_VARIANT := x86_64\nTARGET_CPU_ABI := x86_64`
        : `TARGET_ARCH := arm\nTARGET_ARCH_VARIANT := armv7-a-neon\nTARGET_CPU_ABI := armeabi-v7a`;

  const abConfig = isAb
    ? `AB_OTA_UPDATER := true\nAB_OTA_PARTITIONS += boot system vendor${isDynamic ? ' product system_ext odm' : ''}`
    : `BOARD_BUILD_SYSTEM_ROOT_IMAGE := ${device.partitionScheme === 'a-only-system-as-root' ? 'true' : 'false'}`;

  const dynamicConfig = isDynamic
    ? `\n# Dynamic Partitions (Adjust exact byte sizes from lpdump / stock super partition)\nBOARD_SUPER_PARTITION_SIZE := 9126805504\nBOARD_SUPER_PARTITION_GROUPS := qti_dynamic_partitions\nBOARD_QTI_DYNAMIC_PARTITIONS_SIZE := 9122611200\nBOARD_QTI_DYNAMIC_PARTITIONS_PARTITION_LIST := system system_ext product vendor odm`
    : `\n# Legacy Fixed Partitions (VERIFY EXACT SIZES via /proc/partitions before building!)\nBOARD_BOOTIMAGE_PARTITION_SIZE := 67108864\nBOARD_RECOVERYIMAGE_PARTITION_SIZE := 67108864\nBOARD_SYSTEMIMAGE_PARTITION_SIZE := 3221225472\nBOARD_VENDORIMAGE_PARTITION_SIZE := 1073741824`;

  const files: GeneratedFile[] = [
    {
      path: `device/${brand}/${codename}/AndroidProducts.mk`,
      group: 'device',
      description: '向 Android 构建系统注册产品 Makefile 与 lunch 组合项',
      content: `#
# Generated by TreeForge for ${device.model} (${codename})
# Target: ${rom.name} — ${android.label} (${android.codename})
#

PRODUCT_MAKEFILES := \\
    $(LOCAL_DIR)/${productName}.mk

COMMON_LUNCH_CHOICES := \\
    ${lunchTarget} \\
    ${productName}-user \\
    ${productName}-eng
`,
    },
    {
      path: `device/${brand}/${codename}/${productName}.mk`,
      group: 'device',
      description: `${rom.name} 顶层产品定义文件（继承 device.mk 与 ROM 公共配置）`,
      content: `#
# Product makefile for ${device.model} (${codename})
# ROM: ${rom.name} (${branch})
#

# Inherit from common AOSP telephony configs
$(call inherit-product, $(SRC_TARGET_DIR)/product/core_64_bit.mk)
$(call inherit-product, $(SRC_TARGET_DIR)/product/full_base_telephony.mk)

# Inherit ${rom.name} common phone configuration (verify exact path in ROM source)
$(call inherit-product, ${commonVendorPath})

# Inherit device-specific configuration
$(call inherit-product, device/${brand}/${codename}/device.mk)

# Device identifiers
PRODUCT_DEVICE := ${codename}
PRODUCT_NAME := ${productName}
PRODUCT_BRAND := ${device.brand}
PRODUCT_MODEL := ${device.model}
PRODUCT_MANUFACTURER := ${device.manufacturer}

PRODUCT_GMS_CLIENTID_BASE := android-${brand}

# Boot animation resolution
TARGET_BOOT_ANIMATION_RES := ${screenW}
`,
    },
    {
      path: `device/${brand}/${codename}/BoardConfig.mk`,
      group: 'device',
      description: '架构、分区布局、内核、Treble/AVB 与编译器板级核心配置',
      content: `#
# BoardConfig.mk for ${device.model} (${codename})
# Platform: ${platform} | Launch Android: ${device.launchAndroid} | Target: ${android.label}
#

DEVICE_PATH := device/${brand}/${codename}

# Architecture
${archPrimary}

# Bootloader / Platform
TARGET_BOOTLOADER_BOARD_NAME := ${board}
TARGET_NO_BOOTLOADER := true
TARGET_BOARD_PLATFORM := ${platform}

# Kernel (VERIFY defconfig, base address, pagesize & cmdline against stock boot.img!)
BOARD_KERNEL_BASE := 0x00000000
BOARD_KERNEL_PAGESIZE := 4096
BOARD_KERNEL_IMAGE_NAME := Image.gz-dtb
TARGET_KERNEL_SOURCE := kernel/${brand}/${platform}
TARGET_KERNEL_CONFIG := ${codename}_defconfig
TARGET_KERNEL_CLANG_COMPILE := true${
        opts.clangLtoHints
          ? '\n# Note: Verify ThinLTO / LLD compatibility on legacy 4.9 kernels before enabling\n# TARGET_KERNEL_ADDITIONAL_FLAGS += LLVM=1 LLVM_IAS=1'
          : ''
      }

# Partitions
BOARD_FLASH_BLOCK_SIZE := 262144
${abConfig}
${dynamicConfig}
TARGET_USERIMAGES_USE_EXT4 := true
TARGET_USERIMAGES_USE_F2FS := true
BOARD_VENDORIMAGE_FILE_SYSTEM_TYPE := ext4
TARGET_COPY_OUT_VENDOR := vendor

# Display / Density
TARGET_SCREEN_WIDTH := ${screenW}
TARGET_SCREEN_HEIGHT := ${screenH}

# Treble / VNDK
BOARD_VNDK_VERSION := current
PRODUCT_FULL_TREBLE_OVERRIDE := true

# Verified Boot (AVB)
# WARNING: Do NOT relock bootloader on non-Pixel devices without verified OEM custom key support.
BOARD_AVB_ENABLE := ${device.avbSupport === 'none' ? 'false' : 'true'}
${device.avbSupport === 'avb-custom-key' ? 'BOARD_AVB_ALGORITHM := SHA256_RSA4096' : 'BOARD_AVB_MAKE_VBMETA_IMAGE_ARGS += --flags 3'}

# Recovery
TARGET_RECOVERY_FSTAB := $(DEVICE_PATH)/rootdir/etc/fstab.${platform}
BOARD_INCLUDE_RECOVERY_DTBO := true

# SELinux (Use enforcing only after all denials are resolved during bring-up)
BOARD_SEPOLICY_DIRS += $(DEVICE_PATH)/sepolicy/vendor

# Inherit proprietary vendor board config
include vendor/${brand}/${codename}/BoardConfigVendor.mk
`,
    },
    {
      path: `device/${brand}/${codename}/device.mk`,
      group: 'device',
      description: '硬件特性、产品属性、Overlay、DEX 预编译与 Vendor 引入配置',
      content: `#
# device.mk for ${device.model} (${codename})
#

# Inherit proprietary blobs makefile
$(call inherit-product, vendor/${brand}/${codename}/${codename}-vendor.mk)

# Shipping API level (from stock device)
PRODUCT_SHIPPING_API_LEVEL := ${device.launchApi}

# Screen density
PRODUCT_AAPT_CONFIG := normal
PRODUCT_AAPT_PREF_CONFIG := xxhdpi

# Dynamic / Legacy properties
PRODUCT_COPY_FILES += \\
    $(LOCAL_PATH)/rootdir/etc/fstab.${platform}:$(TARGET_COPY_OUT_VENDOR)/etc/fstab.${platform}

# Audio / Display / Camera / Sensors / RIL packages (adapt to your HAL versions)
PRODUCT_PACKAGES += \\
    android.hardware.audio@6.0-impl \\
    android.hardware.graphics.composer@2.3-service \\
    android.hardware.health@2.1-impl \\
    android.hardware.health@2.1-service \\
    android.hardware.power-service.qti \\
    android.hardware.thermal@2.0-service.qti \\
    android.hardware.usb@1.0-service.basic \\
    android.hardware.wifi@1.0-service

# Properties
PRODUCT_SYSTEM_EXT_PROPERTIES += \\
    ro.sf.lcd_density=${device.densityDpi}
${
  opts.dex2oatSpeedProfile
    ? `
# Safe DEX pre-optimization (balances smooth app launches & storage usage)
PRODUCT_DEX_PREOPT_DEFAULT_COMPILER_FILTER := speed-profile
WITH_DEXPREOPT := true
WITH_DEXPREOPT_BOOT_IMG_AND_SYSTEM_SERVER_ONLY := false
`
    : ''
}${
  opts.debloatServices
    ? `
# Trim unnecessary background telemetry / diagnostics packages
PRODUCT_SYSTEM_DEFAULT_PROPERTIES += \\
    ro.com.android.dataroaming=false \\
    persist.traced.enable=0
`
    : ''
}
# Soong namespaces
PRODUCT_SOONG_NAMESPACES += \\
    $(LOCAL_PATH)
`,
    },
    {
      path: `device/${brand}/${codename}/Android.mk`,
      group: 'device',
      description: '限定设备树仅在目标机型匹配时参与 Make 编译',
      content: `LOCAL_PATH := $(call my-dir)

ifeq ($(TARGET_DEVICE),${codename})
include $(call all-makefiles-under,$(LOCAL_PATH))
endif
`,
    },
    {
      path: `device/${brand}/${codename}/Android.bp`,
      group: 'device',
      description: 'Soong 命名空间声明文件',
      content: `soong_namespace {
}
`,
    },
    {
      path: `device/${brand}/${codename}/system.prop`,
      group: 'device',
      description: '系统级运行时属性与安全调优配置',
      content: `# System properties for ${device.model} (${codename})
ro.sf.lcd_density=${device.densityDpi}
persist.sys.timezone=Asia/Shanghai

# Display / SurfaceFlinger
debug.sf.latch_unsignaled=1
debug.sf.enable_hwc_vds=1

# RIL / Telephony (verify per carrier & modem blobs)
ro.telephony.default_network=22,22
persist.dbg.volte_avail_ovr=1
persist.dbg.vt_avail_ovr=1
persist.dbg.wfc_avail_ovr=1
${
  opts.zramTuning
    ? `
# Balanced memory management for ${device.ramGb}
ro.lmk.use_minfree_levels=true
ro.lmk.kill_heaviest_task=true
`
    : ''
}`,
    },
    {
      path: `device/${brand}/${codename}/vendor.prop`,
      group: 'device',
      description: 'Vendor 层平台属性、音频、温控与电源管理建议参数',
      content: `# Vendor properties for ${device.model} (${codename}) — ${platform}
ro.hardware.egl=adreno
ro.hardware.vulkan=adreno
ro.vendor.qti.soc_model=${platform.toUpperCase()}

# Audio
vendor.audio.feature.a2dp_offload.enable=true
vendor.audio.feature.fluence.enable=true

# Camera
persist.vendor.camera.expose.aux=1

# Battery / Thermal safety
${
  opts.balancedThermal
    ? '# Keep stock thermal-engine profile intact; avoid disabling thermal throttling.\nro.vendor.extension_library=libqti-perfd-client.so'
    : 'ro.vendor.extension_library=libqti-perfd-client.so'
}
${
  opts.zramTuning
    ? '# Tune zRAM ratio carefully in init.*.rc (recommended: 2GB-3GB lz4/zstd for 4-6GB RAM)'
    : ''
}
`,
    },
    {
      path: `device/${brand}/${codename}/proprietary-files.txt`,
      group: 'device',
      description: '闭源驱动提取清单模板（需配合原厂固件或现有 vendor 仓库使用）',
      content: `# Proprietary files starter checklist for ${device.model} (${codename})
# NOTE: Binary blobs are NOT bundled here. Extract them from stock firmware
# or sync from your verified vendor tree: ${device.existingVendorHint || '(provide vendor repo URL)'}

# Audio
vendor/lib64/hw/audio.primary.${platform}.so

# Camera
vendor/lib64/hw/camera.${platform}.so

# Display / Graphics
vendor/lib64/hw/gralloc.${platform}.so
vendor/lib64/hw/hwcomposer.${platform}.so
vendor/lib64/egl/libEGL_adreno.so

# Fingerprint (${device.fingerprintType})
vendor/lib64/hw/fingerprint.goodix.default.so

# RIL / Modem (verify exact library names from stock /vendor)
vendor/lib64/libril-qc-hal-qmi.so

# Sensors & Thermal
vendor/lib64/hw/sensors.${platform}.so
vendor/lib64/hw/thermal.${platform}.so
vendor/etc/thermal-engine.conf
`,
    },
    {
      path: `device/${brand}/${codename}/extract-files.sh`,
      group: 'device',
      description: '从原厂包或已连接的手机 ADB 提取闭源 Vendor 文件的脚本模板',
      content: `#!/bin/bash
#
# Copyright (C) 2026 TreeForge generated scaffold
# Usage: ./extract-files.sh [path/to/stock/dump | adb]
#

set -e

export DEVICE=${codename}
export VENDOR=${brand}
export INITIAL_COPYRIGHT_YEAR=2026

MY_DIR="\${BASH_SOURCE%/*}"
if [[ ! -d "\${MY_DIR}" ]]; then MY_DIR="\${PWD}"; fi

ANDROID_ROOT="\${MY_DIR}/../../.."
HELPER="\${ANDROID_ROOT}/tools/extract-utils/extract_utils.sh"
if [ ! -f "\${HELPER}" ]; then
    echo "Unable to find helper script at \${HELPER}"
    exit 1
fi
source "\${HELPER}"

SRC="\${1:-adb}"
setup_vendor "\${DEVICE}" "\${VENDOR}" "\${ANDROID_ROOT}" false false
extract "\${MY_DIR}/proprietary-files.txt" "\${SRC}"

"\${MY_DIR}/setup-makefiles.sh"
`,
    },
    {
      path: `vendor/${brand}/${codename}/${codename}-vendor.mk`,
      group: 'vendor',
      description: 'Vendor 闭源库拷贝入口 Makefile 骨架',
      content: `#
# Automatically adapted starter vendor makefile for ${device.model} (${codename})
# IMPORTANT: Merge actual PRODUCT_COPY_FILES from your real vendor repo:
#   ${device.existingVendorHint || 'https://github.com/<owner>/android_vendor_' + brand + '_' + codename}
#

PRODUCT_SOONG_NAMESPACES += \\
    vendor/${brand}/${codename}

PRODUCT_COPY_FILES += \\
    # Run device/${brand}/${codename}/extract-files.sh to populate actual blobs
`,
    },
    {
      path: `vendor/${brand}/${codename}/BoardConfigVendor.mk`,
      group: 'vendor',
      description: 'Vendor 板级覆盖配置骨架',
      content: `#
# BoardConfigVendor.mk for ${device.model} (${codename})
#

# Populate vendor-specific board flags here after extracting proprietary blobs.
`,
    },
    {
      path: `local_manifests/roomservice.xml`,
      group: 'manifest',
      description: 'repo 局部清单：自动拉取设备树、Vendor 与内核仓库',
      content: `<?xml version="1.0" encoding="UTF-8"?>
<manifest>
  <!-- Device Tree (update remote/revision to match target branch: ${branch}) -->
  <project
    name="${device.existingDeviceTreeHint ? device.existingDeviceTreeHint.replace('https://github.com/', '') : `YOUR_ORG/android_device_${brand}_${codename}`}"
    path="device/${brand}/${codename}"
    remote="github"
    revision="${branch}" />

  <!-- Proprietary Vendor Blobs -->
  <project
    name="${device.existingVendorHint ? device.existingVendorHint.replace('https://github.com/', '') : `YOUR_ORG/android_vendor_${brand}_${codename}`}"
    path="vendor/${brand}/${codename}"
    remote="github"
    revision="${branch}" />

  <!-- Kernel Source (REQUIRED: replace placeholder with actual ${platform} kernel repo!) -->
  <project
    name="${device.kernelRepoHint && device.kernelRepoHint.startsWith('https://github.com/') ? device.kernelRepoHint.replace('https://github.com/', '') : `YOUR_ORG/android_kernel_${brand}_${platform}`}"
    path="kernel/${brand}/${platform}"
    remote="github"
    revision="${branch}" />
</manifest>
`,
    },
    {
      path: `build_${codename}.sh`,
      group: 'scripts',
      description: `在 Linux 编译机上一键同步与构建 ${rom.name} (${android.label}) 的脚本`,
      content: `#!/usr/bin/env bash
set -euo pipefail

# Recommended host: Ubuntu 22.04/24.04, >= 32 GB RAM, >= 300 GB free NVMe SSD
WORK_DIR="\${HOME}/android/${rom.id}-${android.id}"
MANIFEST_URL="${rom.manifestUrl}"
BRANCH="${branch}"
LUNCH_TARGET="${lunchTarget}"

echo "==> Creating workspace: \${WORK_DIR}"
mkdir -p "\${WORK_DIR}/.repo/local_manifests"
cd "\${WORK_DIR}"

echo "==> Initializing repo manifest"
repo init -u "\${MANIFEST_URL}" -b "\${BRANCH}" --depth=1 --git-lfs

echo "==> Copying roomservice.xml (ensure kernel/device/vendor revisions match)"
# cp /path/to/local_manifests/roomservice.xml "\${WORK_DIR}/.repo/local_manifests/"

echo "==> Syncing source tree"
repo sync -c --no-clone-bundle --optimized-fetch --prune --force-sync -j"$(nproc)"

echo "==> Setting up build environment"
source build/envsetup.sh
lunch "\${LUNCH_TARGET}"

echo "==> Starting build (replace bacon with otapackage/rom target if needed)"
mka bacon -j"$(nproc)"
`,
    },
    {
      path: `PORTING_AUDIT.md`,
      group: 'scripts',
      description: '适配风险审计清单、内核/HAL 迁移检查与安全调优建议',
      content: `# ${device.model} (${codename}) × ${rom.name} (${android.label}) 适配审计清单

## 1. 目标概览
- **设备**：${device.manufacturer} ${device.model} (\`${codename}\`)
- **芯片平台**：${device.soc} (\`${platform}\`)
- **分区方案**：\`${device.partitionScheme}\` | 出厂 Android ${device.launchAndroid} (API ${device.launchApi})
- **目标系统**：${rom.name} — ${android.label} (${android.codename}, API ${android.apiLevel})
- **目标分支（参考）**：\`${branch}\`
- **Lunch 目标（参考）**：\`${lunchTarget}\`

## 2. 必须提前核实的兼容性风险
${warnings.length > 0 ? warnings.map((w) => `- ${w}`).join('\n') : '- 当前配置未发现明显跨代阻断警告，仍建议逐项比对分区表与 SELinux 拒绝日志。'}

## 3. 硬件 Bring-up 核心核对项
1. **分区大小与 fstab**：在 \`BoardConfig.mk\` 中的分区字节数均为占位模板，刷机前必须使用真机 \`/proc/partitions\` 或 \`lpdump\` 实测校准。
2. **内核仓库与 defconfig**：确认 \`kernel/${brand}/${platform}\` 已就位，旧版 \`${device.kernelVersion}\` 升级到 ${android.label} 需核对 \`${android.kernelMinHint}\`。
3. **闭源驱动（Vendor Blobs）**：本工具不打包任何闭源二进制文件，需配合 \`extract-files.sh\` 或现有 vendor 仓库同步。
4. **SELinux 与 AVB**：初次开机调试先排查 \`adb logcat\` / \`dmesg | grep avc\`，非 Pixel 机型请勿用自定义密钥强行重锁 Bootloader。

## 4. 务实的功耗与流畅度调优项
${optimizations.length > 0 ? optimizations.map((o) => `- ${o}`).join('\n') : '- 建议保留原厂温控阈值并按实际运存大小配置 zRAM。'}
- 注意：不存在纯软件“100 倍性能提升”。激进超频或关闭温控会导致明显发热、降频与续航恶化。
`,
    },
  ];

  return {
    files,
    summary: `已为 ${device.model} (${codename}) 生成面向 ${rom.name} · ${android.label} (${android.codename}) 的 ${files.length} 个设备树、Vendor 与构建脚本骨架文件。`,
    warnings,
    optimizations,
    mode: 'template',
    generatedAt: new Date().toISOString(),
  };
}

export async function exportFilesAsZip(files: GeneratedFile[], zipName: string): Promise<void> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path, file.content, {
      unixPermissions: file.path.endsWith('.sh') ? '755' : '644',
    });
  }
  const blob = await zip.generateAsync({ type: 'blob', platform: 'UNIX' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = zipName.endsWith('.zip') ? zipName : `${zipName}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildLocalGitPushScript(
  repoName: string,
  branch: string,
  commitMessage: string,
): string {
  return `#!/usr/bin/env bash
# 解压导出的 ZIP 后，在解压目录内执行即可推送至 GitHub
set -e
git init -b ${branch}
git add .
git commit -m "${commitMessage.replace(/"/g, '\\"')}"
git remote add origin https://github.com/YOUR_USERNAME/${repoName}.git
git push -u origin ${branch}
`;
}
