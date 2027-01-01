// Verdland Deploy: turns a Windows installation ISO into a bootable disk image,
// natively and without root, in the way IT departments deploy Windows
// (partition, apply the image, add the boot files).
//
//   verdland-deploy probe  <iso>
//   verdland-deploy apply  <iso> --image N --disk FILE --size BYTES
//                          --bcd FILE --overlay DIR --tmp DIR
//
// Prints one JSON object per line. License: GPL-3.0-or-later.
#define _GNU_SOURCE
#include "deploy.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <ftw.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#include <wimlib.h>

int mkntfs_main(int argc, char *argv[]);

// Little-endian GUIDs. The disk and partition GUIDs are fixed because the boot
// configuration (see make_bcd.py) refers to them; they only need to be unique
// inside one virtual machine.
static const uint8_t TYPE_ESP[16] = {0x28, 0x73, 0x2A, 0xC1, 0x1F, 0xF8, 0xD2, 0x11, 0xBA, 0x4B, 0x00, 0xA0, 0xC9, 0x3E, 0xC9, 0x3B};
static const uint8_t TYPE_MSR[16] = {0x16, 0xE3, 0xC9, 0xE3, 0x5C, 0x0B, 0xB8, 0x4D, 0x81, 0x7D, 0xF9, 0x2D, 0xF0, 0x02, 0x15, 0xAE};
static const uint8_t TYPE_DATA[16] = {0xA2, 0xA0, 0xD0, 0xEB, 0xE5, 0xB9, 0x33, 0x44, 0x87, 0xC0, 0x68, 0xB6, 0xB7, 0x26, 0x99, 0xC7};
#define VERDLAND_GUID(n) {0x44, 0x52, 0x45, 0x56, 0x41, 0x4C, 0x44, 0x4E, 0x80, 0x00, 0x56, 0x4D, 0x00, 0x00, 0x00, n}
static const uint8_t DISK_GUID[16] = VERDLAND_GUID(0), ESP_GUID[16] = VERDLAND_GUID(1), MSR_GUID[16] = VERDLAND_GUID(2), WIN_GUID[16] = VERDLAND_GUID(3);

void fail(const char *code, const char *fmt, ...) {
  char text[1024];
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(text, sizeof text, fmt, ap);
  va_end(ap);
  for (char *p = text; *p; p++) if (*p == '"' || *p == '\\' || (unsigned char)*p < 32) *p = ' ';
  printf("{\"event\":\"error\",\"code\":\"%s\",\"message\":\"%s\"}\n", code, text);
  fflush(stdout);
  exit(2);
}

int write_all(int fd, const void *buf, size_t n, uint64_t off) {
  for (const uint8_t *p = buf; n;) {
    ssize_t r = pwrite(fd, p, n, (off_t)off);
    if (r < 0 && errno == EINTR) continue;
    if (r <= 0) return -1;
    p += r; n -= (size_t)r; off += (uint64_t)r;
  }
  return 0;
}
int read_all(int fd, void *buf, size_t n, uint64_t off) {
  for (uint8_t *p = buf; n;) {
    ssize_t r = pread(fd, p, n, (off_t)off);
    if (r < 0 && errno == EINTR) continue;
    if (r <= 0) return -1;
    p += r; n -= (size_t)r; off += (uint64_t)r;
  }
  return 0;
}

static void phase(const char *name) { printf("{\"event\":\"phase\",\"phase\":\"%s\"}\n", name); fflush(stdout); }

static void json_string(const char *key, const char *value) {
  printf("\"%s\":\"", key);
  for (; value && *value; value++) {
    if (*value == '"' || *value == '\\') putchar('\\');
    if ((unsigned char)*value >= 32) putchar(*value);
  }
  putchar('"');
}

static enum wimlib_progress_status on_progress(enum wimlib_progress_msg msg, union wimlib_progress_info *info, void *ctx) {
  static uint64_t last;
  (void)ctx;
  uint64_t done, total;
  if (msg == WIMLIB_PROGRESS_MSG_EXTRACT_STREAMS) { done = info->extract.completed_bytes; total = info->extract.total_bytes; }
  else return WIMLIB_PROGRESS_STATUS_CONTINUE;
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  uint64_t now = (uint64_t)ts.tv_sec * 1000 + (uint64_t)ts.tv_nsec / 1000000;
  if (now - last >= 500 || done == total) {
    last = now;
    printf("{\"event\":\"progress\",\"done\":%llu,\"total\":%llu}\n", (unsigned long long)done, (unsigned long long)total);
    fflush(stdout);
  }
  return WIMLIB_PROGRESS_STATUS_CONTINUE;
}

