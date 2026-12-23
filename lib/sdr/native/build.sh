#!/bin/sh
# Recompila o miolo do rádio (só para quem mexer em dsp.c). Precisa de clang e lld:
#   sudo apt install clang lld && sh lib/sdr/native/build.sh
set -e; cd "$(dirname "$0")"
OPT="--target=wasm32 -O3 -ffast-math -nostdlib -fno-builtin-memset -mbulk-memory -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=16384"
clang $OPT -msimd128 -o simd.wasm dsp.c
clang $OPT -o plain.wasm dsp.c
{ echo "// Gerado por native/build.sh a partir de native/dsp.c — não edite à mão."
  echo "export const SIMD = \"$(base64 -w0 simd.wasm)\";"
  echo "export const PLAIN = \"$(base64 -w0 plain.wasm)\";"; } > ../dsp-wasm.mjs
ls -l simd.wasm plain.wasm; rm -f simd.wasm plain.wasm
