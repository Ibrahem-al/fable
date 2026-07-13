// Fable desktop shell library — OWNER: W7 packaging.
//
// Rust side of the desktop VaultAdapter seam. The JS `TauriBackend`
// (src/core/vault/tauri-adapter.ts) drives this via:
//   - @tauri-apps/plugin-fs      → readTextFile/writeTextFile/readFile/writeFile/
//                                   mkdir/exists/stat/rename/remove  (absolute paths)
//   - core.invoke('list_vault')  → one round-trip recursive tree + stats
//   - core.invoke('trash_path')  → OS trash (trash crate)
//   - event.listen('fable://vault-event') → batched notify-debouncer FS events
//   - core.convertFileSrc        → asset:// protocol for vault images/attachments
//
// All paths crossing the IPC boundary are VAULT-RELATIVE, '/'-separated, with
// dot-segments (.obsidian, .git, .trash) filtered out unless includeConfig — this
// mirrors the FSA/memory adapters and TauriVaultAdapter.listAll's own hidden()
// filter.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use notify::event::{ModifyKind, RenameMode};
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use notify_debouncer_full::{new_debouncer, DebounceEventResult, Debouncer, FileIdMap};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

/// FileStats shape expected by core/types.ts (ms since epoch, bytes).
#[derive(Serialize)]
struct FileStats {
    ctime: u64,
    mtime: u64,
    size: u64,
}

/// Result of the one-round-trip `list_vault` command (TauriListing in the seam).
#[derive(Serialize)]
struct TauriListing {
    files: Vec<String>,
    folders: Vec<String>,
    stats: HashMap<String, FileStats>,
}

/// A single "fable://vault-event" payload entry (TauriVaultEvent in the seam).
#[derive(Serialize, Clone)]
struct VaultEvent {
    #[serde(rename = "type")]
    kind_: &'static str,
    path: String,
    #[serde(rename = "oldPath", skip_serializing_if = "Option::is_none")]
    old_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    kind: Option<&'static str>,
}

type FableDebouncer = Debouncer<RecommendedWatcher, FileIdMap>;

struct WatchGuard {
    root: PathBuf,
    _debouncer: FableDebouncer,
}

/// Holds the live vault watcher; replaced when the user opens a different vault.
#[derive(Default)]
struct WatchState {
    inner: Mutex<Option<WatchGuard>>,
}

fn to_ms(t: std::io::Result<SystemTime>) -> u64 {
    t.ok()
        .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Recursively collect vault-relative files/folders (+ stats) under `dir`.
fn walk(base: &Path, dir: &Path, include_config: bool, out: &mut TauriListing) {
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return, // unreadable subdir: skip, never fail the whole listing
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !include_config && name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let rel = match path.strip_prefix(base) {
            Ok(r) => r.to_string_lossy().replace('\\', "/"),
            Err(_) => continue,
        };
        let file_type = match entry.file_type() {
            Ok(ft) => ft,
            Err(_) => continue,
        };
        if file_type.is_dir() {
            out.folders.push(rel.clone());
            walk(base, &path, include_config, out);
        } else if file_type.is_file() {
            if let Ok(meta) = entry.metadata() {
                out.stats.insert(
                    rel.clone(),
                    FileStats {
                        ctime: to_ms(meta.created()),
                        mtime: to_ms(meta.modified()),
                        size: meta.len(),
                    },
                );
            }
            out.files.push(rel);
        }
    }
}

/// One IPC round-trip: full recursive listing of the vault. Also (re)starts the
/// FS watcher for `root` so external edits stream in as fable://vault-event.
#[tauri::command]
fn list_vault(
    app: AppHandle,
    state: State<WatchState>,
    root: String,
    include_config: Option<bool>,
) -> Result<TauriListing, String> {
    let include_config = include_config.unwrap_or(false);
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        return Err(format!("vault root is not a directory: {root}"));
    }
    let mut listing = TauriListing {
        files: Vec::new(),
        folders: Vec::new(),
        stats: HashMap::new(),
    };
    walk(&base, &base, include_config, &mut listing);
    ensure_watch(&app, &state, &base);
    Ok(listing)
}

/// Move a file/folder to the OS trash. Returns false on any failure (the JS
/// adapter treats false as "fell back to a hard delete elsewhere").
#[tauri::command]
fn trash_path(path: String) -> bool {
    trash::delete(&path).is_ok()
}

