//! Native registry lookup for the current user's registered `OpenAI.Codex`
//! package, replacing the PowerShell `Get-AppxPackage` child process on startup.
use std::{collections::HashSet, ffi::OsStr, fs, os::windows::ffi::OsStrExt, path::PathBuf};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
    RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ,
};

const PACKAGES_KEY: &str = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
const PACKAGE_PREFIX: &str = "openai.codex_";
const ERROR_NO_MORE_ITEMS: u32 = 259;
const MAX_MANIFEST_BYTES: u64 = 1024 * 1024;

struct RegKey(HKEY);

impl Drop for RegKey {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: handle was opened by `RegOpenKeyExW` and is owned here.
            unsafe { RegCloseKey(self.0) };
        }
    }
}

fn wide(text: &str) -> Vec<u16> {
    OsStr::new(text).encode_wide().chain(Some(0)).collect()
}

fn open_read(root: HKEY, subkey: &str) -> Option<RegKey> {
    let name = wide(subkey);
    let mut handle: HKEY = std::ptr::null_mut();
    // SAFETY: `name` is NUL-terminated and `handle` is valid output storage.
    let status = unsafe { RegOpenKeyExW(root, name.as_ptr(), 0, KEY_READ, &mut handle) };
    (status == 0 && !handle.is_null()).then_some(RegKey(handle))
}

fn read_string(key: HKEY, value: &str) -> Option<String> {
    let name = wide(value);
    let mut size = 0u32;
    // SAFETY: querying required byte count for NUL-terminated value name.
    let status = unsafe {
        RegGetValueW(
            key,
            std::ptr::null(),
            name.as_ptr(),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut size,
        )
    };
    if status != 0 || size == 0 || size > 64 * 1024 {
        return None;
    }
    let mut buffer = vec![0u16; (size as usize).div_ceil(2)];
    let mut out_size = (buffer.len() * 2) as u32;
    // SAFETY: `buffer` holds `out_size` bytes for the UTF-16 string result.
    let status = unsafe {
        RegGetValueW(
            key,
            std::ptr::null(),
            name.as_ptr(),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
            std::ptr::null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut out_size,
        )
    };
    if status != 0 {
        return None;
    }
    let units = (out_size as usize / 2).min(buffer.len());
    let len = buffer[..units]
        .iter()
        .position(|unit| *unit == 0)
        .unwrap_or(units);
    Some(String::from_utf16_lossy(&buffer[..len]))
}

pub(super) fn registered_applications() -> Option<Vec<PathBuf>> {
    let packages = open_read(HKEY_CURRENT_USER, PACKAGES_KEY)?;
    let mut matched = Vec::new();
    let mut index = 0u32;
    let mut name_buf = vec![0u16; 512];
    loop {
        let mut len = name_buf.len() as u32;
        // SAFETY: `name_buf` is valid writable storage of `len` UTF-16 units.
        let status = unsafe {
            RegEnumKeyExW(
                packages.0,
                index,
                name_buf.as_mut_ptr(),
                &mut len,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if status == ERROR_NO_MORE_ITEMS {
            break;
        }
        index += 1;
        if status != 0 {
            continue;
        }
        let name = String::from_utf16_lossy(&name_buf[..len as usize]);
        if name.len() >= PACKAGE_PREFIX.len()
            && name[..PACKAGE_PREFIX.len()].eq_ignore_ascii_case(PACKAGE_PREFIX)
        {
            matched.push((package_version(&name), name));
        }
    }
    matched.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));

    let mut seen = HashSet::new();
    let mut applications = Vec::new();
    for (_, name) in &matched {
        let Some(pkg) = open_read(packages.0, name) else {
            continue;
        };
        let Some(root_str) = read_string(pkg.0, "PackageRootFolder") else {
            continue;
        };
        let root = PathBuf::from(root_str);
        let manifest_path = root.join("AppxManifest.xml");
        if !fs::metadata(&manifest_path)
            .is_ok_and(|meta| meta.is_file() && meta.len() <= MAX_MANIFEST_BYTES)
        {
            continue;
        }
        let Ok(xml) = fs::read_to_string(&manifest_path) else {
            continue;
        };
        for entry in manifest_executables(&xml) {
            let path = root.join(entry);
            if path.is_absolute() && path.is_file() && seen.insert(super::super::path_key(&path)) {
                applications.push(path);
            }
        }
    }
    if !matched.is_empty() && applications.is_empty() {
        return None;
    }
    Some(applications)
}

/// Parses the dotted version segments from `Name_Version_Arch_ResourceId_PublisherId`.
pub(super) fn package_version(full_name: &str) -> Vec<u64> {
    full_name
        .split('_')
        .nth(1)
        .unwrap_or("")
        .split('.')
        .filter_map(|part| part.parse::<u64>().ok())
        .collect()
}

/// Extracts unique `Executable` attributes from `<Application ...>` elements.
pub(super) fn manifest_executables(xml: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for (at, _) in xml.match_indices("<Application") {
        let rest = &xml[at + "<Application".len()..];
        if !rest.starts_with(char::is_whitespace) {
            continue; // skip `<Applications>`
        }
        let Some(end) = rest.find('>') else {
            continue;
        };
        let tag = &rest[..end];
        if let Some(entry) = attribute(tag, "Executable") {
            let normalized = entry.replace('/', "\\").to_ascii_lowercase();
            if !entry.is_empty() && seen.insert(normalized) {
                out.push(entry);
            }
        }
    }
    out
}

fn attribute(tag: &str, name: &str) -> Option<String> {
    let mut rest = tag;
    while let Some(at) = rest.find(name) {
        let before = rest[..at].chars().next_back();
        let after = rest[at + name.len()..].trim_start();
        rest = &rest[at + name.len()..];
        if !before.is_some_and(char::is_whitespace) {
            continue;
        }
        let Some(value) = after.strip_prefix('=').map(str::trim_start) else {
            continue;
        };
        let quote = value.chars().next().filter(|c| *c == '"' || *c == '\'')?;
        let value = &value[1..];
        return Some(value[..value.find(quote)?].to_owned());
    }
    None
}
