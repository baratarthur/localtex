use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

mod watcher;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use localtex_core::blocks::{parse_blocks, TexBlock};
use localtex_core::compiler::{CompilerKind, Diagnostic, DEFAULT_COMPILE_TIMEOUT};
use localtex_core::git::{self, GitStatusSummary};
use localtex_core::locks::LockTarget;
use localtex_core::project::{ProjectEntryNode, ProjectSummary, Workspace};
use localtex_core::synctex::{self, SyncTexPosition};
use localtex_core::templates::{self, ProjectTemplate};
use localtex_mcp::SharedWorkspace;
use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager, State};
use tokio::sync::RwLock;

const DEFAULT_MCP_PORT: u16 = 43120;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserPreferences {
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_language")]
    pub language: String,
}

fn default_theme() -> String {
    "system".to_string()
}

fn default_language() -> String {
    "pt-BR".to_string()
}

impl Default for UserPreferences {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            language: default_language(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ProjectViewState {
    #[serde(default)]
    pub last_file_path: Option<String>,
    #[serde(default)]
    pub editor_mode: Option<String>,
    #[serde(default)]
    pub selected_folder: Option<String>,
    #[serde(default)]
    pub collapsed_folders: Vec<String>,
    #[serde(default)]
    pub scroll_top: Option<f64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct PersistedSession {
    #[serde(default)]
    last_project_path: Option<String>,
    #[serde(default)]
    compiler: Option<CompilerKind>,
    #[serde(default)]
    preferences: UserPreferences,
    #[serde(default)]
    project_states: HashMap<String, ProjectViewState>,
}

pub struct AppState {
    pub workspace: SharedWorkspace,
    pub mcp_url: Arc<RwLock<String>>,
    pub session_file: Arc<RwLock<Option<PathBuf>>>,
    pub startup_warning: Arc<RwLock<Option<String>>>,
    pub preferences: Arc<RwLock<UserPreferences>>,
    pub watcher: Arc<tokio::sync::Mutex<watcher::ProjectWatcherManager>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ActiveLockView {
    pub file_path: String,
    pub block_id: Option<String>,
    pub owner: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProjectFilePayload {
    pub path: String,
    pub kind: String,
    pub raw_content: String,
    pub blocks: Vec<TexBlock>,
    pub active_locks: Vec<ActiveLockView>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CompileResultPayload {
    pub success: bool,
    pub pdf_base64: Option<String>,
    pub diagnostics: Vec<Diagnostic>,
    pub raw_log: String,
}

#[tauri::command]
async fn get_mcp_url(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.mcp_url.read().await.clone())
}

#[tauri::command]
async fn get_startup_warning(state: State<'_, AppState>) -> Result<Option<String>, String> {
    Ok(state.startup_warning.read().await.clone())
}

#[tauri::command]
async fn get_preferences(state: State<'_, AppState>) -> Result<UserPreferences, String> {
    Ok(state.preferences.read().await.clone())
}

#[tauri::command]
async fn watch_project(
    project_id: Option<String>,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let Some(pid) = project_id else {
        state.watcher.lock().await.stop();
        return Ok(());
    };

    let root = {
        let ws = state.workspace.read().await;
        let entry = ws.get(&pid).map_err(|e| format!("{e:?}"))?;
        entry.project.root().to_path_buf()
    };

    let mut manager = state.watcher.lock().await;
    manager.watch_project(pid, root, app)
}

#[tauri::command]
async fn save_preferences(
    prefs: UserPreferences,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<UserPreferences, String> {
    *state.preferences.write().await = prefs.clone();

    let session_path = state.session_file.read().await.clone();
    save_session_preferences(&session_path, &prefs);

    if let Ok(menu) = build_app_menu(&app, &prefs.language) {
        let _ = app.set_menu(menu);
    }

    Ok(prefs)
}

#[tauri::command]
async fn list_projects(state: State<'_, AppState>) -> Result<Vec<ProjectSummary>, String> {
    let ws = state.workspace.read().await;
    Ok(ws.list_projects())
}

#[tauri::command]
async fn open_project_folder(
    path: String,
    state: State<'_, AppState>,
) -> Result<ProjectSummary, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(format!("A pasta informada não existe: {path}"));
    }

    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "Projeto LaTeX".into());

    let id = format!(
        "proj_{}",
        name.chars()
            .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '_' })
            .collect::<String>()
    );

    let mut ws = state.workspace.write().await;
    let summary = ws.register_project(id, name, root, CompilerKind::Tectonic);
    drop(ws);

    let session_path = state.session_file.read().await.clone();
    save_session(&session_path, &path, summary.compiler);
    *state.startup_warning.write().await = None;

    Ok(summary)
}

#[derive(Debug, Clone, Serialize)]
pub struct ImagePayload {
    pub path: String,
    pub mime_type: String,
    pub data_base64: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlannedImportItem {
    pub source_path: String,
    pub dest_rel_path: String,
    pub exists: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportPlan {
    pub items: Vec<PlannedImportItem>,
    pub skipped_disallowed: usize,
}

fn is_allowed_import_ext(path: &std::path::Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "tex" | "bib" | "sty" | "cls" | "bst" | "png" | "jpg" | "jpeg" | "svg" | "webp" | "gif" | "pdf" | "eps"
    )
}

fn collect_import_candidates(
    source: &std::path::Path,
    dest_prefix: &str,
    items: &mut Vec<(PathBuf, String)>,
    skipped_disallowed: &mut usize,
) -> Result<(), String> {
    if source.is_dir() {
        let dir_name = source
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .ok_or_else(|| format!("Nome de pasta inválido: {}", source.display()))?;
        let next_prefix = if dest_prefix.is_empty() {
            dir_name
        } else {
            format!("{dest_prefix}/{dir_name}")
        };
        let entries = fs::read_dir(source).map_err(|e| e.to_string())?;
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            collect_import_candidates(&entry.path(), &next_prefix, items, skipped_disallowed)?;
        }
    } else if source.is_file() {
        if !is_allowed_import_ext(source) {
            *skipped_disallowed += 1;
            return Ok(());
        }
        let file_name = source
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .ok_or_else(|| format!("Nome de arquivo inválido: {}", source.display()))?;
        let dest_rel = if dest_prefix.is_empty() {
            file_name
        } else {
            format!("{dest_prefix}/{file_name}")
        };
        items.push((source.to_path_buf(), dest_rel));
    }
    Ok(())
}

fn find_unique_rel_path(project: &localtex_core::project::Project, dest_rel: &str) -> Result<String, String> {
    let rel_path = std::path::Path::new(dest_rel);
    let parent = rel_path
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    let stem = rel_path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "arquivo".into());
    let ext = rel_path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    for n in 1..10_000 {
        let candidate_name = format!("{stem}_{n}{ext}");
        let candidate_rel = if parent.is_empty() {
            candidate_name
        } else {
            format!("{parent}/{candidate_name}")
        };
        let full = project
            .resolve_safe_path(&candidate_rel)
            .map_err(|e| format!("{e:?}"))?;
        if !full.exists() {
            return Ok(candidate_rel);
        }
    }
    Err("Não foi possível gerar nome único para o arquivo.".into())
}

