// Android's iconv does not know Latin-1, the character set of registry key names.
// hivex is built to call these functions instead. License: GPL-3.0-or-later.
#define LATIN1_C
#include "latin1.h"
#include <errno.h>
#include <string.h>

#define TO_LATIN1 ((iconv_t)1)
#define FROM_LATIN1 ((iconv_t)2)

iconv_t registry_iconv_open(const char *to, const char *from) {
  if (!strcmp(to, "LATIN1")) return TO_LATIN1;
  if (!strcmp(from, "LATIN1")) return FROM_LATIN1;
  return iconv_open(to, from);
}

int registry_iconv_close(iconv_t cd) { return cd == TO_LATIN1 || cd == FROM_LATIN1 ? 0 : iconv_close(cd); }

size_t registry_iconv(iconv_t cd, char **in, size_t *in_left, char **out, size_t *out_left) {
  if (!in || !*in) return 0; // a reset, which crashes Android's iconv; UTF-8 and UTF-16LE have nothing to reset
  if (cd != TO_LATIN1 && cd != FROM_LATIN1) return iconv(cd, in, in_left, out, out_left);
  while (*in_left) {
    const unsigned char c = (unsigned char)**in;
    size_t used = 1, made = 1;
    char text[2] = {(char)c, 0};
    if (c >= 0x80 && cd == FROM_LATIN1) {
      text[0] = (char)(0xc0 | c >> 6);
      text[1] = (char)(0x80 | (c & 0x3f));
      made = 2;
    } else if (c >= 0x80) {
      if ((c != 0xc2 && c != 0xc3) || *in_left < 2 || ((*in)[1] & 0xc0) != 0x80) { errno = EILSEQ; return (size_t)-1; }
      text[0] = (char)((c & 3) << 6 | ((*in)[1] & 0x3f));
      used = 2;
    }
    if (*out_left < made) { errno = E2BIG; return (size_t)-1; }
    memcpy(*out, text, made);
    *out += made; *out_left -= made;
    *in += used; *in_left -= used;
  }
  return 0;
}
