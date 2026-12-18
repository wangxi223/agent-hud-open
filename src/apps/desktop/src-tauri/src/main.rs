#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;

#[cfg(target_os = "windows")]
mod canonical_windows;
#[cfg(target_os = "windows")]
use canonical_windows::platform_canonical_executable;

#[cfg(not(target_os = "windows"))]
mod canonical_unix;
#[cfg(not(target_os = "windows"))]
use canonical_unix::platform_canonical_executable;

fn canonical_executable() -> Option<PathBuf> {
    if let Some(configured) =
        option_env!("AGENT_HUD_CANONICAL_EXECUTABLE").filter(|s| !s.is_empty())
    {
        return Some(PathBuf::from(configured));
    }
    platform_canonical_executable()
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
