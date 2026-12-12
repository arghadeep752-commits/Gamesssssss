#!/usr/bin/env bash
# Shows what your Cloud PC is doing. Codespaces counts terminal output as
# activity, so this live log also keeps the codespace running while Windows
# and Unity install, and while you use the PC from the app.
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
bash "$DIR/start.sh" > /dev/null 2>&1
LOG=/tmp/cloudpc/console.log
touch "$LOG"
URL=""
if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
  URL="https://${CODESPACE_NAME}-8080.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/"
fi
printf '\n  \033[1;36mCloud PC\033[0m  Windows 11 + Unity 6\n'
printf '  Open the Cloud PC Windows app on your phone and tap Start.\n'
[ -n "$URL" ] && printf '  In a browser: %s\n' "$URL"
printf '  Keep this tab open while the PC sets up or is in use.\n\n'
exec tail -n 40 -F "$LOG"
