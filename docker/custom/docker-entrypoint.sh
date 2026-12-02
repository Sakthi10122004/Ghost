#!/bin/sh
# Entrypoint for the `custom` target: a drop-in for the official ghost:6 image.
# Content lives at $GHOST_CONTENT (/var/lib/ghost/content), like ghost:6, so existing
# docker-compose files, k8s manifests, helm charts and PVCs work unchanged.
#
# Same behaviour as docker/selfhost/docker-entrypoint.sh minus its "content at
# /var/lib/ghost means a stale mount" check, which is the opposite of what we want here.
set -e

case "$*" in
	node*index.js*) isGhost=1 ;;
	*) isGhost= ;;
esac

# Started as root (plain `docker run`): fix ownership of the content volume, then drop to ghost (uid 1000).
# Started as a non-root user (k8s runAsUser: 1000, docker --user): skip this; use fsGroup for volume perms.
if [ -n "$isGhost" ] && [ "$(id -u)" = '0' ]; then
	mkdir -p "$GHOST_CONTENT"
	# -xdev: stay on the volume; -h: change symlinks themselves, never what they point to
	find "$GHOST_CONTENT" -xdev \! -user ghost -exec chown -h ghost:ghost '{}' +
	exec setpriv --reuid=ghost --regid=ghost --init-groups --inh-caps=-all "$0" "$@"
fi

# Seed missing content folders and bundled themes (casper, source) into the volume. Never overwrites.
if [ -n "$isGhost" ]; then
	baseDir="$GHOST_INSTALL/content.orig"
	for src in "$baseDir"/*/ "$baseDir"/themes/*; do
		src="${src%/}"
		target="$GHOST_CONTENT/${src#$baseDir/}"
		mkdir -p "$(dirname "$target")"
		if [ -L "$target" ] && [ ! -e "$target" ]; then
			rm -f "$target"
		fi
		if [ ! -e "$target" ]; then
			tar -cC "$(dirname "$src")" "$(basename "$src")" | tar -xC "$(dirname "$target")"
		fi
	done
fi

exec "$@"
