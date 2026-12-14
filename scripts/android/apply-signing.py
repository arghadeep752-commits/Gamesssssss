#!/usr/bin/env python3
"""Points the generated Android project's release build at Gitazen's own upload key.

Run after `expo prebuild`. Reads the keystore location and passwords from the
environment (GITAZEN_KEYSTORE, GITAZEN_KEY_ALIAS, GITAZEN_STORE_PASS) so no
secret is written into the project files. Without them the build keeps Expo's
default debug signing, which is fine for local testing but not for the Play Store.
"""
import os
import re
import sys

path = os.path.join('android', 'app', 'build.gradle')
src = open(path).read()
if 'gitazenRelease' in src:
    print('[signing] already applied')
    sys.exit(0)

block = '''
        gitazenRelease {
            storeFile file(System.getenv("GITAZEN_KEYSTORE") ?: "debug.keystore")
            storePassword System.getenv("GITAZEN_STORE_PASS") ?: "android"
            keyAlias System.getenv("GITAZEN_KEY_ALIAS") ?: "androiddebugkey"
            keyPassword System.getenv("GITAZEN_STORE_PASS") ?: "android"
        }'''

m = re.search(r'signingConfigs\s*\{', src)
if not m:
    sys.exit('[signing] signingConfigs block not found in build.gradle')
src = src[: m.end()] + block + src[m.end():]

rel = re.search(r'buildTypes\s*\{.*?release\s*\{(.*?)\n\s*\}', src, re.S)
if not rel:
    sys.exit('[signing] release build type not found')
body = rel.group(1)
if 'signingConfig signingConfigs.debug' not in body:
    sys.exit('[signing] release build type has an unexpected signingConfig')
new_body = body.replace('signingConfig signingConfigs.debug', 'signingConfig signingConfigs.gitazenRelease', 1)
src = src[: rel.start(1)] + new_body + src[rel.end(1):]
open(path, 'w').write(src)
print('[signing] release builds now use', 'the Gitazen upload key' if os.environ.get('GITAZEN_KEYSTORE') else 'the debug key (no GITAZEN_KEYSTORE set)')
