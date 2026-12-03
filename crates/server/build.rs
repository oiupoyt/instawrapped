// rust-embed includes each file it finds, but cargo would not notice newly
// added files (Vite renames assets on every build). Watching the directory
// makes a rebuild pick up the current frontend.
fn main() {
    println!("cargo:rerun-if-changed=../../web/dist");
}