fn kind_of(p: &Path) -> Option<&'static str> {
    match std::fs::metadata(p) {
        Ok(m) => Some(if m.is_dir() { "folder" } else { "file" }),
        Err(_) => None,
    }
}

/// Vault-relative, '/'-separated, hidden-filtered path (None => outside vault or
/// a config/dot path we don't surface).
fn rel_visible(root: &Path, p: &Path) -> Option<String> {
    let rel = p.strip_prefix(root).ok()?;
    let s = rel.to_string_lossy().replace('\\', "/");
    if s.is_empty() {
        return None;
    }
    if s.split('/').any(|seg| seg.starts_with('.')) {
        return None;
    }
    Some(s)
}

fn map_events(root: &Path, events: Vec<notify_debouncer_full::DebouncedEvent>) -> Vec<VaultEvent> {
    let mut out = Vec::new();
    for ev in events {
        let e = &ev.event;
        match e.kind {
            EventKind::Create(_) => {
                if let Some(p) = e.paths.first().and_then(|x| rel_visible(root, x)) {
                    let k = kind_of(&e.paths[0]);
                    out.push(VaultEvent { kind_: "create", path: p, old_path: None, kind: k });
                }
            }
            EventKind::Remove(_) => {
                if let Some(p) = e.paths.first().and_then(|x| rel_visible(root, x)) {
                    out.push(VaultEvent { kind_: "delete", path: p, old_path: None, kind: None });
                }
            }
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)) if e.paths.len() >= 2 => {
                let from = rel_visible(root, &e.paths[0]);
                let to = rel_visible(root, &e.paths[1]);
                match (from, to) {
                    (Some(f), Some(t)) => {
                        let k = kind_of(&e.paths[1]);
                        out.push(VaultEvent { kind_: "rename", path: t, old_path: Some(f), kind: k });
                    }
                    // Renamed into/out of a hidden dir: degrade to create/delete.
                    (Some(f), None) => out.push(VaultEvent { kind_: "delete", path: f, old_path: None, kind: None }),
                    (None, Some(t)) => {
                        let k = kind_of(&e.paths[1]);
                        out.push(VaultEvent { kind_: "create", path: t, old_path: None, kind: k });
                    }
                    _ => {}
                }
            }
            EventKind::Modify(ModifyKind::Name(RenameMode::From)) => {
                if let Some(p) = e.paths.first().and_then(|x| rel_visible(root, x)) {
                    out.push(VaultEvent { kind_: "delete", path: p, old_path: None, kind: None });
                }
            }
            EventKind::Modify(ModifyKind::Name(RenameMode::To)) => {
                if let Some(p) = e.paths.first().and_then(|x| rel_visible(root, x)) {
                    let k = kind_of(&e.paths[0]);
                    out.push(VaultEvent { kind_: "create", path: p, old_path: None, kind: k });
                }
            }
            // File opens/reads: never a content change — ignore.
            EventKind::Access(_) => {}
            // Data/metadata/other changes → modify (cache reparses).
            _ => {
                if let Some(p) = e.paths.first().and_then(|x| rel_visible(root, x)) {
                    let k = kind_of(&e.paths[0]);
                    out.push(VaultEvent { kind_: "modify", path: p, old_path: None, kind: k });
                }
            }
        }
    }
    out
}

/// Start (or replace) the debounced recursive watcher for `root`.
fn ensure_watch(app: &AppHandle, state: &WatchState, root: &Path) {
    let mut guard = match state.inner.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    if let Some(existing) = guard.as_ref() {
        if existing.root == root {
            return; // already watching this vault
        }
    }
    let app_handle = app.clone();
    let root_owned = root.to_path_buf();
    let debouncer = new_debouncer(
        Duration::from_millis(250),
        None,
        move |result: DebounceEventResult| {
            if let Ok(events) = result {
                let batch = map_events(&root_owned, events);
                if !batch.is_empty() {
                    let _ = app_handle.emit("fable://vault-event", batch);
                }
            }
        },
    );
    match debouncer {
        Ok(mut d) => {
            if d.watcher().watch(root, RecursiveMode::Recursive).is_ok() {
                d.cache().add_root(root, RecursiveMode::Recursive);
                *guard = Some(WatchGuard { root: root.to_path_buf(), _debouncer: d });
            }
        }
        Err(e) => eprintln!("[fable] failed to start vault watcher: {e}"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(WatchState::default())
        .invoke_handler(tauri::generate_handler![list_vault, trash_path])
        .run(tauri::generate_context!())
        .expect("error while running Fable");
}
