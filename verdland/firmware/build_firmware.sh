#!/usr/bin/env bash
# Builds Verdland's UEFI firmware (EDK2 ArmVirtQemu) from the sources in the
# QEMU release tarball, and the variable store that turns Secure Boot on with
# Microsoft's public keys. Both results are committed in the app's assets, so a
# normal app build does not need to run this.
#
# Changes to stock EDK2: the phone-shaped screen mode (ramfb-phone-screen.patch),
# a start screen without log lines (quiet-boot.patch), the boot logo, TPM 2.0,
# Secure Boot and no boot wait.
#
# Needs: aarch64-linux-gnu-gcc, iasl, uuid-dev, python3, nasm, and
#        virt-fw-vars (pip install virt-firmware)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
assets="$here/../app/src/main/assets/engine"
version=11.1.4
sha=2ec793f6eb71425797906837e05f7539df2ba580810d5bcfcbb06f2dc9b07458
work="${1:-$here/.build}"
mkdir -p "$work"
if [ ! -d "$work/edk2" ]; then
  tar="$work/qemu-$version.tar.xz"
  [ -f "$tar" ] || curl -fsSL -o "$tar" "https://download.qemu.org/qemu-$version.tar.xz"
  echo "$sha  $tar" | sha256sum -c -
  tar -xJf "$tar" -C "$work" --strip-components=2 "qemu-$version/roms/edk2"
  for p in "$here"/*.patch; do patch --binary -d "$work/edk2" -p1 < "$p"; done
fi
cd "$work/edk2"
cp "$here/Logo.bmp" MdeModulePkg/Logo/Logo.bmp
export WORKSPACE="$PWD" PACKAGES_PATH="$PWD" GCC_AARCH64_PREFIX=aarch64-linux-gnu- PYTHON_COMMAND=python3
make -s -C BaseTools -j"$(nproc)" > "$work/basetools.log" 2>&1
set --; set +u; . ./edksetup.sh > /dev/null; set -u
build -q -n "$(nproc)" -a AARCH64 -t GCC -b RELEASE -p ArmVirtPkg/ArmVirtQemu.dsc \
  -D SECURE_BOOT_ENABLE=TRUE -D TPM2_ENABLE=TRUE -D TPM2_CONFIG_ENABLE=FALSE -D TPM1_ENABLE=FALSE \
  --pcd gEfiMdePkgTokenSpaceGuid.PcdPlatformBootTimeOut=0 \
  --pcd gEfiMdeModulePkgTokenSpaceGuid.PcdDxeNxMemoryProtectionPolicy=0xC000000000007FD1
fv="$(ls -d Build/ArmVirtQemu-AARCH64/RELEASE_GCC*/FV)"
virt-fw-vars -i "$fv/QEMU_VARS.fd" -o "$work/vars.fd" --enroll-redhat \
  --microsoft-kek all --microsoft-db all --sb > "$work/vars.log" 2>&1
# ".gzip" and not ".gz": Android's packaging tools unpack "*.gz" on their own.
mkdir -p "$assets"
gzip -9nc "$fv/QEMU_EFI.fd" > "$assets/uefi-code.gzip"
gzip -9nc "$work/vars.fd" > "$assets/uefi-vars.gzip"
ls -l "$assets"/uefi-*