static WIMStruct *open_image(const char *iso, int *count) {
  int fd = open(iso, O_RDONLY | O_CLOEXEC);
  if (fd < 0) fail("open", "cannot open the ISO: %s", strerror(errno));
  struct stat st;
  if (fstat(fd, &st)) fail("open", "cannot read the ISO: %s", strerror(errno));
  struct extent_map map;
  int r = udf_find(fd, "sources/install.wim", &map);
  if (r == 1) r = udf_find(fd, "sources/install.esd", &map);
  if (r < 0) fail("not_windows", "this file is not a Windows installation ISO, or the download is damaged");
  if (r > 0) fail("no_image", "this ISO does not contain a Windows installation image");
  const struct extent *last = &map.items[map.count - 1];
  if (last->physical + last->length > (uint64_t)st.st_size) fail("truncated", "the ISO is incomplete, please download it again");
  close(fd);
  io_map_source(iso, &map);
  WIMStruct *wim;
  int e = wimlib_open_wim_with_progress(iso, 0, &wim, on_progress, NULL);
  if (e) fail("damaged", "the Windows image cannot be read: %s", wimlib_get_error_string(e));
  struct wimlib_wim_info info;
  wimlib_get_wim_info(wim, &info);
  *count = (int)info.image_count;
  return wim;
}

static const char *prop(WIMStruct *wim, int i, const char *name) { const char *v = wimlib_get_image_property(wim, i, name); return v ? v : ""; }

static int probe(const char *iso) {
  int count;
  WIMStruct *wim = open_image(iso, &count);
  printf("{\"event\":\"image\",\"editions\":[");
  for (int i = 1; i <= count; i++) {
    int arch = atoi(prop(wim, i, "WINDOWS/ARCH"));
    printf("%s{\"index\":%d,", i > 1 ? "," : "", i);
    json_string("name", *prop(wim, i, "DISPLAYNAME") ? prop(wim, i, "DISPLAYNAME") : prop(wim, i, "NAME")); putchar(',');
    json_string("edition", prop(wim, i, "WINDOWS/EDITIONID")); putchar(',');
    json_string("arch", arch == 12 ? "arm64" : arch == 9 ? "x64" : arch == 0 ? "x86" : "other"); putchar(',');
    json_string("build", prop(wim, i, "WINDOWS/VERSION/BUILD")); putchar(',');
    json_string("language", prop(wim, i, "WINDOWS/LANGUAGES/DEFAULT")); putchar(',');
    printf("\"bytes\":%llu}", strtoull(prop(wim, i, "TOTALBYTES"), NULL, 10));
  }
  printf("]}\n");
  wimlib_free(wim);
  return 0;
}

static int remove_one(const char *path, const struct stat *st, int flag, struct FTW *ftw) { (void)st; (void)flag; (void)ftw; return remove(path); }
static void remove_tree(const char *path) { nftw(path, remove_one, 16, FTW_DEPTH | FTW_PHYS); }

