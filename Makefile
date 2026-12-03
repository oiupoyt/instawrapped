WASM := target/wasm32-unknown-unknown/release/wrapped_wasm.wasm

.PHONY: wasm check

# Needs the wasm32 target and wasm-bindgen 0.2.130 (Arch: rust-wasm, wasm-bindgen, binaryen).
wasm:
	cargo build -p wrapped-wasm --target wasm32-unknown-unknown --release
	wasm-bindgen --target web --out-dir web/pkg $(WASM)
	wasm-opt -Os --strip-debug --enable-bulk-memory --enable-nontrapping-float-to-int \
		--enable-sign-ext --enable-mutable-globals --enable-reference-types \
		web/pkg/wrapped_wasm_bg.wasm -o web/pkg/wrapped_wasm_bg.wasm

check:
	cargo fmt --all --check
	cargo clippy --workspace --all-targets -- -D warnings
	cargo clippy -p wrapped-wasm --target wasm32-unknown-unknown -- -D warnings
	cargo test --workspace
