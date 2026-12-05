WASM := target/wasm32-unknown-unknown/release/wrapped_wasm.wasm

.PHONY: wasm web release dist check demo e2e

# Needs the wasm32 target and wasm-bindgen 0.2.130 (Arch: rust-wasm, wasm-bindgen, binaryen).
wasm:
	cargo build -p wrapped-wasm --target wasm32-unknown-unknown --release
	wasm-bindgen --target web --out-dir web/pkg $(WASM)
	wasm-opt -Os --strip-debug --enable-bulk-memory --enable-nontrapping-float-to-int \
		--enable-sign-ext --enable-mutable-globals --enable-reference-types \
		web/pkg/wrapped_wasm_bg.wasm -o web/pkg/wrapped_wasm_bg.wasm

web: wasm
	cd web && npm ci && npm run check && npm run build

# Single binary with the frontend embedded.
release: web
	cargo build --release -p instawrapped

# Static Linux tarballs (x86_64 + aarch64) with the deploy files. See README.
dist: web
	tools/dist.sh

demo:
	mkdir -p exports && python3 tools/make_demo_export.py exports/demo-export.zip

# Needs `make release demo` and the server running on 127.0.0.1:8099.
e2e:
	cd web && npm run e2e

check:
	cargo fmt --all --check
	cargo clippy --workspace --all-targets -- -D warnings
	cargo clippy -p wrapped-wasm --target wasm32-unknown-unknown -- -D warnings
	cargo test --workspace
	cd web && npm run check