#[tauri::command]
async fn plan_import_files(
    project_id: String,
    target_dir: Option<String>,
    source_paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<ImportPlan, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;

    let prefix = target_dir
        .unwrap_or_default()
        .trim()
        .trim_matches(|c| c == '/' || c == '\\')
        .replace('\\', "/");

    let mut raw_items = Vec::new();
    let mut skipped_disallowed = 0;

    for src in source_paths {
        collect_import_candidates(
            std::path::Path::new(&src),
            &prefix,
            &mut raw_items,
            &mut skipped_disallowed,
        )?;
    }

    let mut items = Vec::with_capacity(raw_items.len());
    for (src_path, dest_rel) in raw_items {
        let full_dest = entry
            .project
            .resolve_safe_path(&dest_rel)
            .map_err(|e| format!("{e:?}"))?;
        items.push(PlannedImportItem {
            source_path: src_path.to_string_lossy().into_owned(),
            dest_rel_path: dest_rel,
            exists: full_dest.exists(),
        });
    }

    Ok(ImportPlan {
        items,
        skipped_disallowed,
    })
}

#[tauri::command]
async fn execute_import_item(
    project_id: String,
    source_path: String,
    dest_rel_path: String,
    strategy: String,
    state: State<'_, AppState>,
) -> Result<Option<String>, String> {
    if strategy == "skip" {
        return Ok(None);
    }

    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;

    let final_dest = match strategy.as_str() {
        "overwrite" => dest_rel_path,
        "rename" => find_unique_rel_path(&entry.project, &dest_rel_path)?,
        other => return Err(format!("Estratégia de conflito inválida: {other}")),
    };

    let saved = entry
        .project
        .import_file(std::path::Path::new(&source_path), &final_dest)
        .map_err(|e| format!("{e:?}"))?;
    Ok(Some(saved))
}

