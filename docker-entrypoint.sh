#!/bin/sh
# Started as root (the default): Docker creates a missing data folder as root, so hand it to
# the user YAHEY! runs as, then drop root. Started with a `user:` line: run as that user.
set -e
if [ "$(id -u)" = 0 ]; then
  owner="${PUID:-1000}:${PGID:-1000}"
  # A failing chown (read-only mount, NFS) is not fatal here: the server reports an unwritable folder itself.
  chown "$owner" "$HPE_DATA_DIR" || true
  # What YAHEY! wrote there, at every start: files put back from a backup with sudo belong to root. By name, because
  # in a parent folder mounted by mistake (/opt/docker:/data) everything else has to keep its owner.
  if [ -e "$HPE_DATA_DIR/auth.json" ] || [ -e "$HPE_DATA_DIR/settings.json" ]; then
    for dir in keys backups; do
      if [ -d "$HPE_DATA_DIR/$dir" ]; then chown "$owner" "$HPE_DATA_DIR/$dir" || true; fi
    done
    for own in "$HPE_DATA_DIR"/auth.json "$HPE_DATA_DIR"/settings.json "$HPE_DATA_DIR"/sessions.json "$HPE_DATA_DIR"/draft.json \
      "$HPE_DATA_DIR"/catalog.json "$HPE_DATA_DIR"/templates.json "$HPE_DATA_DIR"/release.json "$HPE_DATA_DIR"/keys/id_ed25519* "$HPE_DATA_DIR"/backups/????????-??????-???; do
      if [ -e "$own" ]; then chown -R "$owner" "$own" || true; fi
    done
  fi
  # Picture folders that Docker has just created: empty and owned by root. Any other keeps its owner.
  for dir in /icons /images; do
    if [ -d "$dir" ] && [ "$(stat -c %u "$dir")" = 0 ] && [ -z "$(ls -A "$dir")" ]; then chown "$owner" "$dir" || true; fi
  done
  exec su-exec "$owner" "$@"
fi
exec "$@"
