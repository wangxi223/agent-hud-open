use super::*;

fn file(path: &Path) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, b"synthetic executable fixture").unwrap();
}
fn environment(root: &Path) -> Environment {
    Environment::from([
        (
            "LOCALAPPDATA".into(),
            root.join("local").to_string_lossy().into_owned(),
        ),
        (
            "ProgramFiles".into(),
            root.join("programs").to_string_lossy().into_owned(),
        ),
    ])
}
fn runtime(root: &Path, hash: &str, modified: u64) -> PathBuf {
    let folder = root.join("local/OpenAI/Codex/bin").join(hash);
    for name in CACHE_FILES {
        file(&folder.join(name));
    }
    let engine = folder.join("codex.exe");
    fs::File::options()
        .write(true)
        .open(&engine)
        .unwrap()
        .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(modified))
        .unwrap();
    engine
}

#[test]
fn registered_desktop_engine_precedes_normal_install_and_complete_cached_runtimes() {
    let root = tempfile::tempdir().unwrap();
    let root = root.path();
    let application = root.join("WindowsApps/OpenAI.Codex_fixture/app/ChatGPT.exe");
    file(&application);
    let bundled = application.parent().unwrap().join("resources/codex.exe");
    file(&bundled);
    let normal = root.join("local/Programs/Codex/resources/codex.exe");
    file(&normal);
    let old = runtime(root, "0123456789abcdef", 1_700_000_000);
    let new = runtime(root, "fedcba9876543210", 1_700_000_100);
    runtime(root, ".staging-1111111111111111-temp", 1_700_000_300);
    file(&root.join("local/OpenAI/Codex/bin/2222222222222222/codex.exe"));
    let found = locate(root, &environment(root), std::slice::from_ref(&application));
    assert!(found.installed);
    assert_eq!(found.engines, [bundled, normal, new, old]);
    assert_eq!(found.applications, [application]);
}

#[test]
fn the_store_app_is_started_before_a_copy_in_the_usual_folders() {
    let root = tempfile::tempdir().unwrap();
    let root = root.path();
    let store = root.join("WindowsApps/OpenAI.Codex_fixture/app/Codex.exe");
    file(&store);
    let usual = root.join("local/Programs/Codex/Codex.exe");
    file(&usual);
    file(&root.join("programs/ChatGPT/resources/codex.exe"));
    let found = locate(root, &environment(root), std::slice::from_ref(&store));
    assert_eq!(found.applications, [store, usual]);
}

#[test]
fn a_registered_app_is_detected_even_when_its_cli_is_unavailable() {
    let root = tempfile::tempdir().unwrap();
    let application = root.path().join("package/app/ChatGPT.exe");
    file(&application);
    let found = locate(root.path(), &environment(root.path()), &[application]);
    assert!(found.installed);
    assert!(found.engines.is_empty());
}

#[test]
fn the_registered_runtime_hash_selects_its_copy_before_newer_unrelated_caches() {
    let root = tempfile::tempdir().unwrap();
    let root = root.path();
    let application = root.join("package/app/ChatGPT.exe");
    file(&application);
    let resources = application.parent().unwrap().join("resources");
    for name in CACHE_FILES {
        file(&resources.join(name));
    }
    // Independently computed from the fixture bytes with the official at/ct algorithm.
    assert_eq!(
        runtime_hash(&resources).as_deref(),
        Some("6128ded9feafc5e2")
    );
    let matching = runtime(root, "6128ded9feafc5e2", 1_700_000_000);
    let unrelated = runtime(root, "ffffffffffffffff", 1_700_000_100);
    let found = locate(root, &environment(root), &[application]);
    assert_eq!(
        found.engines,
        [matching, resources.join("codex.exe"), unrelated]
    );
}

