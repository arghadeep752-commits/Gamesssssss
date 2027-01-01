#pragma once
#include <stdbool.h>
#include <stddef.h>
// Reads one field of an application/x-www-form-urlencoded body. False if absent.
bool form_get(const char *body, const char *name, char *out, size_t cap);
// Escapes text for use inside HTML, including attribute values.
size_t html_escape(char *out, size_t cap, const char *in);
