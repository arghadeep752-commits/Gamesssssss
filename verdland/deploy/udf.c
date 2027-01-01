// Minimal reader for the UDF file system used by Windows installation discs.
// License: GPL-3.0-or-later.
#include "deploy.h"
#include <stdlib.h>
#include <string.h>
#include <strings.h>

#define BLOCK 2048u
enum { TAG_AVDP = 2, TAG_PARTITION = 5, TAG_LVD = 6, TAG_END = 8, TAG_FILESET = 256, TAG_FID = 257, TAG_FE = 261, TAG_EFE = 266 };

static uint64_t part_base;  // byte offset of the UDF partition

static void map_add(struct extent_map *m, uint64_t physical, uint64_t length) {
  if (!length) return;
  if (m->count) {
    struct extent *last = &m->items[m->count - 1];
    if (last->physical + last->length == physical) { last->length += length; m->size += length; return; }
  }
  m->items = realloc(m->items, (m->count + 1) * sizeof *m->items);
  m->items[m->count++] = (struct extent){m->size, physical, length};
  m->size += length;
}

// Reads a file entry and lists where its data is.
static int read_entry(int fd, uint32_t lbn, struct extent_map *out, bool *is_dir) {
  uint8_t b[BLOCK];
  uint64_t at = part_base + (uint64_t)lbn * BLOCK;
  if (read_all(fd, b, sizeof b, at)) return -1;
  uint16_t tag = get16(b);
  if (tag != TAG_FE && tag != TAG_EFE) return -1;
  uint32_t ea_off = tag == TAG_FE ? 168 : 208, data = ea_off + 8;
  uint64_t size = get64(b + 56), left = size;
  uint32_t ea = get32(b + ea_off), ad_len = get32(b + ea_off + 4);
  if (is_dir) *is_dir = b[27] == 4;
  if ((uint64_t)data + ea + ad_len > BLOCK) return -1;
  memset(out, 0, sizeof *out);
  uint32_t pos = data + ea;
  int kind = get16(b + 34) & 7;
  if (kind == 3) { map_add(out, at + pos, size); return 0; }
  uint32_t step = kind == 0 ? 8 : kind == 1 ? 16 : 0;
  if (!step) return -1;
  for (uint32_t i = 0; i + step <= ad_len && left; i += step) {
    uint32_t raw = get32(b + pos + i), len = raw & 0x3fffffff;
    if (!len) break;
    if (raw >> 30) return -1;  // not recorded, or continued elsewhere
    uint64_t take = len < left ? len : left;
    map_add(out, part_base + (uint64_t)get32(b + pos + i + 4) * BLOCK, take);
    left -= take;
  }
  return left ? -1 : 0;
}

static int map_read(int fd, const struct extent_map *m, uint8_t *buf) {
  for (size_t i = 0; i < m->count; i++)
    if (read_all(fd, buf + m->items[i].logical, m->items[i].length, m->items[i].physical)) return -1;
  return 0;
}

static int find_in_dir(int fd, const struct extent_map *dir, const char *name, size_t name_len, uint32_t *lbn) {
  if (dir->size > 64 * MIB) return -1;
  uint8_t *d = malloc(dir->size + 1);
  int r = 1;
  if (!d || map_read(fd, dir, d)) { free(d); return -1; }
  for (uint64_t p = 0; p + 38 <= dir->size;) {
    if (get16(d + p) != TAG_FID) break;
    uint32_t n = d[p + 19], impl = get16(d + p + 36);
    const uint8_t *id = d + p + 38 + impl;
    uint64_t total = (38ull + impl + n + 3) & ~3ull;
    if (p + total > dir->size) break;
    if (!(d[p + 18] & 0x0c) && n > 1) {  // neither deleted nor the parent entry
      char text[256];
      size_t len = 0;
      for (uint32_t i = 1; i < n && len < 255; i += id[0] == 16 ? 2 : 1)
        text[len++] = id[0] == 16 ? (id[i] ? '?' : (char)id[i + 1]) : (char)id[i];
      if (len == name_len && !strncasecmp(text, name, len)) { *lbn = get32(d + p + 24); r = 0; break; }
    }
    p += total;
  }
  free(d);
  return r;
}

int udf_find(int fd, const char *path, struct extent_map *out) {
  uint8_t b[BLOCK];
  if (read_all(fd, b, sizeof b, 256ull * BLOCK) || get16(b) != TAG_AVDP) return -1;
  uint32_t vds_len = get32(b + 16), vds = get32(b + 20);
  uint32_t fileset = 0;
  bool have_part = false, have_lvd = false;
  for (uint32_t i = 0; i < vds_len / BLOCK && i < 64; i++) {
    if (read_all(fd, b, sizeof b, (uint64_t)(vds + i) * BLOCK)) return -1;
    uint16_t tag = get16(b);
    if (tag == TAG_PARTITION) { part_base = (uint64_t)get32(b + 188) * BLOCK; have_part = true; }
    else if (tag == TAG_LVD) { if (get32(b + 212) != BLOCK || b[440] != 1) return -1; fileset = get32(b + 252); have_lvd = true; }
    else if (tag == TAG_END) break;
  }
  if (!have_part || !have_lvd) return -1;
  if (read_all(fd, b, sizeof b, part_base + (uint64_t)fileset * BLOCK) || get16(b) != TAG_FILESET) return -1;
  uint32_t lbn = get32(b + 404);
  struct extent_map cur;
  bool dir;
  if (read_entry(fd, lbn, &cur, &dir)) return -1;
  while (*path) {
    size_t n = strcspn(path, "/");
    int r = dir ? find_in_dir(fd, &cur, path, n, &lbn) : 1;
    free(cur.items);
    if (r) return r;
    if (read_entry(fd, lbn, &cur, &dir)) return -1;
    path += n;
    while (*path == '/') path++;
  }
  *out = cur;
  return 0;
}