#[tauri::command]
async fn list_project_files(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
    entry.project.list_files().map_err(|e| format!("{e:?}"))
}

#[tauri::command]
async fn list_project_entries(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<ProjectEntryNode>, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
    entry.project.list_entries().map_err(|e| format!("{e:?}"))
}

#[tauri::command]
async fn create_project_folder(
    project_id: String,
    rel_path: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
    entry
        .project
        .create_folder(&rel_path)
        .map_err(|e| format!("{e:?}"))
}

#[tauri::command]
async fn create_project_file(
    project_id: String,
    rel_path: String,
    initial_content: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
    entry
        .project
        .create_file(&rel_path, initial_content.as_deref().unwrap_or(""))
        .map_err(|e| format!("{e:?}"))
}

#[tauri::command]
async fn delete_project_entry(
    project_id: String,
    rel_path: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut ws = state.workspace.write().await;
    let entry = ws.get_mut(&project_id).map_err(|e| format!("{e:?}"))?;
    entry
        .project
        .delete_entry(&rel_path)
        .map_err(|e| format!("{e:?}"))
}

#[tauri::command]
async fn move_project_entry(
    project_id: String,
    from_rel: String,
    to_dir_rel: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let mut ws = state.workspace.write().await;
    let entry = ws.get_mut(&project_id).map_err(|e| format!("{e:?}"))?;
    entry
        .project
        .move_entry(&from_rel, &to_dir_rel)
        .map_err(|e| format!("{e:?}"))
}

#[tauri::command]
async fn import_project_files(
    project_id: String,
    target_dir: Option<String>,
    source_paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;

    let prefix = target_dir
        .unwrap_or_default()
        .trim()
        .trim_matches(|c| c == '/' || c == '\\')
        .replace('\\', "/");

    let mut imported = Vec::new();
    for src in source_paths {
        let src_path = PathBuf::from(&src);
        let file_name = src_path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .ok_or_else(|| format!("Nome de arquivo inválido: {src}"))?;
        let dest_rel = if prefix.is_empty() {
            file_name
        } else {
            format!("{prefix}/{file_name}")
        };
        let saved = entry
            .project
            .import_file(&src_path, &dest_rel)
            .map_err(|e| format!("{e:?}"))?;
        imported.push(saved);
    }

    Ok(imported)
}

#[tauri::command]
async fn read_project_image(
    project_id: String,
    path: String,
    state: State<'_, AppState>,
) -> Result<ImagePayload, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
    let bytes = entry
        .project
        .read_binary_file(&path)
        .map_err(|e| format!("{e:?}"))?;

    let lower = path.to_ascii_lowercase();
    let mime_type = if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else {
        "application/octet-stream"
    };

    Ok(ImagePayload {
        path,
        mime_type: mime_type.into(),
        data_base64: BASE64.encode(bytes),
    })
}

#[tauri::command]
async fn read_project_file(
    project_id: String,
    path: String,
    state: State<'_, AppState>,
) -> Result<ProjectFilePayload, String> {
    let mut ws = state.workspace.write().await;
    let entry = ws.get_mut(&project_id).map_err(|e| format!("{e:?}"))?;

    let raw_content = entry
        .project
        .read_text_file(&path)
        .map_err(|e| format!("{e:?}"))?;

    let lower = path.to_ascii_lowercase();
    let kind = if lower.ends_with(".tex") {
        "tex"
    } else if lower.ends_with(".bib") {
        "bib"
    } else if lower.ends_with(".sty") {
        "sty"
    } else {
        "text"
    };

    let blocks = if kind == "tex" {
        parse_blocks(&raw_content)
    } else {
        Vec::new()
    };

    let active_locks = collect_locks(&mut entry.project.locks, Some(&path));

    Ok(ProjectFilePayload {
        path,
        kind: kind.into(),
        raw_content,
        blocks,
        active_locks,
    })
}

