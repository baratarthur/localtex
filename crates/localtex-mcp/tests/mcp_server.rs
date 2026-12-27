use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::{Request, StatusCode};
use localtex_core::compiler::CompilerKind;
use localtex_core::project::Workspace;
use localtex_mcp::{build_router, SharedWorkspace};
use serde_json::{json, Value};
use tokio::sync::RwLock;
use tower::ServiceExt;

fn setup_workspace(files: &[(&str, &[u8])]) -> (PathBuf, SharedWorkspace) {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("localtex_mcp_test_{nanos}_{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    for (rel, bytes) in files {
        let full = dir.join(rel);
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(full, bytes).unwrap();
    }

    let mut ws = Workspace::new();
    ws.register_project("proj-1", "Artigo Teste", dir.clone(), CompilerKind::Tectonic);
    (dir, Arc::new(RwLock::new(ws)))
}

async fn post_mcp(state: &SharedWorkspace, payload: Value) -> (StatusCode, Value) {
    let app = build_router(state.clone());
    let req = Request::builder()
        .method("POST")
        .uri("/mcp")
        .header("content-type", "application/json")
        .body(Body::from(payload.to_string()))
        .unwrap();

    let resp = app.oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    let json = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap()
    };
    (status, json)
}

fn parse_tool_json(resp: &Value) -> Value {
    let text = resp["result"]["content"][0]["text"].as_str().unwrap();
    serde_json::from_str(text).unwrap()
}

#[tokio::test]
async fn initialize_and_list_all_nine_tools() {
    let (dir, state) = setup_workspace(&[("main.tex", b"Hello.")]);

    let (status, init) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {} }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(init["result"]["serverInfo"]["name"], "localtex-mcp");

    let (notif_status, _) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
    )
    .await;
    assert_eq!(notif_status, StatusCode::ACCEPTED);

    let (list_status, list) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {} }),
    )
    .await;
    assert_eq!(list_status, StatusCode::OK);
    let tools = list["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 9);

    let _ = fs::remove_dir_all(dir);
}

#[tokio::test]
async fn end_to_end_read_lock_edit_unlock_and_image() {
    let fake_png: &[u8] = b"\x89PNG\r\n\x1a\nfake";
    let (dir, state) = setup_workspace(&[
        ("main.tex", b"Introducao.\n\nParagrafo alvo.\n\nConclusao."),
        ("refs.bib", b"@article{knuth84, title={TeX}}"),
        ("fig/diagram.png", fake_png),
    ]);

    // 1. list_projects & list_project_files
    let (_, proj_resp) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "list_projects", "arguments": {} } }),
    )
    .await;
    assert_eq!(parse_tool_json(&proj_resp)["projects"][0]["id"], "proj-1");

    let (_, files_resp) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": "list_project_files", "arguments": { "project_id": "proj-1" } } }),
    )
    .await;
    let files = parse_tool_json(&files_resp)["files"].as_array().unwrap().clone();
    assert_eq!(files.len(), 3);

    // 2. read_file (.tex)
    let (_, read_resp) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "read_file", "arguments": { "project_id": "proj-1", "path": "main.tex" } } }),
    )
    .await;
    let read_data = parse_tool_json(&read_resp);
    let target_block_id = read_data["blocks"][1]["id"].as_str().unwrap().to_string();

    // 3. lock_blocks por agent-a e conflito para agent-b
    let (_, lock_ok) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "lock_blocks", "arguments": { "project_id": "proj-1", "path": "main.tex", "block_ids": [target_block_id], "owner": "agent-a" } } }),
    )
    .await;
    assert_eq!(lock_ok["result"]["isError"], false);

    let (_, lock_conflict) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": { "name": "lock_blocks", "arguments": { "project_id": "proj-1", "path": "main.tex", "block_ids": [target_block_id], "owner": "agent-b" } } }),
    )
    .await;
    assert_eq!(lock_conflict["result"]["isError"], true);

    // 4. edit_block com release=true
    let (_, edit_resp) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 6, "method": "tools/call", "params": { "name": "edit_block", "arguments": { "project_id": "proj-1", "path": "main.tex", "block_id": target_block_id, "new_content": "Paragrafo revisado via MCP.", "owner": "agent-a", "release": true } } }),
    )
    .await;
    assert_eq!(edit_resp["result"]["isError"], false);
    assert_eq!(
        parse_tool_json(&edit_resp)["blocks"][1]["content"],
        "Paragrafo revisado via MCP."
    );

    // 5. lock_file + read_file (.bib) + unlock
    let (_, bib_lock) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": { "name": "lock_file", "arguments": { "project_id": "proj-1", "path": "refs.bib", "owner": "agent-a" } } }),
    )
    .await;
    assert_eq!(bib_lock["result"]["isError"], false);

    let (_, bib_read) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 8, "method": "tools/call", "params": { "name": "read_file", "arguments": { "project_id": "proj-1", "path": "refs.bib" } } }),
    )
    .await;
    assert_eq!(parse_tool_json(&bib_read)["locked_by"], "agent-a");

    let (_, bib_unlock) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 9, "method": "tools/call", "params": { "name": "unlock", "arguments": { "project_id": "proj-1", "path": "refs.bib", "owner": "agent-a" } } }),
    )
    .await;
    assert_eq!(bib_unlock["result"]["isError"], false);

    // 6. read_image
    let (_, img_resp) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 10, "method": "tools/call", "params": { "name": "read_image", "arguments": { "project_id": "proj-1", "path": "fig/diagram.png" } } }),
    )
    .await;
    assert_eq!(img_resp["result"]["isError"], false);
    assert_eq!(img_resp["result"]["content"][0]["type"], "image");
    assert_eq!(img_resp["result"]["content"][0]["mimeType"], "image/png");

    // 7. Bloqueio de path traversal
    let (_, traversal) = post_mcp(
        &state,
        json!({ "jsonrpc": "2.0", "id": 11, "method": "tools/call", "params": { "name": "read_file", "arguments": { "project_id": "proj-1", "path": "../fora.tex" } } }),
    )
    .await;
    assert_eq!(traversal["result"]["isError"], true);

    let _ = fs::remove_dir_all(dir);
}
