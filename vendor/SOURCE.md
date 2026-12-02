# min2phase C++ source and binary

The runtime module is the compiled min2phase WASM, stored as deterministic
gzip. Node's built-in zlib expands it in memory before instantiation; no
external code, installation, subprocess, or temporary file is needed.

SHA-256 of the decompressed WASM:
`f6e8a6b0088772cb298a37a5d60584ee16e83e81897897369a68788449cdad91`

Complete corresponding source, the build script, and upstream attribution
are in `min2phase-cxx-source.tar.gz`. Extract and build from the repository root:

```sh
tar -xzf vendor/min2phase-cxx-source.tar.gz -C vendor
sh vendor/min2phase-cxx-source/build.sh
```

The table is built in memory from the solved state and tracks edge flip, slice
position, and corner twist together. It stores exact distances through radius
eight and uses nine as the lower bound for unvisited states. The solver
keeps its original deterministic node cap and validates every answer.

To package a rebuilt binary:

```sh
python - <<'PY'
from pathlib import Path
import gzip
p = Path('vendor/min2phase-cxx.wasm')
p.with_suffix('.wasm.gz').write_bytes(gzip.compress(p.read_bytes(), mtime=0))
PY
```

See `../NOTICE` for copyright attribution and the complete GPL licence.