#[tauri::command]
async fn save_project_file(
    project_id: String,
    path: String,
    content: String,
    state: State<'_, AppState>,
) -> Result<ProjectFilePayload, String> {
    let mut ws = state.workspace.write().await;
    let entry = ws.get_mut(&project_id).map_err(|e| format!("{e:?}"))?;

    let active_locks = collect_locks(&mut entry.project.locks, Some(&path));
    if let Some(file_lock) = active_locks.iter().find(|l| l.block_id.is_none()) {
        return Err(format!(
            "Arquivo bloqueado pelo agente '{}'. Aguarde o unlock ou expiração do TTL.",
            file_lock.owner
        ));
    }

    let safe_path = entry
        .project
        .resolve_safe_path(&path)
        .map_err(|e| format!("{e:?}"))?;
    let previous_content = fs::read_to_string(&safe_path).unwrap_or_default();
    fs::write(&safe_path, &content).map_err(|e| e.to_string())?;
    let _ = localtex_core::history::record_change(
        entry.project.root(),
        &path,
        &previous_content,
        &content,
        "user",
        false,
        localtex_core::history::ChangeSource::UserSave,
    );

    let lower = path.to_ascii_lowercase();
    let kind = if lower.ends_with(".tex") {
        "tex"
    } else if lower.ends_with(".bib") {
        "bib"
    } else if lower.ends_with(".sty") {
        "sty"
    } else {
        "text"
    };

    let blocks = if kind == "tex" {
        parse_blocks(&content)
    } else {
        Vec::new()
    };

    Ok(ProjectFilePayload {
        path,
        kind: kind.into(),
        raw_content: content,
        blocks,
        active_locks,
    })
}

