#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Component, Path, PathBuf};

fn installed_windows_executable(exe: &Path) -> Option<PathBuf> {
    if !exe.is_absolute() || !exe.is_file() {
        return None;
    }
    let name = exe.file_name()?.to_str()?;
    if !name.eq_ignore_ascii_case("Agent HUD.exe") {
        return None;
    }
    if exe.components().any(|component| {
        matches!(
            component,
            Component::Normal(part) if part.to_str().is_some_and(|s| s.eq_ignore_ascii_case("target"))
        )
    }) {
        return None;
    }
    let dir = exe.parent()?;
    (dir.join("agent-hud-engine.exe").is_file() && dir.join("uninstall.exe").is_file())
        .then(|| exe.to_path_buf())
}

fn canonical_executable() -> Option<PathBuf> {
    if let Some(configured) =
        option_env!("AGENT_HUD_CANONICAL_EXECUTABLE").filter(|s| !s.is_empty())
    {
        return Some(PathBuf::from(configured));
    }
    if cfg!(target_os = "windows") {
        return std::env::current_exe()
            .ok()
            .and_then(|exe| installed_windows_executable(&exe));
    }
    None
}

fn main() {
    agent_hud_host::run_with_options(
        tauri::generate_context!(),
        None,
        agent_hud_host::HostOptions {
            canonical_executable: canonical_executable(),
        },
    );
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::installed_windows_executable;

    fn touch(path: &std::path::Path) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b"MZ").unwrap();
    }

    #[test]
    fn installed_windows_folder_becomes_canonical_executable() {
        let root = std::env::temp_dir().join(format!("agent-hud-main-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let exe = root.join("Agent HUD.exe");
        touch(&exe);
        touch(&root.join("agent-hud-engine.exe"));
        assert_eq!(installed_windows_executable(&exe), None);
        touch(&root.join("uninstall.exe"));
        assert_eq!(installed_windows_executable(&exe), Some(exe));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn target_directory_is_never_canonical() {
        let root =
            std::env::temp_dir().join(format!("agent-hud-target-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let exe = root.join("target/release/Agent HUD.exe");
        touch(&exe);
        touch(&root.join("target/release/agent-hud-engine.exe"));
        touch(&root.join("target/release/uninstall.exe"));
        assert_eq!(installed_windows_executable(&exe), None);
        let _ = std::fs::remove_dir_all(&root);
    }
}
