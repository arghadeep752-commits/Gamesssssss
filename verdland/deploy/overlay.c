// Copies Verdland's own files (answer file, drivers, scripts) into the freshly
// written NTFS volume. License: GPL-3.0-or-later.
#include "deploy.h"
#include <dirent.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#include <ntfs-3g/attrib.h>
#include <ntfs-3g/dir.h>
#include <ntfs-3g/inode.h>
#include <ntfs-3g/unistr.h>
#include <ntfs-3g/volume.h>

static ntfs_inode *child(ntfs_volume *vol, ntfs_inode *dir, const char *name, mode_t type) {
  ntfschar *u = NULL;
  int n = ntfs_mbstoucs(name, &u);
  if (n <= 0) return NULL;
  u64 ref = ntfs_inode_lookup_by_name(dir, u, n);
  ntfs_inode *ni = ref != (u64)-1 ? ntfs_inode_open(vol, MREF(ref)) : ntfs_create(dir, 0, u, (u8)n, type);
  free(u);
  return ni;
}

static int copy_file(ntfs_inode *ni, const char *path) {
  int fd = open(path, O_RDONLY | O_CLOEXEC), r = -1;
  ntfs_attr *na = ntfs_attr_open(ni, AT_DATA, AT_UNNAMED, 0);
  static uint8_t buf[256 * 1024];
  s64 at = 0;
  if (fd >= 0 && na && !ntfs_attr_truncate(na, 0)) {
    ssize_t n;
    while ((n = read(fd, buf, sizeof buf)) > 0) {
      if (ntfs_attr_pwrite(na, at, n, buf) != n) { n = -1; break; }
      at += n;
    }
    r = n < 0 ? -1 : 0;
  }
  if (na) ntfs_attr_close(na);
  if (fd >= 0) close(fd);
  return r;
}

static int copy_dir(ntfs_volume *vol, ntfs_inode *dir, const char *path) {
  DIR *d = opendir(path);
  if (!d) return -1;
  int r = 0;
  for (struct dirent *de; !r && (de = readdir(d));) {
    if (!strcmp(de->d_name, ".") || !strcmp(de->d_name, "..")) continue;
    char full[4096];
    struct stat st;
    snprintf(full, sizeof full, "%s/%s", path, de->d_name);
    if (stat(full, &st)) { r = -1; break; }
    ntfs_inode *ni = child(vol, dir, de->d_name, S_ISDIR(st.st_mode) ? S_IFDIR : S_IFREG);
    if (!ni) { fprintf(stderr, "overlay: cannot create %s\n", full); r = -1; break; }
    r = S_ISDIR(st.st_mode) ? copy_dir(vol, ni, full) : copy_file(ni, full);
    if (r) fprintf(stderr, "overlay: cannot write %s\n", full);
    if (ntfs_inode_close_in_dir(ni, dir)) r = -1;
  }
  closedir(d);
  return r;
}

static int copy_out(ntfs_inode *ni, const char *path) {
  FILE *f = fopen(path, "wbe");
  ntfs_attr *na = ntfs_attr_open(ni, AT_DATA, AT_UNNAMED, 0);
  static uint8_t buf[256 * 1024];
  int r = f && na ? 0 : -1;
  s64 n;
  for (s64 at = 0; !r && at < na->data_size; at += n) {
    n = ntfs_attr_pread(na, at, sizeof buf, buf);
    if (n <= 0 || fwrite(buf, 1, n, f) != (size_t)n) r = -1;
  }
  if (na) ntfs_attr_close(na);
  if (f && fclose(f)) r = -1;
  return r;
}

static int with_file(const char *volume_path, const char *inside, const char *outside, int (*action)(ntfs_inode *, const char *)) {
  ntfs_volume *vol = ntfs_mount(volume_path, 0);
  if (!vol) return -1;
  ntfs_inode *ni = ntfs_pathname_to_inode(vol, NULL, inside);
  int r = ni ? action(ni, outside) : -1;
  if (r) fprintf(stderr, "volume: cannot use %s\n", inside);
  if (ni && ntfs_inode_close(ni)) r = -1;
  if (ntfs_umount(vol, FALSE)) r = -1;
  return r;
}

int volume_read(const char *volume_path, const char *inside, const char *outside) { return with_file(volume_path, inside, outside, copy_out); }
int volume_write(const char *volume_path, const char *inside, const char *outside) { return with_file(volume_path, inside, outside, copy_file); }

struct search { ntfs_volume *vol; ntfs_inode *to; const char *file; int found; };

static int try_folder(void *arg, const ntfschar *name, const int len, const int type, const s64 pos, const MFT_REF mref, const unsigned dt) {
  struct search *s = arg;
  char *text = NULL;
  (void)pos;
  if (type == FILE_NAME_DOS || dt != NTFS_DT_DIR || ntfs_ucstombs(name, len, &text, 0) < 0) return 0;
  if (!strncmp(text, "Microsoft.WindowsAppRuntime.", 28) && strstr(text, "_arm64_") && !s->found) {
    ntfs_inode *dir = ntfs_inode_open(s->vol, MREF(mref));
    ntfschar *u = NULL;
    int n = ntfs_mbstoucs(s->file, &u);
    u64 ref = dir && n > 0 ? ntfs_inode_lookup_by_name(dir, u, n) : (u64)-1;
    if (dir) ntfs_inode_close(dir);
    ntfs_inode *ni = ref != (u64)-1 ? ntfs_inode_open(s->vol, MREF(ref)) : NULL;
    if (ni) {
      if (!ntfs_link(ni, s->to, u, (u8)n)) s->found = 1;
      ntfs_inode_close_in_dir(ni, s->to);
    }
    free(u);
  }
  free(text);
  return 0;
}

/** Gives a file from any version of the Windows App Runtime a second name in a new folder. */
int link_app_runtime_file(const char *volume_path, const char *file, const char *parent, const char *folder) {
  ntfs_volume *vol = ntfs_mount(volume_path, 0);
  if (!vol) return -1;
  struct search s = {.vol = vol, .file = file};
  ntfs_inode *up = ntfs_pathname_to_inode(vol, NULL, parent), *apps = ntfs_pathname_to_inode(vol, NULL, "Program Files/WindowsApps");
  if (up) s.to = child(vol, up, folder, S_IFDIR);
  s64 pos = 0;
  if (s.to && apps) ntfs_readdir(apps, &pos, &s, try_folder);
  if (apps) ntfs_inode_close(apps);
  if (s.to) ntfs_inode_close_in_dir(s.to, up);
  if (up) ntfs_inode_close(up);
  return ntfs_umount(vol, FALSE) || !s.found ? -1 : 0;
}

int overlay_copy(const char *volume_path, const char *source_dir) {
  ntfs_volume *vol = ntfs_mount(volume_path, 0);
  if (!vol) return -1;
  ntfs_inode *root = ntfs_inode_open(vol, FILE_root);
  int r = root ? copy_dir(vol, root, source_dir) : -1;
  if (root && ntfs_inode_close(root)) r = -1;
  if (ntfs_umount(vol, FALSE)) r = -1;
  return r;
}
