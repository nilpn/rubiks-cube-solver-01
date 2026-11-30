#!/bin/sh
set -eu
cd "$(dirname "$0")"
em++ -O3 -flto -fwasm-exceptions -Iinclude src/info.cpp src/CubieCube.cpp src/coords.cpp src/Search.cpp wasm-wrapper.cpp -sSTANDALONE_WASM=1 -sFILESYSTEM=0 -sSUPPORT_LONGJMP=0 -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=268435456 '-sEXPORTED_FUNCTIONS=[_initialize,_input_ptr,_output_ptr,_last_nodes,_solve_budget]' -Wl,--no-entry -o ../min2phase-cxx.wasm
