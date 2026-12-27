//! Implementação das 9 tools MCP conectadas diretamente ao `localtex-core`.

use std::sync::Arc;
use std::time::Instant;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use localtex_core::compiler::{CompilerKind, DEFAULT_COMPILE_TIMEOUT};
use localtex_core::locks::{LockError, LockTarget};
use localtex_core::project::{ProjectError, Workspace};
use serde_json::{json, Value};
use tokio::sync::RwLock;

/// Estado compartilhado em memória entre o servidor MCP e o backend Tauri v2.
pub type SharedWorkspace = Arc<RwLock<Workspace>>;

/// Resultado padrão de uma chamada `tools/call` no protocolo MCP.
pub fn tool_text_ok(payload: Value) -> Value {
    let text = serde_json::to_string_pretty(&payload).unwrap_or_else(|_| payload.to_string());
    json!({
        "content": [{ "type": "text", "text": text }],
        "isError": false
    })
}

pub fn tool_error(message: impl Into<String>) -> Value {
    json!({
        "content": [{ "type": "text", "text": message.into() }],
        "isError": true
    })
}

fn format_project_error(err: ProjectError) -> String {
    match err {
        ProjectError::PathOutsideProject(p) => format!("Caminho fora do projeto: {p}"),
        ProjectError::Io(e) => format!("Erro de I/O: {e}"),
        ProjectError::BlockNotFound(id) => format!("Bloco não encontrado: {id}"),
        ProjectError::ProjectNotFound(id) => format!("Projeto não encontrado: {id}"),
        ProjectError::Compile(e) => format!("Erro de compilação: {e:?}"),
        ProjectError::Lock(LockError::AlreadyLocked { owner }) => {
            format!("Recurso já bloqueado por '{owner}'")
        }
        ProjectError::Lock(LockError::NotLocked) => {
            "Recurso não possui lock ativo (ou o lock expirou por inatividade)".into()
        }
        ProjectError::Lock(LockError::NotOwner { owner }) => {
            format!("Lock pertence a outro agente: '{owner}'")
        }
    }
}

fn require_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| format!("Parâmetro obrigatório ausente ou inválido: '{key}'"))
}

fn mime_for_image(path: &str) -> Option<&'static str> {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".svg") {
        Some("image/svg+xml")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else if lower.ends_with(".gif") {
        Some("image/gif")
    } else {
        None
    }
}

pub async fn dispatch_tool(state: &SharedWorkspace, name: &str, args: Value) -> Value {
    match name {
        "list_projects" => handle_list_projects(state).await,
        "list_project_files" => handle_list_project_files(state, &args).await,
        "read_file" => handle_read_file(state, &args).await,
        "read_image" => handle_read_image(state, &args).await,
        "lock_blocks" => handle_lock_blocks(state, &args).await,
        "lock_file" => handle_lock_file(state, &args).await,
        "edit_block" => handle_edit_block(state, &args).await,
        "unlock" => handle_unlock(state, &args).await,
        "compile_project" => handle_compile_project(state, &args).await,
        other => tool_error(format!("Tool MCP desconhecida: '{other}'")),
    }
}

async fn handle_list_projects(state: &SharedWorkspace) -> Value {
    let ws = state.read().await;
    tool_text_ok(json!({ "projects": ws.list_projects() }))
}

async fn handle_list_project_files(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let ws = state.read().await;
    let entry = match ws.get(project_id) {
        Ok(e) => e,
        Err(err) => return tool_error(format_project_error(err)),
    };
    match entry.project.list_files() {
        Ok(files) => tool_text_ok(json!({ "project_id": project_id, "files": files })),
        Err(err) => tool_error(format_project_error(err)),
    }
}

async fn handle_read_file(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let path = match require_str(args, "path") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };

    let mut ws = state.write().await;
    let entry = match ws.get_mut(project_id) {
        Ok(e) => e,
        Err(err) => return tool_error(format_project_error(err)),
    };

    let now = Instant::now();
    let lower = path.to_ascii_lowercase();

    if lower.ends_with(".tex") {
        let blocks = match entry.project.read_tex_blocks(path) {
            Ok(b) => b,
            Err(err) => return tool_error(format_project_error(err)),
        };
        let active_locks: Vec<Value> = entry
            .project
            .locks
            .active_locks(now)
            .into_iter()
            .filter_map(|(target, owner)| match target {
                LockTarget::TexBlock {
                    file_path,
                    block_id,
                } if file_path == path => Some(json!({ "block_id": block_id, "owner": owner })),
                _ => None,
            })
            .collect();

        tool_text_ok(json!({
            "project_id": project_id,
            "path": path,
            "kind": "tex",
            "blocks": blocks,
            "active_locks": active_locks
        }))
    } else if lower.ends_with(".bib") || lower.ends_with(".sty") {
        let content = match entry.project.read_text_file(path) {
            Ok(c) => c,
            Err(err) => return tool_error(format_project_error(err)),
        };
        let locked_by = entry
            .project
            .locks
            .active_locks(now)
            .into_iter()
            .find_map(|(target, owner)| match target {
                LockTarget::File { file_path } if file_path == path => Some(owner),
                _ => None,
            });
        let kind = if lower.ends_with(".bib") { "bib" } else { "sty" };

        tool_text_ok(json!({
            "project_id": project_id,
            "path": path,
            "kind": kind,
            "content": content,
            "locked_by": locked_by
        }))
    } else {
        tool_error("Apenas arquivos .tex, .bib e .sty são suportados por read_file no v1")
    }
}