static void copy(const char *from, const char *to) {
  int a = open(from, O_RDONLY | O_CLOEXEC), b = open(to, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
  static uint8_t buf[1 << 16];
  ssize_t n = -1;
  while (a >= 0 && b >= 0 && (n = read(a, buf, sizeof buf)) > 0) if (write(b, buf, (size_t)n) != n) { n = -1; break; }
  if (n) fail("io", "cannot copy %s: %s", from, strerror(errno));
  close(a); close(b);
}

static int apply(const char *iso, int image, const char *disk, uint64_t size, const char *bcd, const char *overlay, const char *tmp) {
  size = size / MIB * MIB;
  const uint64_t esp = 1 * MIB, esp_size = 260 * MIB, msr = esp + esp_size, msr_size = 16 * MIB, win = msr + msr_size, win_size = size - win - 1 * MIB;
  int count;
  WIMStruct *wim = open_image(iso, &count);
  if (image < 1 || image > count) fail("usage", "no image number %d", image);
  if (strtoull(prop(wim, image, "TOTALBYTES"), NULL, 10) + 4096 * MIB > win_size) fail("disk_small", "the virtual disk is too small for this edition of Windows");

  phase("format");
  int fd = open(disk, O_RDWR | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
  if (fd < 0 || ftruncate(fd, (off_t)size)) fail("io", "cannot create the virtual disk: %s", strerror(errno));
  const struct partition parts[] = {
      {.start = esp, .size = esp_size, .name = "EFI system partition"},
      {.start = msr, .size = msr_size, .name = "Microsoft reserved partition"},
      {.start = win, .size = win_size, .name = "Windows"},
  };
  struct partition table[3];
  const uint8_t *types[] = {TYPE_ESP, TYPE_MSR, TYPE_DATA}, *guids[] = {ESP_GUID, MSR_GUID, WIN_GUID};
  for (int i = 0; i < 3; i++) { table[i] = parts[i]; memcpy(table[i].type, types[i], 16); memcpy(table[i].guid, guids[i], 16); }
  if (gpt_write(fd, size, DISK_GUID, table, 3)) fail("io", "cannot write the partition table: %s", strerror(errno));

  io_map_partition(disk, win, win_size);
  char start_sector[32], sectors[32];
  snprintf(start_sector, sizeof start_sector, "%llu", (unsigned long long)(win / SECTOR));
  snprintf(sectors, sizeof sectors, "%llu", (unsigned long long)(win_size / SECTOR));
  char *args[] = {"mkntfs", "-F", "-Q", "-q", "-s", "512", "-c", "4096", "-p", start_sector, "-H", "255", "-S", "63", "-L", "Windows", (char *)disk, sectors, NULL};
  if (mkntfs_main(18, args)) fail("format", "cannot format the Windows partition");

  phase("apply");
  int e = wimlib_extract_image(wim, image, disk, WIMLIB_EXTRACT_FLAG_NTFS);
  if (e) fail(errno == ENOSPC ? "no_space" : "apply", "copying Windows failed: %s", wimlib_get_error_string(e));

  phase("boot");
  char root[2048], path[4096], from[4096];
  snprintf(root, sizeof root, "%s/esp", tmp);
  remove_tree(root);
  mkdir(tmp, 0700); mkdir(root, 0700);
  const char *dirs[] = {"EFI", "EFI/Boot", "EFI/Microsoft"};
  for (int i = 0; i < 3; i++) { snprintf(path, sizeof path, "%s/%s", root, dirs[i]); mkdir(path, 0700); }
  snprintf(path, sizeof path, "%s/EFI/Microsoft", root);
  const wimlib_tchar *boot[] = {"/Windows/Boot/EFI"};
  int flags = WIMLIB_EXTRACT_FLAG_NO_ACLS | WIMLIB_EXTRACT_FLAG_NO_ATTRIBUTES | WIMLIB_EXTRACT_FLAG_NO_PRESERVE_DIR_STRUCTURE;
  if ((e = wimlib_extract_paths(wim, image, path, boot, 1, flags))) fail("boot", "cannot read the boot files: %s", wimlib_get_error_string(e));
  snprintf(from, sizeof from, "%s/EFI/Microsoft/EFI", root);
  snprintf(path, sizeof path, "%s/EFI/Microsoft/Boot", root);
  if (rename(from, path)) fail("boot", "cannot prepare the boot files: %s", strerror(errno));
  const wimlib_tchar *extra[] = {"/Windows/Boot/Fonts", "/Windows/Boot/Resources"};
  if ((e = wimlib_extract_paths(wim, image, path, extra, 2, flags))) fail("boot", "cannot read the boot files: %s", wimlib_get_error_string(e));
  wimlib_free(wim);
  snprintf(from, sizeof from, "%s/EFI/Microsoft/Boot/bootmgfw.efi", root);
  snprintf(path, sizeof path, "%s/EFI/Boot/bootaa64.efi", root);
  copy(from, path);
  snprintf(path, sizeof path, "%s/EFI/Microsoft/Boot/BCD", root);
  copy(bcd, path);
  if (fat32_create(fd, esp, esp_size, "SYSTEM", root)) fail("io", "cannot write the EFI system partition: %s", strerror(errno));
  remove_tree(root);

  phase("configure");
  if (overlay && overlay_copy(disk, overlay)) fail("configure", "cannot add Verdland's setup files to Windows");
  if (overlay) {
    // See the comment about this folder in the settings file.
    if (link_app_runtime_file(disk, "WindowsAppSdk.AppxDeploymentExtensions.Desktop-EventLog-Instrumentation.dll", "Verdland",
                              "Microsoft.WindowsAppRuntime.9_9.9.9.9_arm64__8wekyb3d8bbwe"))
      fprintf(stderr, "this Windows has no app runtime with an event log\n");
    snprintf(path, sizeof path, "%s/Verdland/setup/registry.txt", overlay);
    if (!access(path, R_OK) && registry_apply(disk, path, tmp)) fail("configure", "cannot change the settings of Windows");
  }
  if (fsync(fd)) fail("no_space", "cannot save the virtual disk: %s", strerror(errno));
  close(fd);
  printf("{\"event\":\"done\"}\n");
  return 0;
}

int main(int argc, char **argv) {
  const char *disk = NULL, *bcd = NULL, *overlay = NULL, *tmp = NULL;
  uint64_t size = 0;
  int image = 1;
  if (argc < 3) { fprintf(stderr, "usage: verdland-deploy probe|apply <iso or -> [options]\n"); return 64; }
  for (int i = 3; i + 1 < argc; i += 2) {
    if (!strcmp(argv[i], "--disk")) disk = argv[i + 1];
    else if (!strcmp(argv[i], "--size")) size = strtoull(argv[i + 1], NULL, 10);
    else if (!strcmp(argv[i], "--image")) image = atoi(argv[i + 1]);
    else if (!strcmp(argv[i], "--bcd")) bcd = argv[i + 1];
    else if (!strcmp(argv[i], "--overlay")) overlay = argv[i + 1];
    else if (!strcmp(argv[i], "--tmp")) tmp = argv[i + 1];
    else fail("usage", "unknown option %s", argv[i]);
  }
  wimlib_global_init(0);
  wimlib_set_error_file_by_name("/dev/stderr");
  wimlib_set_print_errors(true);
  const char *iso = strcmp(argv[2], "-") ? argv[2] : STDIN_ISO;
  if (!strcmp(argv[1], "probe")) return probe(iso);
  if (!strcmp(argv[1], "apply") && disk && bcd && tmp && size) return apply(iso, image, disk, size, bcd, overlay, tmp);
  fail("usage", "missing options");
}
