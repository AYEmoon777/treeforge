import type { DeviceProfile } from '../types/studio.ts';

export const DEVICE_PRESETS: DeviceProfile[] = [
  {
    id: 'meizu-m1852',
    brand: 'meizu',
    manufacturer: 'Meizu',
    model: 'Meizu X8',
    codename: 'm1852',
    soc: 'Qualcomm Snapdragon 710 (SDM710, 10nm)',
    platform: 'sdm710',
    board: 'sdm710',
    architecture: 'arm64',
    cpuTopology: '2× Kryo 360 Gold (2.2 GHz) + 6× Kryo 360 Silver (1.7 GHz)',
    gpu: 'Adreno 616',
    ramGb: '4 GB / 6 GB LPDDR4X',
    storageType: '64 GB / 128 GB UFS 2.0',
    displaySize: '6.15 英寸 IPS LCD',
    resolution: '1080x2220',
    densityDpi: 401,
    batteryMah: 3210,
    launchAndroid: '8.1',
    launchApi: 27,
    currentAndroid: '8.1',
    kernelVersion: '4.9.x (qcom sdm710)',
    kernelRepoHint: '待核实（请检查设备树中的 dependencies 或寻找 sdm710 4.9 内核仓库）',
    existingDeviceTreeHint: 'https://github.com/transaero21/android_device_meizu_m1852',
    existingVendorHint: 'https://github.com/blackrow67/android_vendor_meizu_m1852',
    partitionScheme: 'non-ab-legacy',
    vndkVersion: '27',
    hasNotch: true,
    fingerprintType: '后置电容指纹 (Goodix/FPC)',
    cameraHint: '后置双摄 12MP (f/1.9) + 5MP 景深，前置 20MP (f/2.0)',
    encryptionType: 'fde',
    avbSupport: 'avb-stock-only',
    notes: '魅族 X8 (m1852) 出厂搭载 Android 8.1 Flyme OS，属于早期 Treble 非 A/B 机型；高版本（13/14/15+）移植需重点关注 4.9 内核 BPF/cgroup 回移与旧版 HIDL HAL 兼容性。',
  },
  {
    id: 'xiaomi-beryllium',
    brand: 'xiaomi',
    manufacturer: 'Xiaomi',
    model: 'POCO F1',
    codename: 'beryllium',
    soc: 'Qualcomm Snapdragon 845 (SDM845, 10nm)',
    platform: 'sdm845',
    board: 'sdm845',
    architecture: 'arm64',
    cpuTopology: '4× Kryo 385 Gold (2.8 GHz) + 4× Kryo 385 Silver (1.8 GHz)',
    gpu: 'Adreno 630',
    ramGb: '6 GB / 8 GB LPDDR4X',
    storageType: '64 GB / 128 GB / 256 GB UFS 2.1',
    displaySize: '6.18 英寸 IPS LCD',
    resolution: '1080x2246',
    densityDpi: 403,
    batteryMah: 4000,
    launchAndroid: '8.1',
    launchApi: 27,
    currentAndroid: '10',
    kernelVersion: '4.9.x (sdm845)',
    kernelRepoHint: 'https://github.com/LineageOS/android_kernel_xiaomi_sdm845',
    existingDeviceTreeHint: 'https://github.com/LineageOS/android_device_xiaomi_beryllium',
    existingVendorHint: 'https://github.com/TheMuppets/proprietary_vendor_xiaomi_beryllium',
    partitionScheme: 'non-ab-legacy',
    vndkVersion: '29',
    hasNotch: true,
    fingerprintType: '后置电容指纹 (FPC/Goodix)',
    cameraHint: '后置 12MP (IMX363) + 5MP，前置 20MP + IR 人脸',
    encryptionType: 'fbe',
    avbSupport: 'avb-stock-only',
    notes: '经典刷机神机参考模板，社区维护极佳，可用来对比参考非 A/B 高通 4.9 内核升级到高版本 Android 的移植方案。',
  },
  {
    id: 'oneplus-enchilada',
    brand: 'oneplus',
    manufacturer: 'OnePlus',
    model: 'OnePlus 6',
    codename: 'enchilada',
    soc: 'Qualcomm Snapdragon 845 (SDM845, 10nm)',
    platform: 'sdm845',
    board: 'sdm845',
    architecture: 'arm64',
    cpuTopology: '4× Kryo 385 Gold (2.8 GHz) + 4× Kryo 385 Silver (1.8 GHz)',
    gpu: 'Adreno 630',
    ramGb: '6 GB / 8 GB LPDDR4X',
    storageType: '64 GB / 128 GB / 256 GB UFS 2.1',
    displaySize: '6.28 英寸 Optic AMOLED',
    resolution: '1080x2280',
    densityDpi: 402,
    batteryMah: 3300,
    launchAndroid: '8.1',
    launchApi: 27,
    currentAndroid: '11',
    kernelVersion: '4.9.x (sdm845)',
    kernelRepoHint: 'https://github.com/LineageOS/android_kernel_oneplus_sdm845',
    existingDeviceTreeHint: 'https://github.com/LineageOS/android_device_oneplus_enchilada',
    existingVendorHint: 'https://github.com/TheMuppets/proprietary_vendor_oneplus_enchilada',
    partitionScheme: 'ab-legacy',
    vndkVersion: '30',
    hasNotch: true,
    fingerprintType: '后置电容指纹',
    cameraHint: '后置 16MP (IMX519 OIS) + 20MP，前置 16MP',
    encryptionType: 'fbe',
    avbSupport: 'avb-stock-only',
    notes: 'A/B 双槽位（非动态分区）典型参考模板。',
  },
  {
    id: 'xiaomi-ginkgo',
    brand: 'xiaomi',
    manufacturer: 'Xiaomi',
    model: 'Redmi Note 8',
    codename: 'ginkgo',
    soc: 'Qualcomm Snapdragon 665 (Trinket, 11nm)',
    platform: 'trinket',
    board: 'trinket',
    architecture: 'arm64',
    cpuTopology: '4× Kryo 260 Gold (2.0 GHz) + 4× Kryo 260 Silver (1.8 GHz)',
    gpu: 'Adreno 610',
    ramGb: '4 GB / 6 GB LPDDR4X',
    storageType: '64 GB / 128 GB eMMC 5.1',
    displaySize: '6.3 英寸 IPS LCD',
    resolution: '1080x2340',
    densityDpi: 409,
    batteryMah: 4000,
    launchAndroid: '9',
    launchApi: 28,
    currentAndroid: '11',
    kernelVersion: '4.14.x (trinket)',
    kernelRepoHint: 'https://github.com/LineageOS/android_kernel_xiaomi_sm6125',
    existingDeviceTreeHint: 'https://github.com/LineageOS/android_device_xiaomi_ginkgo',
    existingVendorHint: 'https://github.com/TheMuppets/proprietary_vendor_xiaomi_ginkgo',
    partitionScheme: 'a-only-system-as-root',
    vndkVersion: '30',
    hasNotch: true,
    fingerprintType: '后置电容指纹',
    cameraHint: '后置 48MP 主摄 + 8MP 超广 + 2MP 微距 + 2MP 景深',
    encryptionType: 'fbe',
    avbSupport: 'avb-stock-only',
    notes: '4.14 内核 A-only 系统根目录参考模板，非常适合作为 Android 14/15 社区移植参考。',
  },
  {
    id: 'google-panther',
    brand: 'google',
    manufacturer: 'Google',
    model: 'Pixel 7',
    codename: 'panther',
    soc: 'Google Tensor G2 (5nm)',
    platform: 'gs201',
    board: 'panther',
    architecture: 'arm64',
    cpuTopology: '2× Cortex-X1 (2.85 GHz) + 2× Cortex-A78 + 4× Cortex-A55',
    gpu: 'Mali-G710 MP7',
    ramGb: '8 GB LPDDR5',
    storageType: '128 GB / 256 GB UFS 3.1',
    displaySize: '6.3 英寸 OLED 90Hz',
    resolution: '1080x2400',
    densityDpi: 416,
    batteryMah: 4355,
    launchAndroid: '13',
    launchApi: 33,
    currentAndroid: '15',
    kernelVersion: '5.10.x / 6.1.x GKI',
    kernelRepoHint: 'https://android.googlesource.com/kernel/gs',
    existingDeviceTreeHint: 'https://github.com/LineageOS/android_device_google_panther',
    existingVendorHint: 'https://github.com/TheMuppets/proprietary_vendor_google_panther',
    partitionScheme: 'ab-dynamic',
    vndkVersion: '33',
    hasNotch: true,
    fingerprintType: '屏下光学指纹',
    cameraHint: '后置 50MP 主摄 + 12MP 超广角',
    encryptionType: 'fbe-v2',
    avbSupport: 'avb-custom-key',
    notes: '支持完整自定义 AVB 根密钥重锁与 StrongBox 安全芯片（Titan M2），可官方运行 GrapheneOS 与 CalyxOS。',
  },
];

