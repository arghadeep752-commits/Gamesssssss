#!/usr/bin/env bash
# Builds verdland-deploy from the unmodified wimlib, ntfs-3g and hivex releases.
#   build.sh android   arm64 binary for the APK (needs ANDROID_NDK_HOME)
#   build.sh host      binary for this computer, used by the tests
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
target="${1:-android}"
work="${VERDLAND_DEPLOY_WORK:-$here/.build}"
mkdir -p "$work/$target"
get() { [ -f "$work/$2" ] || curl -fsSL -o "$work/$2" "$1"; echo "$3  $work/$2" | sha256sum -c --quiet -; }
get https://wimlib.net/downloads/wimlib-1.14.5.tar.gz wimlib.tar.gz 84221a3abd5b91228f15f8e6065c335a336237b5738197b75bf419eea561a194
get https://download.tuxera.com/opensource/ntfs-3g_ntfsprogs-2022.10.3.tgz ntfs-3g.tar.gz f20e36ee68074b845e3629e6bced4706ad053804cbaf062fbae60738f854170c
get https://download.libguestfs.org/hivex/hivex-1.3.24.tar.gz hivex.tar.gz a52fa45cecc9a78adb2d28605d68261e4f1fd4514a778a5473013d2ccc8a193c
cd "$work/$target"
[ -d hivex-1.3.24 ] || tar xzf ../hivex.tar.gz
[ -d wimlib-1.14.5 ] || tar xzf ../wimlib.tar.gz
[ -d ntfs-3g_ntfsprogs-2022.10.3 ] || tar xzf ../ntfs-3g.tar.gz

export CFLAGS="-O2 -fPIC -U_FORTIFY_SOURCE -D_FILE_OFFSET_BITS=64 -DHAVE_FFS=1"
if [ "$target" = android ]; then
  bin="$(echo "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME}"/toolchains/llvm/prebuilt/*/bin)"
  export CC="$bin/aarch64-linux-android28-clang" AR="$bin/llvm-ar" RANLIB="$bin/llvm-ranlib" STRIP="$bin/llvm-strip"
  host=(--host=aarch64-linux-android)
  link=(-pie -Wl,-z,max-page-size=16384 -llog)
  out="$here/../app/src/main/jniLibs/arm64-v8a/libverdland_deploy.so"
else
  export CC="${CC:-cc}" STRIP=strip
  host=()
  link=(-lpthread -luuid)
  out="$work/verdland-deploy"
fi

ntfs="$PWD/ntfs-3g_ntfsprogs-2022.10.3"
if [ ! -f "$ntfs/libntfs-3g/.libs/libntfs-3g.a" ]; then
  (cd "$ntfs"
   ./configure "${host[@]}" --disable-shared --enable-static --disable-ntfs-3g --disable-plugins --disable-crypto --disable-library --enable-ntfsprogs
   make -j"$(nproc)" -C libntfs-3g) > ntfs.log 2>&1 || { tail -30 ntfs.log; exit 1; }
fi
wim="$PWD/wimlib-1.14.5"
if [ ! -f "$wim/.libs/libwim.a" ]; then
  (cd "$wim"
   LIBNTFS_3G_CFLAGS="-I$ntfs/include -I$ntfs/include/ntfs-3g" LIBNTFS_3G_LIBS="$ntfs/libntfs-3g/.libs/libntfs-3g.a" \
   ./configure "${host[@]}" --disable-shared --enable-static --without-fuse --with-ntfs-3g
   make -j"$(nproc)" libwim.la) > wimlib.log 2>&1 || { tail -30 wimlib.log; exit 1; }
fi

inc=(-I"$ntfs" -I"$ntfs/include" -I"$ntfs/include/ntfs-3g" -I"$wim/include")
objs=()
for f in mkntfs attrdef boot sd utils; do
  def=(); [ $f = mkntfs ] && def=(-Dmain=mkntfs_main)
  $CC $CFLAGS -w -DHAVE_CONFIG_H "${inc[@]}" "${def[@]}" -c "$ntfs/ntfsprogs/$f.c" -o "$f.o"; objs+=("$f.o")
done
$CC $CFLAGS -w -DHAVE_CONFIG_H "${inc[@]}" -c "$here/overlay.c" -o overlay.o; objs+=(overlay.o)
hivex="$PWD/hivex-1.3.24"
mkdir -p hivex-config
printf '#define HAVE_MMAP 1\n#define HAVE_ENDIAN_H 1\n#define HAVE_BYTESWAP_H 1\n#define ICONV_CONST\n#define PACKAGE_VERSION "1.3.24"\n' > hivex-config/config.h
for f in "$hivex"/lib/{handle,node,offset-list,utf16,util,value,visit,write}.c "$hivex"/gnulib/lib/{full-read,full-write,safe-read,safe-write}.c; do
  o="hivex-$(basename "$f" .c).o"
  $CC $CFLAGS -w -D_GNU_SOURCE -include "$here/latin1.h" -Dfull_read=hivex_full_read -Dfull_write=hivex_full_write -Ihivex-config -I"$hivex/include" -I"$hivex/lib" -I"$hivex/gnulib/lib" -c "$f" -o "$o"; objs+=("$o")
done
for f in deploy io_map udf gpt fat32 registry latin1; do
  $CC $CFLAGS -std=gnu11 -Wall -Wextra -Werror -I"$wim/include" -I"$hivex/include" -c "$here/$f.c" -o "$f.o"; objs+=("$f.o")
done
wrap=()
for s in open pread pwrite lseek read; do wrap+=("-Wl,--wrap=$s"); done
[ "$target" = host ] && for s in open64 pread64 pwrite64 lseek64; do wrap+=("-Wl,--wrap=$s"); done
mkdir -p "$(dirname "$out")"
$CC -o "$out" "${objs[@]}" "$wim/.libs/libwim.a" "$ntfs/libntfs-3g/.libs/libntfs-3g.a" "${wrap[@]}" "${link[@]}"
$STRIP "$out"
ls -l "$out"