async fn handle_read_image(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let path = match require_str(args, "path") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let mime = match mime_for_image(path) {
        Some(m) => m,
        None => return tool_error("Formato de imagem não suportado (use PNG, JPG, SVG, WEBP ou GIF)"),
    };

    let ws = state.read().await;
    let entry = match ws.get(project_id) {
        Ok(e) => e,
        Err(err) => return tool_error(format_project_error(err)),
    };

    match entry.project.read_binary_file(path) {
        Ok(bytes) => json!({
            "content": [{
                "type": "image",
                "data": BASE64.encode(bytes),
                "mimeType": mime
            }],
            "isError": false
        }),
        Err(err) => tool_error(format_project_error(err)),
    }
}

async fn handle_lock_blocks(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let path = match require_str(args, "path") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let owner = match require_str(args, "owner") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    if !path.to_ascii_lowercase().ends_with(".tex") {
        return tool_error("lock_blocks só pode ser usado em arquivos .tex (use lock_file para .bib/.sty)");
    }

    let block_ids: Vec<String> = match args.get("block_ids").and_then(Value::as_array) {
        Some(arr) if !arr.is_empty() => arr
            .iter()
            .filter_map(Value::as_str)
            .map(ToString::to_string)
            .collect(),
        _ => return tool_error("Parâmetro obrigatório 'block_ids' deve ser um array não vazio"),
    };

    let mut ws = state.write().await;
    let entry = match ws.get_mut(project_id) {
        Ok(e) => e,
        Err(err) => return tool_error(format_project_error(err)),
    };

    // Valida que o arquivo e os block_ids existem antes de adquirir locks
    let existing_blocks = match entry.project.read_tex_blocks(path) {
        Ok(b) => b,
        Err(err) => return tool_error(format_project_error(err)),
    };
    for bid in &block_ids {
        if !existing_blocks.iter().any(|b| b.id == *bid) {
            return tool_error(format_project_error(ProjectError::BlockNotFound(bid.clone())));
        }
    }

    let now = Instant::now();
    let mut acquired: Vec<LockTarget> = Vec::new();
    for bid in &block_ids {
        let target = LockTarget::TexBlock {
            file_path: path.to_string(),
            block_id: bid.clone(),
        };
        if let Err(err) = entry.project.locks.acquire(target.clone(), owner, now) {
            // Reverte locks recém-adquiridos nessa chamada para manter atomicidade
            for prev in acquired {
                let _ = entry.project.locks.release(&prev, owner, now);
            }
            return tool_error(format_project_error(ProjectError::Lock(err)));
        }
        acquired.push(target);
    }

    tool_text_ok(json!({
        "locked": true,
        "project_id": project_id,
        "path": path,
        "block_ids": block_ids,
        "owner": owner,
        "ttl_seconds": 180
    }))
}

async fn handle_lock_file(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let path = match require_str(args, "path") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let owner = match require_str(args, "owner") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };

    let lower = path.to_ascii_lowercase();
    if !(lower.ends_with(".bib") || lower.ends_with(".sty")) {
        return tool_error("lock_file é exclusivo para arquivos .bib e .sty (use lock_blocks para .tex)");
    }

    let mut ws = state.write().await;
    let entry = match ws.get_mut(project_id) {
        Ok(e) => e,
        Err(err) => return tool_error(format_project_error(err)),
    };
    if let Err(err) = entry.project.resolve_safe_path(path) {
        return tool_error(format_project_error(err));
    }

    let target = LockTarget::File {
        file_path: path.to_string(),
    };
    match entry.project.locks.acquire(target, owner, Instant::now()) {
        Ok(()) => tool_text_ok(json!({
            "locked": true,
            "project_id": project_id,
            "path": path,
            "owner": owner,
            "ttl_seconds": 180
        })),
        Err(err) => tool_error(format_project_error(ProjectError::Lock(err))),
    }
}

