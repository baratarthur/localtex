//! Servidor MCP (Streamable HTTP) do LocalTeX.
//!
//! Projetado para rodar embutido no mesmo processo do app desktop (Tauri v2),
//! compartilhando `SharedWorkspace` em memória para que locks e edições
//! apareçam instantaneamente na interface.

pub mod protocol;
pub mod tools;

use std::net::{IpAddr, Ipv4Addr, SocketAddr};

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::{json, Value};
use tokio::net::TcpListener;

pub use localtex_core;
pub use tools::SharedWorkspace;

use protocol::{tools_catalog, JsonRpcRequest, JsonRpcResponse, MCP_PROTOCOL_VERSION};
use tools::dispatch_tool;

/// Cria o `Router` Axum com os endpoints `/mcp` (Streamable HTTP) e `/health`.
pub fn build_router(state: SharedWorkspace) -> Router {
    Router::new()
        .route("/health", get(health_handler))
        .route("/mcp", post(mcp_handler))
        .with_state(state)
}

/// Inicia o servidor MCP estritamente em `127.0.0.1:<port>` (nunca `0.0.0.0`).
/// Passe `port = 0` para deixar o SO escolher uma porta livre.
pub async fn spawn_server(
    state: SharedWorkspace,
    port: u16,
) -> Result<(SocketAddr, tokio::task::JoinHandle<()>), std::io::Error> {
    let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
    let listener = TcpListener::bind(addr).await?;
    let bound_addr = listener.local_addr()?;
    let router = build_router(state);

    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });

    Ok((bound_addr, handle))
}

async fn health_handler() -> impl IntoResponse {
    Json(json!({ "status": "ok", "service": "localtex-mcp" }))
}

async fn mcp_handler(
    State(state): State<SharedWorkspace>,
    Json(req): Json<JsonRpcRequest>,
) -> Response {
    if req.jsonrpc != "2.0" {
        let id = req.id.unwrap_or(Value::Null);
        return (
            StatusCode::BAD_REQUEST,
            Json(JsonRpcResponse::err(id, -32600, "Invalid JSON-RPC version")),
        )
            .into_response();
    }

    // Notificações JSON-RPC (sem `id`) retornam 202 Accepted sem corpo
    if req.id.is_none() {
        return StatusCode::ACCEPTED.into_response();
    }

    let id = req.id.unwrap_or(Value::Null);
    let response = match req.method.as_str() {
        "initialize" => JsonRpcResponse::ok(
            id,
            json!({
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {
                    "tools": {}
                },
                "serverInfo": {
                    "name": "localtex-mcp",
                    "version": env!("CARGO_PKG_VERSION")
                }
            }),
        ),
        "ping" => JsonRpcResponse::ok(id, json!({})),
        "tools/list" => JsonRpcResponse::ok(id, json!({ "tools": tools_catalog() })),
        "tools/call" => {
            let tool_name = req
                .params
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("");
            let arguments = req
                .params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));

            if tool_name.is_empty() {
                JsonRpcResponse::err(id, -32602, "Campo obrigatório 'name' ausente em tools/call")
            } else {
                let result = dispatch_tool(&state, tool_name, arguments).await;
                JsonRpcResponse::ok(id, result)
            }
        }
        other => JsonRpcResponse::err(id, -32601, format!("Método não suportado: '{other}'")),
    };

    (StatusCode::OK, Json(response)).into_response()
}