#[tauri::command]
async fn list_project_history(
    project_id: String,
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<localtex_core::history::HistoryEntry>, String> {
    let root = {
        let ws = state.workspace.read().await;
        let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
        entry.project.root().to_path_buf()
    };
    tokio::task::spawn_blocking(move || localtex_core::history::read_history(&root, limit))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_active_locks(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<ActiveLockView>, String> {
    let mut ws = state.workspace.write().await;
    let entry = ws.get_mut(&project_id).map_err(|e| format!("{e:?}"))?;
    Ok(collect_locks(&mut entry.project.locks, None))
}

#[tauri::command]
async fn set_project_compiler(
    project_id: String,
    compiler: CompilerKind,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root_path = {
        let mut ws = state.workspace.write().await;
        let entry = ws.get_mut(&project_id).map_err(|e| format!("{e:?}"))?;
        entry.compiler = compiler;
        entry.project.root().to_string_lossy().into_owned()
    };

    let session_path = state.session_file.read().await.clone();
    save_session(&session_path, &root_path, compiler);
    Ok(())
}

#[tauri::command]
async fn compile_project(
    project_id: String,
    main_tex: String,
    compiler: Option<CompilerKind>,
    state: State<'_, AppState>,
) -> Result<CompileResultPayload, String> {
    // Extrai os caminhos e libera o RwLock antes de compilar em uma thread de background
    let (main_tex_path, out_dir, chosen, tectonic_bin) = {
        let ws = state.workspace.read().await;
        let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
        let main_tex_path = entry
            .project
            .resolve_safe_path(&main_tex)
            .map_err(|e| format!("{e:?}"))?;
        let out_dir = entry.project.root().join(".localtex-build");
        let chosen = compiler.unwrap_or(entry.compiler);
        let tectonic_bin = ws.tectonic_binary().map(|p| p.to_path_buf());
        (main_tex_path, out_dir, chosen, tectonic_bin)
    };

    let output = tokio::task::spawn_blocking(move || {
        fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
        use localtex_core::compiler::{LatexCompiler, LatexmkCompiler, TectonicCompiler};
        match chosen {
            CompilerKind::Tectonic => {
                let engine = match tectonic_bin {
                    Some(bin) => TectonicCompiler::with_binary(bin),
                    None => TectonicCompiler::default(),
                };
                engine
                    .compile(&main_tex_path, &out_dir, DEFAULT_COMPILE_TIMEOUT)
                    .map_err(|e| format!("{e:?}"))
            }
            CompilerKind::Latexmk => LatexmkCompiler
                .compile(&main_tex_path, &out_dir, DEFAULT_COMPILE_TIMEOUT)
                .map_err(|e| format!("{e:?}")),
        }
    })
    .await
    .map_err(|e| format!("Falha na thread de compilação: {e}"))??;

    let pdf_base64 = output
        .pdf_path
        .as_ref()
        .and_then(|p| fs::read(p).ok())
        .map(|bytes| BASE64.encode(bytes));

    Ok(CompileResultPayload {
        success: output.success,
        pdf_base64,
        diagnostics: output.diagnostics,
        raw_log: output.raw_log,
    })
}

#[tauri::command]
async fn get_project_view_state(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<ProjectViewState, String> {
    let root_key = {
        let ws = state.workspace.read().await;
        let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
        entry.project.root().to_string_lossy().into_owned()
    };
    let session_path = state.session_file.read().await.clone();
    let payload = read_persisted_session(&session_path);
    Ok(payload.project_states.get(&root_key).cloned().unwrap_or_default())
}

#[tauri::command]
async fn save_project_view_state(
    project_id: String,
    view_state: ProjectViewState,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root_key = {
        let ws = state.workspace.read().await;
        let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
        entry.project.root().to_string_lossy().into_owned()
    };
    let session_path = state.session_file.read().await.clone();
    let mut payload = read_persisted_session(&session_path);
    payload.project_states.insert(root_key, view_state);
    write_persisted_session(&session_path, &payload);
    Ok(())
}

#[tauri::command]
async fn locate_in_pdf(
    project_id: String,
    file_path: String,
    line: usize,
    main_tex: Option<String>,
    state: State<'_, AppState>,
) -> Result<Option<SyncTexPosition>, String> {
    let (project_root, build_dir) = {
        let ws = state.workspace.read().await;
        let entry = ws.get(&project_id).map_err(|e| format!("{e:?}"))?;
        let root = entry.project.root().to_path_buf();
        let build_dir = root.join(".localtex-build");
        (root, build_dir)
    };

    tokio::task::spawn_blocking(move || {
        let Some(synctex_file) = synctex::find_synctex_file(&build_dir, main_tex.as_deref()) else {
            return Ok(None);
        };
        synctex::resolve_pdf_position(&synctex_file, &project_root, &file_path, line)
    })
    .await
    .map_err(|e| format!("Falha ao consultar SyncTeX: {e}"))?
}

#[tauri::command]
async fn create_project_from_template(
    parent_dir: String,
    project_name: String,
    template: ProjectTemplate,
    source_file: Option<String>,
    state: State<'_, AppState>,
) -> Result<ProjectSummary, String> {
    let parent = PathBuf::from(&parent_dir);
    let src_path = source_file.map(PathBuf::from);
    let created_dir = tokio::task::spawn_blocking(move || {
        templates::create_project_from_template(
            &parent,
            &project_name,
            template,
            src_path.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("Falha ao criar projeto: {e}"))??;

    let created_str = created_dir.to_string_lossy().into_owned();
    let summary = {
        let mut ws = state.workspace.write().await;
        register_folder_in_workspace(&mut ws, created_dir, CompilerKind::Tectonic)
    };

    let session_path = state.session_file.read().await.clone();
    save_session(&session_path, &created_str, summary.compiler);
    *state.startup_warning.write().await = None;

    Ok(summary)
}

#[tauri::command]
async fn git_clone_project(
    url: String,
    dest_parent: String,
    state: State<'_, AppState>,
) -> Result<ProjectSummary, String> {
    let parent = PathBuf::from(&dest_parent);
    if !parent.is_dir() {
        return Err(format!("Pasta de destino inválida: {dest_parent}"));
    }

    let cloned_dir = tokio::task::spawn_blocking(move || git::clone_repo(&url, &parent))
        .await
        .map_err(|e| format!("Falha na thread de clone: {e}"))??;

    let cloned_str = cloned_dir.to_string_lossy().into_owned();
    let summary = {
        let mut ws = state.workspace.write().await;
        register_folder_in_workspace(&mut ws, cloned_dir, CompilerKind::Tectonic)
    };

    let session_path = state.session_file.read().await.clone();
    save_session(&session_path, &cloned_str, summary.compiler);
    *state.startup_warning.write().await = None;

    Ok(summary)
}

async fn resolve_project_root(project_id: &str, state: &State<'_, AppState>) -> Result<PathBuf, String> {
    let ws = state.workspace.read().await;
    let entry = ws.get(project_id).map_err(|e| format!("{e:?}"))?;
    Ok(entry.project.root().to_path_buf())
}

#[tauri::command]
async fn git_init(project_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::init_repo(&root))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_connect_remote(
    project_id: String,
    remote_url: String,
    user_name: Option<String>,
    user_email: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || {
        git::init_repo_with_remote(&root, Some(&remote_url))?;
        let name = user_name.unwrap_or_default();
        let email = user_email.unwrap_or_default();
        if !name.trim().is_empty() || !email.trim().is_empty() {
            git::set_local_identity(&root, &name, &email)?;
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_set_identity(
    project_id: String,
    user_name: String,
    user_email: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::set_local_identity(&root, &user_name, &user_email))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_status(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<GitStatusSummary, String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::get_status_summary(&root, 40))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_checkout_branch(
    project_id: String,
    branch: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::checkout_branch(&root, &branch))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_create_branch(
    project_id: String,
    branch: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::create_branch(&root, &branch))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_stage(
    project_id: String,
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::stage_files(&root, &paths))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_unstage(
    project_id: String,
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::unstage_files(&root, &paths))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_discard(
    project_id: String,
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::discard_files(&root, &paths))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_commit(
    project_id: String,
    message: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::commit(&root, &message))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_fetch(project_id: String, state: State<'_, AppState>) -> Result<String, String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::fetch(&root))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_pull(project_id: String, state: State<'_, AppState>) -> Result<String, String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::pull_ff_only(&root))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

#[tauri::command]
async fn git_push(project_id: String, state: State<'_, AppState>) -> Result<String, String> {
    let root = resolve_project_root(&project_id, &state).await?;
    tokio::task::spawn_blocking(move || git::push(&root))
        .await
        .map_err(|e| format!("Falha na thread Git: {e}"))?
}

fn collect_locks(
    manager: &mut localtex_core::locks::LockManager,
    filter_file: Option<&str>,
) -> Vec<ActiveLockView> {
    manager
        .active_locks(Instant::now())
        .into_iter()
        .filter_map(|(target, owner)| match target {
            LockTarget::TexBlock {
                file_path,
                block_id,
            } => {
                if filter_file.is_none_or(|f| f == file_path) {
                    Some(ActiveLockView {
                        file_path,
                        block_id: Some(block_id),
                        owner,
                    })
                } else {
                    None
                }
            }
            LockTarget::File { file_path } => {
                if filter_file.is_none_or(|f| f == file_path) {
                    Some(ActiveLockView {
                        file_path,
                        block_id: None,
                        owner,
                    })
                } else {
                    None
                }
            }
        })
        .collect()
}

/// Localiza o binário sidecar `tectonic` tanto em modo `tauri dev` quanto no bundle final
/// em Windows, macOS (Apple Silicon / Intel) e Linux.
fn resolve_tectonic_sidecar() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    let platform_names: &[&str] = if cfg!(target_os = "windows") {
        &[
            "tectonic.exe",
            "tectonic-x86_64-pc-windows-msvc.exe",
            "tectonic-aarch64-pc-windows-msvc.exe",
        ]
    } else if cfg!(target_os = "macos") {
        if cfg!(target_arch = "aarch64") {
            &[
                "tectonic",
                "tectonic-aarch64-apple-darwin",
                "tectonic-x86_64-apple-darwin",
            ]
        } else {
            &[
                "tectonic",
                "tectonic-x86_64-apple-darwin",
                "tectonic-aarch64-apple-darwin",
            ]
        }
    } else if cfg!(target_arch = "aarch64") {
        &[
            "tectonic",
            "tectonic-aarch64-unknown-linux-gnu",
            "tectonic-x86_64-unknown-linux-gnu",
        ]
    } else {
        &[
            "tectonic",
            "tectonic-x86_64-unknown-linux-gnu",
            "tectonic-aarch64-unknown-linux-gnu",
        ]
    };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in platform_names {
                candidates.push(dir.join(name));
            }
        }
    }

    let binaries_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries");
    for name in platform_names {
        candidates.push(binaries_dir.join(name));
    }

    candidates.into_iter().find(|p| p.is_file())
}

fn read_persisted_session(session_file: &Option<PathBuf>) -> PersistedSession {
    session_file
        .as_ref()
        .and_then(|f| fs::read_to_string(f).ok())
        .and_then(|raw| serde_json::from_str::<PersistedSession>(&raw).ok())
        .unwrap_or_default()
}

fn write_persisted_session(session_file: &Option<PathBuf>, payload: &PersistedSession) {
    let Some(file) = session_file else { return };
    if let Some(parent) = file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(payload) {
        let _ = fs::write(file, json);
    }
}

fn save_session(session_file: &Option<PathBuf>, project_path: &str, compiler: CompilerKind) {
    let mut payload = read_persisted_session(session_file);
    payload.last_project_path = Some(project_path.to_string());
    payload.compiler = Some(compiler);
    write_persisted_session(session_file, &payload);
}

fn save_session_preferences(session_file: &Option<PathBuf>, prefs: &UserPreferences) {
    let mut payload = read_persisted_session(session_file);
    payload.preferences = prefs.clone();
    write_persisted_session(session_file, &payload);
}

fn build_app_menu(app: &tauri::AppHandle, lang: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let pick = |pt: &'static str, en: &'static str, es: &'static str| -> &'static str {
        if lang.starts_with("en") {
            en
        } else if lang.starts_with("es") {
            es
        } else {
            pt
        }
    };

    let new_project = MenuItem::with_id(
        app,
        "menu_new_project",
        pick("Novo Projeto...", "New Project...", "Nuevo Proyecto..."),
        true,
        Some("CmdOrCtrl+N"),
    )?;
    let new_window = MenuItem::with_id(
        app,
        "menu_new_window",
        pick("Nova Janela", "New Window", "Nueva Ventana"),
        true,
        Some("CmdOrCtrl+Shift+N"),
    )?;
    let open_folder = MenuItem::with_id(
        app,
        "menu_open_folder",
        pick("Abrir Pasta...", "Open Folder...", "Abrir Carpeta..."),
        true,
        None::<&str>,
    )?;
    let clone_github = MenuItem::with_id(
        app,
        "menu_clone_github",
        pick("Clonar do GitHub...", "Clone from GitHub...", "Clonar desde GitHub..."),
        true,
        None::<&str>,
    )?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let new_file = MenuItem::with_id(
        app,
        "menu_new_file",
        pick("Novo Arquivo", "New File", "Nuevo Archivo"),
        true,
        None::<&str>,
    )?;
    let new_folder = MenuItem::with_id(
        app,
        "menu_new_folder",
        pick("Nova Pasta", "New Folder", "Nueva Carpeta"),
        true,
        None::<&str>,
    )?;
    let upload_images = MenuItem::with_id(
        app,
        "menu_upload_images",
        pick("Importar Imagens...", "Import Images...", "Importar Imágenes..."),
        true,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let save_item = MenuItem::with_id(
        app,
        "menu_save",
        pick("Salvar", "Save", "Guardar"),
        true,
        Some("CmdOrCtrl+S"),
    )?;
    let discard_item = MenuItem::with_id(
        app,
        "menu_discard",
        pick("Descartar Alterações", "Discard Changes", "Descartar Cambios"),
        true,
        None::<&str>,
    )?;

    let file_menu = Submenu::with_items(
        app,
        pick("Arquivo", "File", "Archivo"),
        true,
        &[
            &new_project,
            &new_window,
            &open_folder,
            &clone_github,
            &sep1,
            &new_file,
            &new_folder,
            &upload_images,
            &sep2,
            &save_item,
            &discard_item,
        ],
    )?;

    let open_prefs = MenuItem::with_id(
        app,
        "menu_preferences",
        pick("Tema e Idioma...", "Theme & Language...", "Tema e Idioma..."),
        true,
        Some("CmdOrCtrl+,"),
    )?;
    let prefs_menu = Submenu::with_items(
        app,
        pick("Preferências", "Preferences", "Preferencias"),
        true,
        &[&open_prefs],
    )?;

    let open_about = MenuItem::with_id(
        app,
        "menu_about",
        pick(
            "Sobre o LocalTeX & Atalhos...",
            "About LocalTeX & Shortcuts...",
            "Acerca de LocalTeX y Atajos...",
        ),
        true,
        None::<&str>,
    )?;
    let about_menu = Submenu::with_items(
        app,
        pick("Sobre", "About", "Acerca de"),
        true,
        &[&open_about],
    )?;

    Menu::with_items(app, &[&file_menu, &prefs_menu, &about_menu])
}

fn register_folder_in_workspace(
    ws: &mut Workspace,
    root: PathBuf,
    compiler: CompilerKind,
) -> ProjectSummary {
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "Projeto LaTeX".into());

    let id = format!(
        "proj_{}",
        name.chars()
            .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '_' })
            .collect::<String>()
    );
    ws.register_project(id, name, root, compiler)
}

pub fn run() {
    let mut initial_ws = Workspace::new();
    if let Some(sidecar) = resolve_tectonic_sidecar() {
        initial_ws.set_tectonic_binary(sidecar);
    }

    let workspace: SharedWorkspace = Arc::new(RwLock::new(initial_ws));
    let mcp_url = Arc::new(RwLock::new(format!("http://localhost:{DEFAULT_MCP_PORT}/mcp")));
    let session_file = Arc::new(RwLock::new(None));
    let startup_warning = Arc::new(RwLock::new(None));
    let preferences = Arc::new(RwLock::new(UserPreferences::default()));
    let watcher = Arc::new(tokio::sync::Mutex::new(
        watcher::ProjectWatcherManager::default(),
    ));

    let state = AppState {
        workspace: workspace.clone(),
        mcp_url: mcp_url.clone(),
        session_file: session_file.clone(),
        startup_warning: startup_warning.clone(),
        preferences: preferences.clone(),
        watcher,
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == "menu_new_window" {
                let ts = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis())
                    .unwrap_or(0);
                let label = format!("win_{ts}");
                let _ = tauri::WebviewWindowBuilder::new(
                    app,
                    label,
                    tauri::WebviewUrl::App("index.html?empty=1".into()),
                )
                .title("LocalTeX")
                .inner_size(1360.0, 860.0)
                .min_inner_size(960.0, 640.0)
                .build();
                return;
            }

            if let Some(win) = app
                .webview_windows()
                .values()
                .find(|w| w.is_focused().unwrap_or(false))
            {
                let _ = win.emit("menu-action", id);
            } else {
                let _ = app.emit("menu-action", id);
            }
        })
        .setup(move |app| {
            let ws_for_setup = workspace.clone();
            let url_for_mcp = mcp_url.clone();
            let session_for_setup = session_file.clone();
            let warning_for_setup = startup_warning.clone();
            let prefs_for_setup = preferences.clone();

            let resolved_session_path = app
                .path()
                .app_data_dir()
                .ok()
                .map(|dir| dir.join("session.json"));

            let initial_lang = tauri::async_runtime::block_on(async {
                *session_for_setup.write().await = resolved_session_path.clone();

                let mut saved = read_persisted_session(&resolved_session_path);
                *prefs_for_setup.write().await = saved.preferences.clone();

                if let Some(ref project_path) = saved.last_project_path {
                    let root = PathBuf::from(project_path);
                    if root.is_dir() {
                        let mut ws = ws_for_setup.write().await;
                        register_folder_in_workspace(
                            &mut ws,
                            root,
                            saved.compiler.unwrap_or(CompilerKind::Tectonic),
                        );
                    } else {
                        let missing = project_path.clone();
                        saved.last_project_path = None;
                        write_persisted_session(&resolved_session_path, &saved);
                        *warning_for_setup.write().await =
                            Some(format!("A pasta '{missing}' não foi encontrada."));
                    }
                }

                saved.preferences.language.clone()
            });

            if let Ok(menu) = build_app_menu(app.handle(), &initial_lang) {
                let _ = app.set_menu(menu);
            }

            let ws_for_mcp = workspace.clone();
            tauri::async_runtime::spawn(async move {
                let spawned = match localtex_mcp::spawn_server(ws_for_mcp.clone(), DEFAULT_MCP_PORT).await {
                    Ok(res) => Ok(res),
                    Err(_) => localtex_mcp::spawn_server(ws_for_mcp, 0).await,
                };
                if let Ok((addr, _server_task)) = spawned {
                    let mut guard = url_for_mcp.write().await;
                    *guard = format!("http://localhost:{}/mcp", addr.port());
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_mcp_url,
            get_startup_warning,
            get_preferences,
            save_preferences,
            list_projects,
            open_project_folder,
            watch_project,
            list_project_files,
            list_project_entries,
            create_project_folder,
            create_project_file,
            delete_project_entry,
            move_project_entry,
            import_project_files,
            plan_import_files,
            execute_import_item,
            read_project_file,
            read_project_image,
            save_project_file,
            list_project_history,
            get_active_locks,
            set_project_compiler,
            compile_project,
            get_project_view_state,
            save_project_view_state,
            locate_in_pdf,
            create_project_from_template,
            git_clone_project,
            git_init,
            git_connect_remote,
            git_set_identity,
            git_status,
            git_checkout_branch,
            git_create_branch,
            git_stage,
            git_unstage,
            git_discard,
            git_commit,
            git_fetch,
            git_pull,
            git_push,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o LocalTeX Desktop");
}