async fn handle_edit_block(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let path = match require_str(args, "path") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let block_id = match require_str(args, "block_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let new_content = match args.get("new_content").and_then(Value::as_str) {
        Some(v) => v,
        None => return tool_error("Parâmetro obrigatório ausente: 'new_content'"),
    };
    let owner = match require_str(args, "owner") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let release = args.get("release").and_then(Value::as_bool).unwrap_or(false);

    let mut ws = state.write().await;
    let entry = match ws.get_mut(project_id) {
        Ok(e) => e,
        Err(err) => return tool_error(format_project_error(err)),
    };

    let now = Instant::now();
    let updated_blocks = match entry
        .project
        .edit_tex_block(path, block_id, new_content, owner, now)
    {
        Ok(b) => b,
        Err(err) => return tool_error(format_project_error(err)),
    };

    if release {
        let target = LockTarget::TexBlock {
            file_path: path.to_string(),
            block_id: block_id.to_string(),
        };
        let _ = entry.project.locks.release(&target, owner, now);
    }

    tool_text_ok(json!({
        "edited": true,
        "released": release,
        "blocks": updated_blocks
    }))
}

async fn handle_unlock(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let path = match require_str(args, "path") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let owner = match require_str(args, "owner") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };

    let block_ids: Vec<String> = args
        .get("block_ids")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(ToString::to_string)
                .collect()
        })
        .unwrap_or_default();

    let mut ws = state.write().await;
    let entry = match ws.get_mut(project_id) {
        Ok(e) => e,
        Err(err) => return tool_error(format_project_error(err)),
    };

    let now = Instant::now();
    if block_ids.is_empty() {
        let target = LockTarget::File {
            file_path: path.to_string(),
        };
        if let Err(err) = entry.project.locks.release(&target, owner, now) {
            return tool_error(format_project_error(ProjectError::Lock(err)));
        }
    } else {
        for bid in &block_ids {
            let target = LockTarget::TexBlock {
                file_path: path.to_string(),
                block_id: bid.clone(),
            };
            if let Err(err) = entry.project.locks.release(&target, owner, now) {
                return tool_error(format_project_error(ProjectError::Lock(err)));
            }
        }
    }

    tool_text_ok(json!({
        "unlocked": true,
        "project_id": project_id,
        "path": path,
        "block_ids": block_ids
    }))
}

async fn handle_compile_project(state: &SharedWorkspace, args: &Value) -> Value {
    let project_id = match require_str(args, "project_id") {
        Ok(v) => v,
        Err(e) => return tool_error(e),
    };
    let main_tex = args
        .get("main_tex")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("main.tex");

    let requested_compiler = match args.get("compiler").and_then(Value::as_str) {
        None => None,
        Some("tectonic") => Some(CompilerKind::Tectonic),
        Some("latexmk") => Some(CompilerKind::Latexmk),
        Some(other) => {
            return tool_error(format!(
                "Compilador desconhecido '{other}' (use 'tectonic' ou 'latexmk')"
            ))
        }
    };

    let (main_tex_path, out_dir, compiler, tectonic_bin) = {
        let ws = state.read().await;
        let entry = match ws.get(project_id) {
            Ok(e) => e,
            Err(err) => return tool_error(format_project_error(err)),
        };
        let main_tex_path = match entry.project.resolve_safe_path(main_tex) {
            Ok(p) => p,
            Err(err) => return tool_error(format_project_error(err)),
        };
        let out_dir = entry.project.root().join(".localtex-build");
        let compiler = requested_compiler.unwrap_or(entry.compiler);
        let tectonic_bin = ws.tectonic_binary().map(|p| p.to_path_buf());
        (main_tex_path, out_dir, compiler, tectonic_bin)
    };

    let compiled = tokio::task::spawn_blocking(move || {
        std::fs::create_dir_all(&out_dir).map_err(|e| ProjectError::Io(e.to_string()))?;
        use localtex_core::compiler::{LatexCompiler, LatexmkCompiler, TectonicCompiler};
        let out = match compiler {
            CompilerKind::Tectonic => {
                let engine = match tectonic_bin {
                    Some(bin) => TectonicCompiler::with_binary(bin),
                    None => TectonicCompiler::default(),
                };
                engine.compile(&main_tex_path, &out_dir, DEFAULT_COMPILE_TIMEOUT)?
            }
            CompilerKind::Latexmk => {
                LatexmkCompiler.compile(&main_tex_path, &out_dir, DEFAULT_COMPILE_TIMEOUT)?
            }
        };
        Ok::<_, ProjectError>(out)
    })
    .await;

    match compiled {
        Ok(Ok(output)) => tool_text_ok(json!({
            "project_id": project_id,
            "compiler": compiler,
            "success": output.success,
            "pdf_path": output.pdf_path,
            "diagnostics": output.diagnostics
        })),
        Ok(Err(err)) => tool_error(format_project_error(err)),
        Err(err) => tool_error(format!("Falha na thread de compilação: {err}")),
    }
}
