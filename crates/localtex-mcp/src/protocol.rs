//! Estruturas JSON-RPC 2.0 e catálogo de tools MCP do LocalTeX.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const MCP_PROTOCOL_VERSION: &str = "2025-03-26";

#[derive(Debug, Deserialize)]
pub struct JsonRpcRequest {
    pub jsonrpc: String,
    #[serde(default)]
    pub id: Option<Value>,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

#[derive(Debug, Serialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: &'static str,
    pub id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<JsonRpcError>,
}

#[derive(Debug, Serialize)]
pub struct JsonRpcError {
    pub code: i64,
    pub message: String,
}

impl JsonRpcResponse {
    pub fn ok(id: Value, result: Value) -> Self {
        Self {
            jsonrpc: "2.0",
            id,
            result: Some(result),
            error: None,
        }
    }

    pub fn err(id: Value, code: i64, message: impl Into<String>) -> Self {
        Self {
            jsonrpc: "2.0",
            id,
            result: None,
            error: Some(JsonRpcError {
                code,
                message: message.into(),
            }),
        }
    }
}

/// Catálogo oficial das 9 tools MCP do LocalTeX (v1).
pub fn tools_catalog() -> Value {
    json!([
        {
            "name": "list_projects",
            "description": "Lista os projetos locais cadastrados no LocalTeX.",
            "inputSchema": {
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }
        },
        {
            "name": "list_project_files",
            "description": "Lista a árvore de arquivos de um projeto específico.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "description": "ID do projeto cadastrado." }
                },
                "required": ["project_id"],
                "additionalProperties": false
            }
        },
        {
            "name": "read_file",
            "description": "Lê arquivos .tex (retornando lista de blocos com block_id estável e locks ativos), .bib ou .sty.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string" },
                    "path": { "type": "string", "description": "Caminho relativo dentro do projeto." }
                },
                "required": ["project_id", "path"],
                "additionalProperties": false
            }
        },
        {
            "name": "read_image",
            "description": "Recupera uma imagem do projeto (PNG, JPG, SVG, WEBP, GIF) para inspeção pelo agente.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string" },
                    "path": { "type": "string", "description": "Caminho relativo da imagem no projeto." }
                },
                "required": ["project_id", "path"],
                "additionalProperties": false
            }
        },
        {
            "name": "lock_blocks",
            "description": "Solicita lock em um ou mais block_ids de um arquivo .tex (TTL: 3 min de inatividade).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string" },
                    "path": { "type": "string" },
                    "block_ids": {
                        "type": "array",
                        "items": { "type": "string" },
                        "minItems": 1
                    },
                    "owner": { "type": "string", "description": "Identificador do agente solicitante." }
                },
                "required": ["project_id", "path", "block_ids", "owner"],
                "additionalProperties": false
            }
        },
        {
            "name": "lock_file",
            "description": "Solicita lock em nível de arquivo para .bib ou .sty (TTL: 3 min de inatividade).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string" },
                    "path": { "type": "string" },
                    "owner": { "type": "string" }
                },
                "required": ["project_id", "path", "owner"],
                "additionalProperties": false
            }
        },
        {
            "name": "edit_block",
            "description": "Edita o texto de um bloco .tex sob lock válido (renova atividade ou libera se release=true).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string" },
                    "path": { "type": "string" },
                    "block_id": { "type": "string" },
                    "new_content": { "type": "string" },
                    "owner": { "type": "string" },
                    "release": { "type": "boolean", "default": false }
                },
                "required": ["project_id", "path", "block_id", "new_content", "owner"],
                "additionalProperties": false
            }
        },
        {
            "name": "unlock",
            "description": "Libera explicitamente um ou mais locks ativos (por block_ids em .tex ou lock de arquivo em .bib/.sty).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string" },
                    "path": { "type": "string" },
                    "owner": { "type": "string" },
                    "block_ids": {
                        "type": "array",
                        "items": { "type": "string" }
                    }
                },
                "required": ["project_id", "path", "owner"],
                "additionalProperties": false
            }
        },
        {
            "name": "compile_project",
            "description": "Compila o projeto com o motor selecionado (tectonic ou latexmk) e retorna status + diagnósticos estruturados.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": { "type": "string" },
                    "main_tex": { "type": "string", "default": "main.tex" },
                    "compiler": { "type": "string", "enum": ["tectonic", "latexmk"] }
                },
                "required": ["project_id"],
                "additionalProperties": false
            }
        }
    ])
}
