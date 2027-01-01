// Writes a GUID partition table. License: GPL-3.0-or-later.
#include "deploy.h"
#include <string.h>

static uint32_t crc32(const uint8_t *p, size_t n) {
  uint32_t c = ~0u;
  while (n--) {
    c ^= *p++;
    for (int i = 0; i < 8; i++) c = c >> 1 ^ (0xEDB88320u & -(c & 1));
  }
  return ~c;
}

int gpt_write(int fd, uint64_t disk_size, const uint8_t disk_guid[16], const struct partition *parts, int count) {
  uint64_t last = disk_size / SECTOR - 1;
  uint8_t mbr[SECTOR] = {0}, table[128 * 128] = {0};
  uint8_t *e = mbr + 446;
  e[2] = 2; e[4] = 0xEE; e[5] = e[6] = e[7] = 0xFF;
  put32(e + 8, 1);
  put32(e + 12, last > 0xFFFFFFFFu ? 0xFFFFFFFFu : (uint32_t)last);
  mbr[510] = 0x55; mbr[511] = 0xAA;
  for (int i = 0; i < count; i++) {
    uint8_t *t = table + i * 128;
    memcpy(t, parts[i].type, 16);
    memcpy(t + 16, parts[i].guid, 16);
    put64(t + 32, parts[i].start / SECTOR);
    put64(t + 40, (parts[i].start + parts[i].size) / SECTOR - 1);
    for (int k = 0; parts[i].name[k] && k < 36; k++) put16(t + 56 + 2 * k, (uint8_t)parts[i].name[k]);
  }
  for (int backup = 0; backup < 2; backup++) {
    uint64_t here = backup ? last : 1, entries = backup ? last - 32 : 2;
    uint8_t h[SECTOR] = {0};
    memcpy(h, "EFI PART", 8);
    put32(h + 8, 0x10000);
    put32(h + 12, 92);
    put64(h + 24, here);
    put64(h + 32, backup ? 1 : last);
    put64(h + 40, 34);
    put64(h + 48, last - 33);
    memcpy(h + 56, disk_guid, 16);
    put64(h + 72, entries);
    put32(h + 80, 128);
    put32(h + 84, 128);
    put32(h + 88, crc32(table, sizeof table));
    put32(h + 16, crc32(h, 92));
    if (write_all(fd, table, sizeof table, entries * SECTOR) || write_all(fd, h, sizeof h, here * SECTOR)) return -1;
  }
  return write_all(fd, mbr, sizeof mbr, 0);
}