export const ADB_PROBE_SCRIPT = `#!/usr/bin/env sh
# TreeForge Android Hardware & Software Probe Script
# Usage on PC:    adb shell sh < probe_device.sh > device_probe.txt
# Usage on phone: sh probe_device.sh > /sdcard/device_probe.txt

echo "=== CORE PROPS ==="
for k in \\
  ro.product.brand \\
  ro.product.manufacturer \\
  ro.product.model \\
  ro.product.device \\
  ro.product.name \\
  ro.product.board \\
  ro.board.platform \\
  ro.hardware \\
  ro.hardware.chipname \\
  ro.soc.manufacturer \\
  ro.soc.model \\
  ro.product.cpu.abi \\
  ro.product.cpu.abilist \\
  ro.build.version.release \\
  ro.build.version.sdk \\
  ro.product.first_api_level \\
  ro.vndk.version \\
  ro.treble.enabled \\
  ro.build.ab_update \\
  ro.boot.dynamic_partitions \\
  ro.crypto.state \\
  ro.crypto.type \\
  ro.sf.lcd_density \\
  ro.boot.verifiedbootstate \\
  ro.build.fingerprint; do
  echo "$k=$(getprop "$k")"
done

echo ""
echo "=== KERNEL ==="
uname -a 2>/dev/null || cat /proc/version

echo ""
echo "=== DISPLAY ==="
wm size 2>/dev/null
wm density 2>/dev/null

echo ""
echo "=== CPU & MEMORY ==="
grep -E "model name|Hardware|Processor|CPU architecture" /proc/cpuinfo 2>/dev/null | head -n 12
grep -E "MemTotal|SwapTotal" /proc/meminfo 2>/dev/null

echo ""
echo "=== PARTITIONS ==="
ls -la /dev/block/by-name 2>/dev/null || ls -la /dev/block/bootdevice/by-name 2>/dev/null || cat /proc/partitions 2>/dev/null | head -n 40

echo ""
echo "=== VENDOR HW HALS ==="
ls /vendor/lib64/hw 2>/dev/null | head -n 40
`;

