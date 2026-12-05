# Cloud PC system image.
#
# Debian 13 (trixie) with an XFCE desktop, TigerVNC and the noVNC web client.
# CI builds it natively for arm64 (phones) and amd64 (Android emulator tests),
# smoke-tests the desktop in Docker, then exports the filesystem to a .tar.zst
# that the Cloud PC app downloads and runs on the phone through proot.
FROM debian:trixie

ARG NOVNC_VERSION=1.6.0
ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

COPY packages.txt optional-packages.txt /tmp/cpc/

RUN set -eux; \
    printf 'APT::Install-Recommends "false";\nAPT::Install-Suggests "false";\n' \
      > /etc/apt/apt.conf.d/00cloudpc-norecommends; \
    apt-get update; \
    apt-get install -y $(grep -vE '^[[:space:]]*(#|$)' /tmp/cpc/packages.txt); \
    for p in $(grep -vE '^[[:space:]]*(#|$)' /tmp/cpc/optional-packages.txt); do \
      apt-get install -y "$p" || echo "CPC-WARN optional package not installed: $p"; \
    done; \
    apt-get clean; \
    rm -rf /var/lib/apt/lists/* /tmp/cpc

# noVNC web client (pinned) – the Cloud PC touch page is added on top of it.
RUN set -eux; \
    mkdir -p /opt/novnc; \
    curl -fsSL --retry 5 "https://github.com/novnc/noVNC/archive/refs/tags/v${NOVNC_VERSION}.tar.gz" \
      | tar -xz -C /opt/novnc --strip-components=1; \
    cd /opt/novnc; \
    rm -rf docs tests snap po utils .github karma.conf.js package.json eslint.config.mjs AUTHORS README.md; \
    test -f core/rfb.js; \
    test -f core/input/keysymdef.js

# Box64 lets ARM phones run x86-64 Linux programs, which is how Wine runs
# Windows programs there. Built from the latest release (Debian's package is
# too old for current Wine).
RUN set -eux; \
    if [ "$(dpkg --print-architecture)" = "arm64" ] && ! command -v box64 > /dev/null; then \
      apt-get update; \
      apt-get install -y cmake make gcc g++; \
      tag="$(curl -fsSL https://api.github.com/repos/ptitSeb/box64/releases/latest | grep -o '"tag_name": *"[^"]*"' | cut -d'"' -f4 || true)"; \
      git clone --depth 1 ${tag:+--branch "$tag"} https://github.com/ptitSeb/box64 /tmp/box64; \
      cmake -S /tmp/box64 -B /tmp/box64/build -DARM_DYNAREC=ON -DCMAKE_BUILD_TYPE=RelWithDebInfo; \
      make -C /tmp/box64/build -j"$(nproc)"; \
      make -C /tmp/box64/build install; \
      rm -rf /tmp/box64; \
      apt-get purge -y cmake make gcc g++; \
      apt-get autoremove -y --purge; \
      apt-get clean; \
      rm -rf /var/lib/apt/lists/*; \
    fi; \
    if command -v box64 > /dev/null; then box64 --version; fi

COPY rootfs/ /

RUN set -eux; \
    chmod 0755 /opt/cloudpc/bin/*; \
    cp -a /opt/novnc-cloudpc/. /opt/novnc/; \
    rm -rf /opt/novnc-cloudpc; \
    /opt/cloudpc/bin/cloudpc-setup-image

WORKDIR /root
CMD ["/opt/cloudpc/bin/start-desktop"]
