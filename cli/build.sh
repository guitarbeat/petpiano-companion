#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .petpiano-build
build_dir=$(mktemp -d .petpiano-build/build.XXXXXX)
trap 'rm -rf "$build_dir"' 0
swiftc cli/CoreBluetooth.swift -o "$build_dir/petpiano-ble" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker cli/BluetoothInfo.plist
mv "$build_dir/petpiano-ble" .petpiano-build/petpiano-ble