export const SAMPLE_PROBE_M1852 = `=== CORE PROPS ===
ro.product.brand=Meizu
ro.product.manufacturer=Meizu
ro.product.model=Meizu X8
ro.product.device=m1852
ro.product.name=meizu_M1852_CN
ro.product.board=sdm710
ro.board.platform=sdm710
ro.hardware=qcom
ro.product.cpu.abi=arm64-v8a
ro.product.cpu.abilist=arm64-v8a,armeabi-v7a,armeabi
ro.build.version.release=8.1.0
ro.build.version.sdk=27
ro.product.first_api_level=27
ro.vndk.version=27
ro.treble.enabled=true
ro.build.ab_update=
ro.boot.dynamic_partitions=
ro.crypto.state=encrypted
ro.crypto.type=block
ro.sf.lcd_density=401
ro.boot.verifiedbootstate=orange

=== KERNEL ===
Linux localhost 4.9.65-perf #1 SMP PREEMPT armv8l aarch64

=== DISPLAY ===
Physical size: 1080x2220
Physical density: 401

=== CPU & MEMORY ===
Processor       : AArch64 Processor rev 12 (aarch64)
Hardware        : Qualcomm Technologies, Inc SDM710
MemTotal:        3824112 kB
SwapTotal:       2097148 kB

=== VENDOR HW HALS ===
audio.primary.sdm710.so
camera.sdm710.so
fingerprint.goodix.default.so
gralloc.sdm710.so
hwcomposer.sdm710.so
sensors.sdm710.so
thermal.sdm710.so
`;
