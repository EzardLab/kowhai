#!/usr/bin/env bash
set -euo pipefail

ZOTERO_READER_REPO="https://github.com/zotero/reader.git"
ZOTERO_READER_COMMIT="3c40b932f7cdce17702a5c0927452b3ea6efa2dd"

bridge_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target_dir="$bridge_dir/public/zotero-reader"
work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

git -C "$work_dir" init -q reader
git -C "$work_dir/reader" remote add origin "$ZOTERO_READER_REPO"
git -C "$work_dir/reader" fetch -q --depth 1 origin "$ZOTERO_READER_COMMIT"
git -C "$work_dir/reader" checkout -q FETCH_HEAD
git -C "$work_dir/reader" submodule update -q --init --recursive --depth 1

cd "$work_dir/reader"
export NODE_OPTIONS=--openssl-legacy-provider
npm ci --no-audit --no-fund
PDFJS_CONFIG=web bash pdfjs/build
npx webpack --config-name web

rm -rf "$target_dir"
mkdir -p "$target_dir"
cp -R build/web/. "$target_dir/"
cp COPYING "$target_dir/COPYING"
printf '%s\n' \
  "zotero/reader web build" \
  "Source: $ZOTERO_READER_REPO" \
  "Commit: $ZOTERO_READER_COMMIT" \
  "Built by packages/reader-bridge/scripts/build-zotero-reader.sh" \
  "License: GNU AGPL v3, see COPYING" > "$target_dir/SOURCE.txt"
echo "Built zotero/reader $ZOTERO_READER_COMMIT into $target_dir"
