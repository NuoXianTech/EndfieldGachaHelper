use std::path::Path;

#[cfg(target_os = "windows")]
fn matches_install_directory(executable: &Path, install_location: &str) -> bool {
    let location = install_location.trim().trim_matches('"');
    if location.is_empty() {
        return false;
    }
    let Some(directory) = executable.parent() else {
        return false;
    };
    let normalize = |path: &Path| {
        path.canonicalize()
            .unwrap_or_else(|_| path.to_path_buf())
            .to_string_lossy()
            .trim_start_matches(r"\\?\")
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_lowercase()
    };
    normalize(directory) == normalize(Path::new(location))
}

/// A portable archive stays portable even when an installed copy exists elsewhere.
pub fn is_portable_executable(executable: &Path) -> bool {
    if executable
        .parent()
        .is_some_and(|directory| directory.join("portable.flag").is_file())
    {
        return true;
    }
    #[cfg(target_os = "windows")]
    {
        use winreg::{enums::*, RegKey};
        // NSIS uses productName for its uninstall key. Keep the old identifier key
        // as a compatibility fallback, and check the actual installation directory.
        for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
            for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
                for product in ["EndfieldGachaHelper", "com.efgachahelper.dev"] {
                    let key =
                        format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{product}");
                    if let Ok(registry) =
                        RegKey::predef(hive).open_subkey_with_flags(key, KEY_READ | view)
                    {
                        if let Ok(location) = registry.get_value::<String, _>("InstallLocation") {
                            if matches_install_directory(executable, &location) {
                                return false;
                            }
                        }
                    }
                }
            }
        }
    }
    true
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    fn installed_copy_matches_quoted_case_insensitive_location() {
        assert!(matches_install_directory(
            Path::new(r"C:\Apps\EndfieldGachaHelper\efgachahelper.exe"),
            r#""c:\apps\endfieldgachahelper\""#,
        ));
    }

    #[test]
    fn another_copy_is_not_an_installed_executable() {
        assert!(!matches_install_directory(
            Path::new(r"D:\Portable\EndfieldGachaHelper\efgachahelper.exe"),
            r"C:\Apps\EndfieldGachaHelper",
        ));
        assert!(!matches_install_directory(
            Path::new("efgachahelper.exe"),
            ""
        ));
    }
}
