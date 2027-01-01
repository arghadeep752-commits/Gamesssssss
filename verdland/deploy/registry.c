// Writes settings into the registry of a Windows that has never been started.
// The settings come from a text file that looks like a .reg file:
//   [SYSTEM\ControlSet001\Services\Example]
//   "Start"=dword:4
//   [-SOFTWARE\Example\News_*]     removes every key whose name starts like that
//   @="text"   "Name"=expand:"%SystemRoot%\\x"   "Mask"=hex:9012
// License: GPL-3.0-or-later.
#include "deploy.h"
#include <ctype.h>
#include <errno.h>
#include <hivex.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>

static const struct { const char *name, *path; } HIVES[] = {
  {"SYSTEM", "Windows/System32/config/SYSTEM"},
  {"SOFTWARE", "Windows/System32/config/SOFTWARE"},
  {"NEWUSER", "Users/Default/NTUSER.DAT"},
};

/** Returns 0 when there is no such key and -1 when the registry cannot be read. */
static int find_key(hive_h *h, hive_node_h parent, const char *name, hive_node_h *found) {
  hive_node_h *children = hivex_node_children(h, parent);
  int r = children ? 0 : -1;
  for (size_t i = 0; !r && children[i]; i++) {
    char *child = hivex_node_name(h, children[i]);
    if (!child) r = -1;
    else if (!strcasecmp(child, name)) { *found = children[i]; r = 1; }
    free(child);
  }
  free(children);
  return r;
}

static hive_node_h open_key(hive_h *h, char *path) {
  hive_node_h node = hivex_root(h);
  for (char *save, *part = strtok_r(path, "\\", &save); part && node; part = strtok_r(NULL, "\\", &save)) {
    int r = find_key(h, node, part, &node);
    if (r < 0) node = 0;
    else if (!r) node = hivex_node_add_child(h, node, part);
  }
  return node;
}

/** Removes the keys that match the last part of the path, which may end in "*". Missing keys are fine. */
static int delete_keys(hive_h *h, char *path) {
  char *name = strrchr(path, '\\');
  if (!name) return -1;
  *name++ = 0;
  hive_node_h parent = hivex_root(h);
  for (char *save, *part = strtok_r(path, "\\", &save); part; part = strtok_r(NULL, "\\", &save)) {
    int r = find_key(h, parent, part, &parent);
    if (r <= 0) return r;
  }
  size_t n = strlen(name);
  int any = n && name[n - 1] == '*', r = 0;
  hive_node_h *children = hivex_node_children(h, parent);
  if (!children) return -1;
  for (size_t i = 0; !r && children[i]; i++) {
    char *child = hivex_node_name(h, children[i]);
    if (!child) r = -1;
    else if (any ? !strncasecmp(child, name, n - 1) : !strcasecmp(child, name)) r = hivex_node_delete_child(h, children[i]);
    free(child);
  }
  free(children);
  return r;
}

/** Reads a quoted name or text; returns the position after it. */
static char *quoted(char *p, char *out, size_t size) {
  size_t n = 0;
  if (*p++ != '"') return NULL;
  while (*p && *p != '"') { if (*p == '\\' && (p[1] == '"' || p[1] == '\\')) p++; if (n + 1 < size) out[n++] = *p; p++; }
  out[n] = 0;
  return *p == '"' ? p + 1 : NULL;
}

static int set_value(hive_h *h, hive_node_h node, char *line) {
  char name[256] = "", text[1024], data[2050];
  hive_set_value v = {.key = name, .value = data};
  char *p = *line == '@' ? line + 1 : quoted(line, name, sizeof name);
  if (!p || *p++ != '=') return -1;
  if (!strncmp(p, "dword:", 6)) {
    uint32_t n = strtoul(p + 6, NULL, 16);
    for (int i = 0; i < 4; i++) data[i] = (char)(n >> 8 * i);
    v.t = hive_t_REG_DWORD;
    v.len = 4;
  } else if (!strncmp(p, "hex:", 4)) {
    v.t = hive_t_REG_BINARY;
    for (char *c = p + 4; isxdigit((unsigned char)c[0]) && isxdigit((unsigned char)c[1]) && v.len < 64; c += 2)
      data[v.len++] = (char)strtoul((char[]){c[0], c[1], 0}, NULL, 16);
  } else {
    v.t = hive_t_REG_SZ;
    if (!strncmp(p, "expand:", 7)) { v.t = hive_t_REG_EXPAND_SZ; p += 7; }
    if (!quoted(p, text, sizeof text)) return -1;
    for (char *c = text;; c++) { // the file is plain ASCII
      data[v.len++] = *c;
      data[v.len++] = 0;
      if (!*c) break;
    }
  }
  return hivex_node_set_value(h, node, &v, 0);
}

static int edit(const char *hive, const char *name, const char *settings) {
  FILE *f = fopen(settings, "re");
  hive_h *h = f ? hivex_open(hive, HIVEX_OPEN_WRITE) : NULL;
  int r = h ? 0 : -1;
  char line[2048];
  hive_node_h node = 0;
  size_t n = strlen(name);
  while (!r && fgets(line, sizeof line, f)) {
    line[strcspn(line, "\r\n")] = 0;
    if (*line == '[') {
      char *end = strrchr(line, ']'), *path = line + (line[1] == '-' ? 2 : 1);
      node = 0;
      if (end && !strncmp(path, name, n) && path[n] == '\\') {
        *end = 0;
        if (line[1] == '-') r = delete_keys(h, path + n + 1);
        else if (!(node = open_key(h, path + n + 1))) r = -1;
      }
    } else if (node && (*line == '"' || *line == '@')) r = set_value(h, node, line);
    if (r) fprintf(stderr, "registry: %s: %s: %s\n", name, line, strerror(errno));
  }
  if (!r && hivex_commit(h, NULL, 0)) r = -1;
  if (h && hivex_close(h)) r = -1;
  if (f) fclose(f);
  return r;
}

static int mentions(const char *settings, const char *name) {
  FILE *f = fopen(settings, "re");
  char line[2048];
  int found = 0;
  size_t n = strlen(name);
  while (f && !found && fgets(line, sizeof line, f)) found = line[0] == '[' && !strncmp(line + 1, name, n) && line[n + 1] == '\\';
  if (f) fclose(f);
  return found;
}

int registry_apply(const char *volume, const char *settings, const char *tmp) {
  int r = 0;
  for (size_t i = 0; !r && i < sizeof HIVES / sizeof *HIVES; i++) {
    if (!mentions(settings, HIVES[i].name)) continue;
    char copy[4096];
    snprintf(copy, sizeof copy, "%s/%s.hive", tmp, HIVES[i].name);
    r = volume_read(volume, HIVES[i].path, copy);
    if (!r) r = edit(copy, HIVES[i].name, settings);
    if (!r) r = volume_write(volume, HIVES[i].path, copy);
    remove(copy);
  }
  return r;
}
