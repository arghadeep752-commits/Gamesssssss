// Creates a FAT32 file system and fills it from a directory (used for the EFI
// system partition). License: GPL-3.0-or-later.
#include "deploy.h"
#include <ctype.h>
#include <dirent.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#define CLUSTER 4096u
#define RESERVED 32u
#define STAMP_DATE ((2025 - 1980) << 9 | 1 << 5 | 1)

static int vol_fd;
static uint64_t vol_start, data_start;
static uint8_t *fat;
static uint32_t clusters, next_free;

static uint32_t chain(uint64_t bytes) {
  uint32_t n = (uint32_t)((bytes + CLUSTER - 1) / CLUSTER), first = next_free;
  if (!n) return 0;
  if (next_free + n > clusters + 2) fail("esp_full", "the EFI system partition is too small");
  for (uint32_t i = 0; i < n; i++, next_free++) put32(fat + next_free * 4, i + 1 < n ? next_free + 1 : 0x0FFFFFFF);
  return first;
}
static uint64_t cluster_offset(uint32_t c) { return data_start + (uint64_t)(c - 2) * CLUSTER; }

struct entry { char name[256]; bool dir; uint64_t size; };

static int by_name(const void *a, const void *b) { return strcasecmp(((const struct entry *)a)->name, ((const struct entry *)b)->name); }

static bool is_short(const char *s) {
  const char *dot = strchr(s, '.');
  size_t base = dot ? (size_t)(dot - s) : strlen(s), ext = dot ? strlen(dot + 1) : 0;
  if (!base || base > 8 || ext > 3 || (dot && strchr(dot + 1, '.'))) return false;
  for (; *s; s++) if (!isupper((unsigned char)*s) && !isdigit((unsigned char)*s) && *s != '_' && *s != '-' && *s != '.') return false;
  return true;
}

static void short_name(const char *name, int index, uint8_t out[11]) {
  memset(out, ' ', 11);
  const char *dot = strrchr(name, '.');
  if (is_short(name)) {
    for (int i = 0; name[i] && name + i != dot; i++) out[i] = (uint8_t)name[i];
  } else {
    char alias[9];
    int n = 0;
    for (const char *p = name; *p && p != dot && n < 2; p++) if (isalnum((unsigned char)*p)) alias[n++] = (char)toupper((unsigned char)*p);
    snprintf(alias + n, sizeof alias - (size_t)n, "%04X~1", index & 0xFFFF);
    memcpy(out, alias, strlen(alias));
  }
  if (dot) for (int i = 0, n = 0; dot[1 + i] && n < 3; i++) if (isalnum((unsigned char)dot[1 + i])) out[8 + n++] = (uint8_t)toupper((unsigned char)dot[1 + i]);
}

static void dir_entry(uint8_t *d, const uint8_t name[11], uint8_t attr, uint32_t cluster, uint32_t size) {
  memset(d, 0, 32);
  memcpy(d, name, 11);
  d[11] = attr;
  put16(d + 16, STAMP_DATE); put16(d + 18, STAMP_DATE); put16(d + 24, STAMP_DATE);
  put16(d + 20, (uint16_t)(cluster >> 16));
  put16(d + 26, (uint16_t)cluster);
  put32(d + 28, size);
}

static uint32_t put_dir(const char *path, uint32_t parent, const char *label);

static uint32_t put_file(const char *path, uint64_t size) {
  uint32_t first = chain(size);
  int fd = open(path, O_RDONLY | O_CLOEXEC);
  if (fd < 0) fail("io", "cannot read %s", path);
  static uint8_t buf[1 << 20];
  uint64_t at = first ? cluster_offset(first) : 0;
  for (uint64_t done = 0; done < size;) {
    size_t n = size - done < sizeof buf ? (size_t)(size - done) : sizeof buf;
    if (read_all(fd, buf, n, done) || write_all(vol_fd, buf, n, at + done)) fail("io", "cannot copy %s", path);
    done += n;
  }
  close(fd);
  return first;
}

