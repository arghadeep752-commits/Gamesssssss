# Cloud PC startup hook. The Windows container sources this file (as
# /run/start.sh) every time it starts, before Windows boots, so the portal is
# running after any restart, not only when the codespace starts.
# It must never fail or wait: the container's own startup goes on right after.
{
  mkdir -p /tmp/cloudpc
  rm -f /tmp/cloudpc/supervisor.pid
  if [ -f /workspaces/cloudpc/cloudpc/start.sh ]; then
    nohup bash /workspaces/cloudpc/cloudpc/start.sh >> /tmp/cloudpc/hook.log 2>&1 < /dev/null &
  fi
} || true
return 0
