// Included before hivex's own code: see latin1.c. License: GPL-3.0-or-later.
#pragma once
#include <iconv.h>

iconv_t registry_iconv_open(const char *to, const char *from);
int registry_iconv_close(iconv_t cd);
size_t registry_iconv(iconv_t cd, char **in, size_t *in_left, char **out, size_t *out_left);

#ifndef LATIN1_C
#define iconv_open registry_iconv_open
#define iconv_close registry_iconv_close
#define iconv registry_iconv
#endif
