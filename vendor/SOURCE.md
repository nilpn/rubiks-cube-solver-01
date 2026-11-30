# min2phase C++ source and binary

The runtime module is the original submitted WASM, stored as deterministic
gzip. Node's built-in zlib expands it in memory before instantiation; no
external code, installation, subprocess, or temporary file is needed.

SHA-256 of the decompressed WASM:
`701d338169e5639bfbd37e138f9de9e886c0484f041a8cc627045800f68092a7`

Complete corresponding source, including the original build script and
upstream attribution, is in `min2phase-cxx-source.tar.gz`. It is unchanged.
Extract it from the repository root with:

```sh
tar -xzf vendor/min2phase-cxx-source.tar.gz -C vendor
sh vendor/min2phase-cxx-source/build.sh
```

The original build used Emscripten 3.1.6. To package a rebuilt binary:

```sh
python - <<'PY'
from pathlib import Path
import gzip
p = Path('vendor/min2phase-cxx.wasm')
p.with_suffix('.wasm.gz').write_bytes(gzip.compress(p.read_bytes(), mtime=0))
PY
```

See `../NOTICE` for copyright attribution and the complete GPL licence.
