#!/bin/sh
# CarinthiaMesh add-on loader, not part of CoreScope.
# Adds one script tag per mounted add-on to the image's own index.html, then starts
# CoreScope as usual. An add-on whose file is not mounted is simply skipped.
F=/app/public/index.html
for A in display-names.js schema-badge.js repeater-health.js; do
  if [ -f "/app/public/$A" ] && [ -f "$F" ] && ! grep -q "$A" "$F"; then
    sed -i "s#</body>#<script src=\"$A?v=__BUST__\"></script></body>#" "$F" || true
  fi
done
exec /entrypoint.sh "$@"
