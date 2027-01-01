// Redirects the file access of wimlib and libntfs-3g, which are linked with
// -Wl,--wrap for these calls and are otherwise unmodified:
//  - the Windows image is read from where it sits inside the ISO, so a 7 GB
//    file never has to be unpacked first;
//  - the NTFS volume is written at its partition's offset in the disk image.
// License: GPL-3.0-or-later.
#define _GNU_SOURCE
#include "deploy.h"
#include <errno.h>
#include <fcntl.h>
#include <stdarg.h>
#include <string.h>
#include <unistd.h>

enum kind { PLAIN, SOURCE, PARTITION };
#define MAX_FD 4096
static uint8_t kinds[MAX_FD];
static const char *source_path, *part_path;
static struct extent_map source;
static uint64_t part_start, part_size;

void io_map_source(const char *path, const struct extent_map *map) { source_path = path; source = *map; }
void io_map_partition(const char *path, uint64_t start, uint64_t size) { part_path = path; part_start = start; part_size = size; }

static enum kind kind_of(int fd) { return fd >= 0 && fd < MAX_FD ? kinds[fd] : PLAIN; }

int __real_open(const char *path, int flags, ...);
ssize_t __real_pread(int fd, void *buf, size_t n, off_t off);
ssize_t __real_pwrite(int fd, const void *buf, size_t n, off_t off);
off_t __real_lseek(int fd, off_t off, int whence);
ssize_t __real_read(int fd, void *buf, size_t n);

int __wrap_open(const char *path, int flags, ...) {
  mode_t mode = 0;
  if (flags & O_CREAT) {
    va_list ap;
    va_start(ap, flags);
    mode = (mode_t)va_arg(ap, int);
    va_end(ap);
  }
  int fd = !strcmp(path, STDIN_ISO) ? fcntl(0, F_DUPFD_CLOEXEC, 3) : __real_open(path, flags, mode);
  if (fd >= 0 && fd < MAX_FD)
    kinds[fd] = source_path && !strcmp(path, source_path) ? SOURCE : part_path && !strcmp(path, part_path) ? PARTITION : PLAIN;
  return fd;
}

static ssize_t source_pread(int fd, void *buf, size_t n, uint64_t off) {
  if (off >= source.size) return 0;
  size_t lo = 0, hi = source.count;
  while (hi - lo > 1) {
    size_t mid = (lo + hi) / 2;
    if (source.items[mid].logical <= off) lo = mid; else hi = mid;
  }
  const struct extent *e = &source.items[lo];
  uint64_t left = e->length - (off - e->logical);
  return __real_pread(fd, buf, n < left ? n : (size_t)left, (off_t)(e->physical + off - e->logical));
}

ssize_t __wrap_pread(int fd, void *buf, size_t n, off_t off) {
  switch (kind_of(fd)) {
    case SOURCE: return source_pread(fd, buf, n, (uint64_t)off);
    case PARTITION:
      if ((uint64_t)off >= part_size) return 0;
      if (n > part_size - (uint64_t)off) n = (size_t)(part_size - (uint64_t)off);
      return __real_pread(fd, buf, n, (off_t)part_start + off);
    default: return __real_pread(fd, buf, n, off);
  }
}

ssize_t __wrap_pwrite(int fd, const void *buf, size_t n, off_t off) {
  if (kind_of(fd) == PARTITION) {
    if ((uint64_t)off + n > part_size) { errno = ENOSPC; return -1; }
    off += (off_t)part_start;
  }
  return __real_pwrite(fd, buf, n, off);
}

off_t __wrap_lseek(int fd, off_t off, int whence) {
  enum kind k = kind_of(fd);
  if (k == PLAIN) return __real_lseek(fd, off, whence);
  // For the source the kernel's file position simply holds the logical offset.
  off_t base = k == PARTITION ? (off_t)part_start : 0;
  off_t r;
  if (whence == SEEK_SET) r = __real_lseek(fd, base + off, SEEK_SET);
  else if (whence == SEEK_END) r = __real_lseek(fd, base + (off_t)(k == PARTITION ? part_size : source.size) + off, SEEK_SET);
  else r = __real_lseek(fd, off, whence);
  return r < 0 ? r : r - base;
}

ssize_t __wrap_read(int fd, void *buf, size_t n) {
  if (kind_of(fd) == PLAIN) return __real_read(fd, buf, n);
  off_t pos = __wrap_lseek(fd, 0, SEEK_CUR);
  if (pos < 0) return -1;
  ssize_t r = __wrap_pread(fd, buf, n, pos);
  if (r > 0) __wrap_lseek(fd, pos + r, SEEK_SET);
  return r;
}

// glibc uses these names when built with 64-bit file offsets.
#ifdef __GLIBC__
int __wrap_open64(const char *path, int flags, ...) {
  mode_t mode = 0;
  if (flags & O_CREAT) { va_list ap; va_start(ap, flags); mode = (mode_t)va_arg(ap, int); va_end(ap); }
  return __wrap_open(path, flags, mode);
}
ssize_t __wrap_pread64(int fd, void *b, size_t n, off_t o) { return __wrap_pread(fd, b, n, o); }
ssize_t __wrap_pwrite64(int fd, const void *b, size_t n, off_t o) { return __wrap_pwrite(fd, b, n, o); }
off_t __wrap_lseek64(int fd, off_t o, int w) { return __wrap_lseek(fd, o, w); }
#endif
