#!/bin/sh
set -eu
umask 022

REPO_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
ARCH="$(dpkg --print-architecture)"
OUTPUT_DIR="${1:-"$REPO_ROOT/../dist"}"

if [ "$ARCH" != "amd64" ]; then
    echo "Nieobsługiwana architektura: $ARCH" >&2
    exit 1
fi

SNAPSHOT_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kicia-graf-index.XXXXXX")"
BUILD_DIR=""

cleanup() {
    [ -z "$BUILD_DIR" ] || rm -rf "$BUILD_DIR"
    rm -rf "$SNAPSHOT_DIR"
}
trap cleanup EXIT

SOURCE_ROOT="$SNAPSHOT_DIR/source"
mkdir -p "$SOURCE_ROOT"

echo "Eksportuję źródła z indeksu Git..."
git -C "$REPO_ROOT" checkout-index --all --prefix="$SOURCE_ROOT/"

[ -f "$SOURCE_ROOT/VERSION" ] || {
    echo "Brakuje pliku VERSION w indeksie Git." >&2
    exit 1
}
VERSION="$(tr -d '\r\n' < "$SOURCE_ROOT/VERSION")"
case "$VERSION" in
    ""|*[!0-9.]*)
        echo "Nieprawidłowa wersja w pliku VERSION: $VERSION" >&2
        exit 1
        ;;
esac
OUTPUT_FILE="$OUTPUT_DIR/kicia-graf-local_${VERSION}_${ARCH}.deb"

if [ -e "$OUTPUT_FILE" ]; then
    echo "Pakiet już istnieje. Nie nadpisuję: $OUTPUT_FILE" >&2
    exit 1
fi

for file in \
    VERSION \
    app/__main__.py \
    app/launcher.py \
    app/display_compat.py \
    static/index.html \
    packaging/launcher/kicia-graf \
    packaging/desktop/kicia-graf.desktop \
    docs/deb-installation.md \
    docs/display-compatibility.md \
    docs/display-troubleshooting.md \
    docs/release-1.1.0.md
do
    [ -f "$SOURCE_ROOT/$file" ] || {
        echo "Brakuje wymaganego pliku w stagingu: $file" >&2
        exit 1
    }
done

for size in 16 24 32 48 64 128 256; do
    icon="$SOURCE_ROOT/packaging/icons/hicolor/${size}x${size}/apps/kicia-graf.png"
    [ -f "$icon" ] || {
        echo "Brakuje ikony: $icon" >&2
        exit 1
    }
done

BUILD_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kicia-graf-deb.XXXXXX")"
PACKAGE="$BUILD_DIR/package"

mkdir -p \
    "$PACKAGE/DEBIAN" \
    "$PACKAGE/opt/kicia-graf" \
    "$PACKAGE/usr/bin" \
    "$PACKAGE/usr/share/applications" \
    "$PACKAGE/usr/share/doc/kicia-graf-local"

cp -a "$SOURCE_ROOT/app" "$SOURCE_ROOT/static" "$PACKAGE/opt/kicia-graf/"
install -m 0644 "$SOURCE_ROOT/VERSION" "$PACKAGE/opt/kicia-graf/VERSION"

find "$PACKAGE/opt/kicia-graf" -type d -name __pycache__ \
    -prune -exec rm -rf {} +

find "$PACKAGE/opt/kicia-graf" -type f -name '*.pyc' -delete

install -m 0755 \
    "$SOURCE_ROOT/packaging/launcher/kicia-graf" \
    "$PACKAGE/usr/bin/kicia-graf"

install -m 0644 \
    "$SOURCE_ROOT/packaging/desktop/kicia-graf.desktop" \
    "$PACKAGE/usr/share/applications/kicia-graf.desktop"

install -m 0644 \
    "$SOURCE_ROOT/LICENSE" \
    "$SOURCE_ROOT/THIRD_PARTY_NOTICES.md" \
    "$SOURCE_ROOT/docs/deb-installation.md" \
    "$SOURCE_ROOT/docs/display-compatibility.md" \
    "$SOURCE_ROOT/docs/display-troubleshooting.md" \
    "$SOURCE_ROOT/docs/release-1.1.0.md" \
    "$PACKAGE/usr/share/doc/kicia-graf-local/"

for size in 16 24 32 48 64 128 256; do
    install -D -m 0644 \
        "$SOURCE_ROOT/packaging/icons/hicolor/${size}x${size}/apps/kicia-graf.png" \
        "$PACKAGE/usr/share/icons/hicolor/${size}x${size}/apps/kicia-graf.png"
done

cat > "$PACKAGE/DEBIAN/control" <<CONTROL
Package: kicia-graf-local
Version: $VERSION
Section: utils
Priority: optional
Architecture: $ARCH
Maintainer: sand-clown <sand-clown@niebieskiekran.pl>
Depends: python3, python3-webview
Description: Local desktop application for project planning
 Kicia Graf Local is a desktop application for planning and organizing
 projects using local files.
CONTROL

chmod 0755 "$PACKAGE/DEBIAN"
chmod 0644 "$PACKAGE/DEBIAN/control"

find "$PACKAGE" -type d -exec chmod 0755 {} +
find "$PACKAGE" -type f -exec chmod 0644 {} +
chmod 0755 "$PACKAGE/usr/bin/kicia-graf"

mkdir -p "$OUTPUT_DIR"

dpkg-deb --build --root-owner-group "$PACKAGE" "$OUTPUT_FILE"

echo
echo "========== GOTOWY PAKIET =========="
dpkg-deb --field "$OUTPUT_FILE" Package Version Architecture Depends
ls -lh "$OUTPUT_FILE"
echo "$OUTPUT_FILE"