#[test]
fn expired_or_removed_registered_apps_are_queried_again() {
    let root = tempfile::tempdir().unwrap();
    let application = root.path().join("package/app/ChatGPT.exe");
    file(&application);
    let now = Instant::now();
    let found = Registered {
        checked: now,
        applications: vec![application.clone()],
    };
    assert!(found.reusable(now + Duration::from_secs(299)));
    assert!(!found.reusable(now + Duration::from_secs(300)));
    fs::remove_file(application).unwrap();
    assert!(!found.reusable(now));
    let absent = Registered {
        checked: now,
        applications: vec![],
    };
    assert!(absent.reusable(now + Duration::from_secs(59)));
    assert!(!absent.reusable(now + Duration::from_secs(60)));
}

#[test]
fn registry_helpers_sort_versions_and_extract_unique_executables() {
    let mut names = [
        "OpenAI.Codex_26.900.1.0_x64__2p2nqsd0c76g0",
        "OpenAI.Codex_26.1215.5372.0_x64__2p2nqsd0c76g0",
        "OpenAI.Codex_26.1016.61520.0_x64__2p2nqsd0c76g0",
    ];
    names.sort_by_key(|a| std::cmp::Reverse(registry::package_version(a)));
    assert_eq!(names[0], "OpenAI.Codex_26.1215.5372.0_x64__2p2nqsd0c76g0");
    assert_eq!(names[1], "OpenAI.Codex_26.1016.61520.0_x64__2p2nqsd0c76g0");

    let xml = r#"<Package><Applications>
      <Application Id="App" Executable="app/ChatGPT.exe" />
      <Application Id="Alias" Executable='APP\ChatGPT.exe' />
      <Application Id="Runner" Executable="app/resources/codex-command-runner.exe" />
    </Applications></Package>"#;
    assert_eq!(
        registry::manifest_executables(xml),
        vec!["app/ChatGPT.exe", "app/resources/codex-command-runner.exe"]
    );
}

#[test]
fn runtime_hash_persists_to_disk_and_invalidates_on_change() {
    let root = tempfile::tempdir().unwrap();
    let resources = root.path().join("resources");
    for name in CACHE_FILES {
        file(&resources.join(name));
    }
    let cache = root.path().join("cache/codex-runtime-hash.json");
    let first = runtime_hash_with_cache(&resources, Some(&cache)).unwrap();
    assert_eq!(first, "6128ded9feafc5e2");
    assert!(cache.is_file());

    // Tamper the cached hash in place with matching stamps: a warm lookup must reuse disk cache.
    let mut saved: serde_json::Value = serde_json::from_slice(&fs::read(&cache).unwrap()).unwrap();
    saved["hash"] = serde_json::json!("0011223344556677");
    fs::write(&cache, serde_json::to_vec(&saved).unwrap()).unwrap();
    // Use a different spelling/directory case to prove comparable_folder matches.
    let other_case = PathBuf::from(resources.to_string_lossy().to_uppercase());
    assert_eq!(
        runtime_hash_with_cache(&other_case, Some(&cache)).as_deref(),
        Some("0011223344556677")
    );

    // Changing a binary's length invalidates both memory and disk caches.
    fs::write(resources.join("codex.exe"), b"changed executable bytes").unwrap();
    let updated = runtime_hash_with_cache(&resources, Some(&cache)).unwrap();
    assert_ne!(updated, "0011223344556677");
    assert_ne!(updated, first);
}

#[test]
fn locate_deduplicates_engines_for_applications_in_same_directory() {
    let root = tempfile::tempdir().unwrap();
    let root = root.path();
    let app_a = root.join("package/app/ChatGPT.exe");
    let app_b = root.join("package/app/Codex.exe");
    file(&app_a);
    file(&app_b);
    let resources = app_a.parent().unwrap().join("resources");
    for name in CACHE_FILES {
        file(&resources.join(name));
    }
    let hash = runtime_hash(&resources).unwrap();
    let matching = runtime(root, &hash, 1_700_000_000);
    let found = locate(root, &environment(root), &[app_a, app_b]);
    assert_eq!(found.engines, [matching, resources.join("codex.exe")]);
}
