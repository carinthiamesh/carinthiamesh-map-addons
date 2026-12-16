#!/bin/sh
# Copies display-names.js into addons/3d-map/bridge.js, between the two marker lines.
# The 3D map is its own page and does not load the add-on, so it carries a copy.
# Run after every change to display-names.js, then commit both files.
set -e
D=$(dirname "$0")
B="$D/../3d-map/bridge.js"
S="$D/display-names.js"
START='// >>> display-names (copy of addons/display-names/display-names.js, run sync-bridge.sh) >>>'
ENDM='// <<< display-names <<<'
awk -v src="$S" -v MSTART="$START" -v MEND="$ENDM" '
function emit(  l) { print MSTART; while ((getline l < src) > 0) print l; close(src); print MEND }
$0 == MSTART { emit(); skip = 1; done = 1; next }
$0 == MEND   { skip = 0; next }
skip        { next }
!done && $0 == "(function () {" { emit(); done = 1 }
{ print }
END { if (!done) { print "sync-bridge: insertion point not found" > "/dev/stderr"; exit 1 } }
' "$B" > "$B.new"
cat "$B.new" > "$B"
rm -f "$B.new"
echo "updated $B"
