// Verdland Deploy - shared declarations. License: GPL-3.0-or-later.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <sys/types.h>

#define SECTOR 512
#define MIB (1024ull * 1024ull)

// A file stored inside another file as a list of extents.
struct extent {
  uint64_t logical;   // offset inside the contained file
  uint64_t physical;  // offset inside the container
  uint64_t length;
};
struct extent_map {
  struct extent *items;
  size_t count;
  uint64_t size;
};

// io_map.c: open/read/write redirection for the imaging libraries.
void io_map_source(const char *path, const struct extent_map *map);
void io_map_partition(const char *path, uint64_t start, uint64_t size);

// udf.c: find a file (case-insensitive, '/' separated) in a UDF disc image.
// Returns 0 when found, 1 when missing, -1 when this is not a UDF image.
int udf_find(int fd, const char *path, struct extent_map *out);

// gpt.c
struct partition {
  uint8_t type[16], guid[16];
  uint64_t start, size;  // bytes
  const char *name;
};
int gpt_write(int fd, uint64_t disk_size, const uint8_t disk_guid[16], const struct partition *parts, int count);

// fat32.c: format a partition as FAT32 and fill it from a directory.
int fat32_create(int fd, uint64_t start, uint64_t size, const char *label, const char *source_dir);

// overlay.c: change the files in the NTFS volume.
int overlay_copy(const char *volume_path, const char *source_dir);
int volume_read(const char *volume_path, const char *inside, const char *outside);
int volume_write(const char *volume_path, const char *inside, const char *outside);
int link_app_runtime_file(const char *volume_path, const char *file, const char *parent, const char *folder);

// registry.c: put the settings from a text file into the registry of the installed Windows.
int registry_apply(const char *volume_path, const char *settings, const char *tmp);

// deploy.c
void fail(const char *code, const char *fmt, ...) __attribute__((noreturn, format(printf, 2, 3)));
int write_all(int fd, const void *buf, size_t n, uint64_t off);
int read_all(int fd, void *buf, size_t n, uint64_t off);

static inline void put16(uint8_t *p, uint16_t v) { p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8); }
static inline void put32(uint8_t *p, uint32_t v) { put16(p, (uint16_t)v); put16(p + 2, (uint16_t)(v >> 16)); }
static inline void put64(uint8_t *p, uint64_t v) { put32(p, (uint32_t)v); put32(p + 4, (uint32_t)(v >> 32)); }
static inline uint16_t get16(const uint8_t *p) { return (uint16_t)(p[0] | p[1] << 8); }
static inline uint32_t get32(const uint8_t *p) { return get16(p) | (uint32_t)get16(p + 2) << 16; }
static inline uint64_t get64(const uint8_t *p) { return get32(p) | (uint64_t)get32(p + 4) << 32; }

// The ISO argument "-" means an image that the caller has opened as our standard
// input: on Android the app may hold a file that this program could not open by
// name. wimlib wants the name of an existing file, so this one stands in for it.
#define STDIN_ISO "/dev/null"
