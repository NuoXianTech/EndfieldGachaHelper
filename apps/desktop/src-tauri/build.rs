fn main() {
    // 图标变更时重新编译 Windows 资源，避免增量构建继续嵌入旧图标。
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