static uint32_t put_dir(const char *path, uint32_t parent, const char *label) {
  struct entry *list = NULL;
  size_t count = 0, slots = label ? 1 : 2;
  DIR *dir = opendir(path);
  if (!dir) fail("io", "cannot open %s", path);
  for (struct dirent *de; (de = readdir(dir));) {
    if (!strcmp(de->d_name, ".") || !strcmp(de->d_name, "..")) continue;
    char full[4096];
    struct stat st;
    snprintf(full, sizeof full, "%s/%s", path, de->d_name);
    if (stat(full, &st)) fail("io", "cannot read %s", full);
    list = realloc(list, (count + 1) * sizeof *list);
    snprintf(list[count].name, sizeof list[count].name, "%s", de->d_name);
    list[count].dir = S_ISDIR(st.st_mode);
    list[count].size = (uint64_t)st.st_size;
    slots += 1 + (is_short(de->d_name) ? 0 : (strlen(de->d_name) + 12) / 13);
    count++;
  }
  closedir(dir);
  if (count) qsort(list, count, sizeof *list, by_name);

  size_t bytes = ((slots + 1) * 32 + CLUSTER - 1) / CLUSTER * CLUSTER;
  uint8_t *table = calloc(1, bytes), *d = table;
  uint32_t self = chain(bytes);
  uint8_t name[11];
  if (label) {
    memset(name, ' ', 11);
    memcpy(name, label, strlen(label) < 11 ? strlen(label) : 11);
    dir_entry(d, name, 0x08, 0, 0); d += 32;
  } else {
    memcpy(name, ".          ", 11); dir_entry(d, name, 0x10, self, 0); d += 32;
    memcpy(name, "..         ", 11); dir_entry(d, name, 0x10, parent, 0); d += 32;
  }
  for (size_t i = 0; i < count; i++) {
    char full[4096];
    snprintf(full, sizeof full, "%s/%s", path, list[i].name);
    short_name(list[i].name, (int)i, name);
    if (!is_short(list[i].name)) {
      uint8_t sum = 0;
      for (int k = 0; k < 11; k++) sum = (uint8_t)((sum << 7 | sum >> 1) + name[k]);
      int len = (int)strlen(list[i].name), parts = (len + 12) / 13;
      static const uint8_t at[13] = {1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30};
      for (int p = parts; p >= 1; p--, d += 32) {
        memset(d, 0, 32);
        d[0] = (uint8_t)(p | (p == parts ? 0x40 : 0));
        d[11] = 0x0F; d[13] = sum;
        for (int k = 0; k < 13; k++) {
          int c = (p - 1) * 13 + k;
          put16(d + at[k], c < len ? (uint8_t)list[i].name[c] : c == len ? 0 : 0xFFFF);
        }
      }
    }
    uint32_t first = list[i].dir ? put_dir(full, label ? 0 : self, NULL) : put_file(full, list[i].size);
    dir_entry(d, name, list[i].dir ? 0x10 : 0x20, first, list[i].dir ? 0 : (uint32_t)list[i].size);
    d += 32;
  }
  if (write_all(vol_fd, table, bytes, cluster_offset(self))) fail("io", "cannot write the EFI system partition");
  free(table);
  free(list);
  return self;
}

int fat32_create(int fd, uint64_t start, uint64_t size, const char *label, const char *source_dir) {
  uint32_t sectors = (uint32_t)(size / SECTOR), per = CLUSTER / SECTOR;
  uint32_t fat_sectors = ((sectors / per + 2) * 4 + SECTOR - 1) / SECTOR;
  clusters = (sectors - RESERVED - 2 * fat_sectors) / per;
  if (clusters < 65525) return -1;
  vol_fd = fd;
  vol_start = start;
  data_start = start + (uint64_t)(RESERVED + 2 * fat_sectors) * SECTOR;
  fat = calloc(fat_sectors, SECTOR);
  put32(fat, 0x0FFFFFF8); put32(fat + 4, 0x0FFFFFFF);
  next_free = 2;
  if (put_dir(source_dir, 0, label) != 2) return -1;

  uint8_t b[SECTOR] = {0xEB, 0x58, 0x90}, info[SECTOR] = {0};
  memcpy(b + 3, "MSDOS5.0", 8);
  put16(b + 11, SECTOR); b[13] = (uint8_t)per; put16(b + 14, RESERVED); b[16] = 2; b[21] = 0xF8;
  put16(b + 24, 63); put16(b + 26, 255);
  put32(b + 28, (uint32_t)(start / SECTOR)); put32(b + 32, sectors); put32(b + 36, fat_sectors);
  put32(b + 44, 2); put16(b + 48, 1); put16(b + 50, 6);
  b[64] = 0x80; b[66] = 0x29; put32(b + 67, 0x56455244);
  memset(b + 71, ' ', 11); memcpy(b + 71, label, strlen(label));
  memcpy(b + 82, "FAT32   ", 8);
  b[510] = 0x55; b[511] = 0xAA;
  put32(info, 0x41615252); put32(info + 484, 0x61417272);
  put32(info + 488, clusters + 2 - next_free); put32(info + 492, next_free);
  info[510] = 0x55; info[511] = 0xAA;
  int r = 0;
  for (int i = 0; i < 2; i++) {
    r |= write_all(fd, b, SECTOR, start + (uint64_t)(i * 6) * SECTOR);
    r |= write_all(fd, info, SECTOR, start + (uint64_t)(i * 6 + 1) * SECTOR);
    r |= write_all(fd, fat, (size_t)fat_sectors * SECTOR, start + (uint64_t)(RESERVED + (uint32_t)i * fat_sectors) * SECTOR);
  }
  free(fat);
  return r;
}
