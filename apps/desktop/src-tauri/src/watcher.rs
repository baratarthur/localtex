use std::collections::BTreeSet;
use std::path::{Component, Path, PathBuf};
use std::time::Duration;

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::sync::{mpsc, oneshot};

const DEBOUNCE_WINDOW: Duration = Duration::from_millis(250);

#[derive(Debug, Clone, Serialize)]
pub struct ProjectFilesChangedPayload {
    pub project_id: String,
    pub paths: Vec<String>,
}

pub fn is_ignored_path(rel_path: &Path) -> bool {
    rel_path.components().any(|component| match component {
        Component::Normal(name) => matches!(
            name.to_str(),
            Some(".git" | "target" | "node_modules" | ".localtex-build" | ".localtex-history.jsonl")
        ),
        _ => false,
    })
}

pub fn is_relevant_event_kind(kind: &EventKind) -> bool {
    matches!(
        kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_) | EventKind::Any
    )
}

pub fn normalize_rel_paths(root: &Path, paths: &[PathBuf]) -> Vec<String> {
    let mut unique = BTreeSet::new();
    for path in paths {
        let rel = match path.strip_prefix(root) {
            Ok(stripped) => stripped,
            Err(_) => continue,
        };
        if rel.as_os_str().is_empty() || is_ignored_path(rel) {
            continue;
        }
        let normalized = rel.to_string_lossy().replace('\\', "/");
        if !normalized.is_empty() {
            unique.insert(normalized);
        }
    }
    unique.into_iter().collect()
}

struct ActiveWatcher {
    _watcher: RecommendedWatcher,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

impl Drop for ActiveWatcher {
    fn drop(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
}

#[derive(Default)]
pub struct ProjectWatcherManager {
    active: Option<ActiveWatcher>,
}

impl ProjectWatcherManager {
    pub fn stop(&mut self) {
        self.active = None;
    }

    pub fn watch_project(
        &mut self,
        project_id: String,
        root: PathBuf,
        app: AppHandle,
    ) -> Result<(), String> {
        self.stop();

        let (tx, mut rx) = mpsc::unbounded_channel::<Vec<String>>();
        let (shutdown_tx, mut shutdown_rx) = oneshot::channel::<()>();
        let root_for_cb = root.clone();

        let mut watcher =
            notify::recommended_watcher(move |result: notify::Result<Event>| {
                let Ok(event) = result else {
                    return;
                };
                if !is_relevant_event_kind(&event.kind) {
                    return;
                }
                let paths = normalize_rel_paths(&root_for_cb, &event.paths);
                if !paths.is_empty() {
                    let _ = tx.send(paths);
                }
            })
            .map_err(|e| format!("Falha ao inicializar watcher de arquivos: {e}"))?;

        watcher
            .watch(&root, RecursiveMode::Recursive)
            .map_err(|e| format!("Falha ao observar pasta do projeto: {e}"))?;

        tauri::async_runtime::spawn(async move {
            let mut pending = BTreeSet::<String>::new();
            let mut timer_active = false;
            let timer = tokio::time::sleep(DEBOUNCE_WINDOW);
            tokio::pin!(timer);

            loop {
                tokio::select! {
                    _ = &mut shutdown_rx => {
                        break;
                    }
                    maybe_batch = rx.recv() => {
                        let Some(batch) = maybe_batch else {
                            break;
                        };
                        for rel in batch {
                            pending.insert(rel);
                        }
                        timer.as_mut().reset(tokio::time::Instant::now() + DEBOUNCE_WINDOW);
                        timer_active = true;
                    }
                    _ = &mut timer, if timer_active => {
                        timer_active = false;
                        if !pending.is_empty() {
                            let paths = pending.iter().cloned().collect::<Vec<_>>();
                            pending.clear();
                            let _ = app.emit(
                                "project-files-changed",
                                ProjectFilesChangedPayload {
                                    project_id: project_id.clone(),
                                    paths,
                                },
                            );
                        }
                    }
                }
            }
        });

        self.active = Some(ActiveWatcher {
            _watcher: watcher,
            shutdown_tx: Some(shutdown_tx),
        });

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use notify::event::{AccessKind, CreateKind, DataChange, ModifyKind, RemoveKind};

    #[test]
    fn ignored_paths_match_build_and_vcs_dirs() {
        assert!(is_ignored_path(Path::new(".git/HEAD")));
        assert!(is_ignored_path(Path::new(".localtex-build/main.aux")));
        assert!(is_ignored_path(Path::new(".localtex-history.jsonl")));
        assert!(is_ignored_path(Path::new("nested/target/debug/app")));
        assert!(is_ignored_path(Path::new("apps/desktop/node_modules/pkg")));
        assert!(!is_ignored_path(Path::new("chapters/intro.tex")));
        assert!(!is_ignored_path(Path::new("main.tex")));
        assert!(!is_ignored_path(Path::new("images/figure.png")));
    }

    #[test]
    fn relevant_event_kind_skips_access_and_other() {
        assert!(is_relevant_event_kind(&EventKind::Create(CreateKind::File)));
        assert!(is_relevant_event_kind(&EventKind::Modify(ModifyKind::Data(
            DataChange::Content
        ))));
        assert!(is_relevant_event_kind(&EventKind::Remove(RemoveKind::File)));
        assert!(is_relevant_event_kind(&EventKind::Any));
        assert!(!is_relevant_event_kind(&EventKind::Access(AccessKind::Read)));
        assert!(!is_relevant_event_kind(&EventKind::Other));
    }

    #[test]
    fn normalize_rel_paths_filters_ignores_and_deduplicates() {
        let root = PathBuf::from("/workspace/paper");
        let input = vec![
            root.join("chapters/intro.tex"),
            root.join("chapters/intro.tex"),
            root.join(".git/index"),
            root.join(".localtex-build/main.log"),
            root.join("main.tex"),
            root.clone(),
            PathBuf::from("/outside/other.tex"),
        ];

        let normalized = normalize_rel_paths(&root, &input);
        assert_eq!(normalized, vec!["chapters/intro.tex", "main.tex"]);
    }
}
