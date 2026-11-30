Source: https://github.com/lilborgo/min2phaseCXX
Commit: db0ee5f431178f2153f9aa60581bd6ca59e89391
Copyright (C) 2022 Borgo Federico; based on min2phase by Shuang Chen.
This derivative uses GPLv3-or-later. See ../../NOTICE for upstream attribution and the complete licence.

Changes: added counts on all recursive search calls, a hard total-node budget,
an optional stop length, and C-compatible WASM exports. Native WASM exceptions
unwind budget exhaustion to Search::solve, returning the best complete solution.
Only core info, cubie, coordinate and search code is included; no HTTP, file,
random generation, threading or test code is linked.

Build: install Emscripten (initial build used Ubuntu 24.04 package 3.1.6), then
run `sh vendor/min2phase-cxx-source/build.sh` from the repository root.
The Node wrapper ../min2phase-cxx.mjs initializes tables once. The module has zero host imports. Memory-growth notification is a local no-op,
and fatal process exit is a local WASM trap.
