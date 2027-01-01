#include "form.h"
#include <string.h>

static int hex(char c)
{
    return c >= '0' && c <= '9' ? c - '0' : (c | 32) >= 'a' && (c | 32) <= 'f' ? (c | 32) - 'a' + 10 : -1;
}

bool form_get(const char *b, const char *name, char *out, size_t cap)
{
    size_t ln = strlen(name);
    while (*b) {
        if (!strncmp(b, name, ln) && b[ln] == '=') {
            size_t n = 0;
            for (b += ln + 1; *b && *b != '&'; b++) {
                char c = *b == '+' ? ' ' : *b;
                if (*b == '%' && hex(b[1]) >= 0 && hex(b[2]) >= 0) { c = hex(b[1]) << 4 | hex(b[2]); b += 2; }
                if (n + 1 < cap && c) out[n++] = c;
            }
            out[n] = 0;
            return true;
        }
        b = strchr(b, '&');
        if (!b) break;
        b++;
    }
    return false;
}

size_t html_escape(char *out, size_t cap, const char *in)
{
    size_t n = 0;
    for (; *in; in++) {
        const char *r = *in == '<' ? "&lt;" : *in == '>' ? "&gt;" : *in == '&' ? "&amp;" : *in == '"' ? "&quot;" : *in == '\'' ? "&#39;" : NULL;
        size_t k = r ? strlen(r) : 1;
        if (n + k >= cap) break;
        memcpy(out + n, r ? r : in, k);
        n += k;
    }
    out[n] = 0;
    return n;
}
