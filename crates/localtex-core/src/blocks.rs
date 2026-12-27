use std::collections::HashMap;
use serde::Serialize;

/// Tipo de bloco extraído de um arquivo `.tex`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "type", content = "name", rename_all = "snake_case")]
pub enum BlockKind {
    /// Parágrafo de texto comum (separado por uma ou mais linhas em branco).
    Paragraph,
    /// Ambiente LaTeX delimitado por `\begin{nome}...\end{nome}`.
    Environment(String),
}

/// Unidade atômica de leitura e lock em um arquivo `.tex`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TexBlock {
    /// Identificador estável do bloco (independente de inserções acima dele).
    pub id: String,
    pub kind: BlockKind,
    /// Linha inicial (base 1, inclusiva).
    pub start_line: usize,
    /// Linha final (base 1, inclusiva).
    pub end_line: usize,
    /// Conteúdo textual exato do bloco (linhas unidas por `\n`).
    pub content: String,
}

/// Helper pronto: gera um `block_id` determinístico a partir do conteúdo normalizado
/// e da ocorrência (0 para a primeira vez que aquele conteúdo aparece, 1 para a segunda, etc.).
pub fn make_block_id(content: &str, occurrence: usize) -> String {
    // FNV-1a 64-bit simples (sem dependências externas)
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in content.trim().as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    for byte in occurrence.to_le_bytes() {
        hash ^= byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("blk_{hash:016x}")
}

/// Helper pronto: se a linha contiver `\begin{nome}`, retorna `Some("nome")`.
pub fn extract_begin_env(line: &str) -> Option<&str> {
    extract_env_tag(line, "\\begin{")
}

/// Helper pronto: se a linha contiver `\end{nome}`, retorna `Some("nome")`.
pub fn extract_end_env(line: &str) -> Option<&str> {
    extract_env_tag(line, "\\end{")
}

fn extract_env_tag<'a>(line: &'a str, prefix: &str) -> Option<&'a str> {
    let start = line.find(prefix)? + prefix.len();
    let rest = &line[start..];
    let end = rest.find('}')?;
    let name = rest[..end].trim();
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

pub fn parse_blocks(source: &str) -> Vec<TexBlock> {
    let mut counts = HashMap::<String, usize>::new();
    let mut blocks: Vec<TexBlock> = Vec::new();
    let mut block_lines: Vec<&str> = Vec::new();
    let mut start_line: Option<usize> = None;
    let mut current_kind: BlockKind = BlockKind::Paragraph;
    let mut depth: usize = 0;

    let flush_block = |blocks: &mut Vec<TexBlock>,
                       counts: &mut HashMap<String, usize>,
                       block_lines: &mut Vec<&str>,
                       start_line: &mut Option<usize>,
                       current_kind: &mut BlockKind,
                       end_line: usize| {
        if block_lines.is_empty() {
            return;
        }
        let content = block_lines.join("\n");
        let occ = {
            let entry = counts.entry(content.trim().to_string()).or_insert(0);
            let current = *entry;
            *entry += 1;
            current
        };
        blocks.push(TexBlock {
            id: make_block_id(&content, occ),
            kind: current_kind.clone(),
            start_line: start_line.unwrap(),
            end_line,
            content,
        });
        block_lines.clear();
        *start_line = None;
        *current_kind = BlockKind::Paragraph;
    };

    for (idx, line) in source.lines().enumerate() {
        let line_num = idx + 1;
        let trimmed = line.trim();

        // `\begin{document}` e `\end{document}` são fronteiras transparentes:
        // ficam como blocos próprios e não incrementam `depth`, permitindo
        // que parágrafos e ambientes internos sejam quebrados em blocos independentes.
        if depth == 0 && (trimmed == "\\begin{document}" || trimmed == "\\end{document}") {
            flush_block(
                &mut blocks,
                &mut counts,
                &mut block_lines,
                &mut start_line,
                &mut current_kind,
                line_num.saturating_sub(1),
            );
            let occ = {
                let entry = counts.entry(trimmed.to_string()).or_insert(0);
                let current = *entry;
                *entry += 1;
                current
            };
            blocks.push(TexBlock {
                id: make_block_id(line, occ),
                kind: BlockKind::Environment("document".to_string()),
                start_line: line_num,
                end_line: line_num,
                content: line.to_string(),
            });
            continue;
        }

        if trimmed.is_empty() && depth == 0 {
            flush_block(
                &mut blocks,
                &mut counts,
                &mut block_lines,
                &mut start_line,
                &mut current_kind,
                line_num - 1,
            );
        } else {
            if start_line.is_none() {
                start_line = Some(line_num);
            }
            block_lines.push(line);

            if let Some(env_name) = extract_begin_env(line) {
                if env_name != "document" {
                    if depth == 0 {
                        current_kind = BlockKind::Environment(env_name.to_string());
                    }
                    depth += 1;
                }
            } else if let Some(env_name) = extract_end_env(line) {
                if env_name != "document" && depth > 0 {
                    depth -= 1;
                }
            }
        }
    }

    flush_block(
        &mut blocks,
        &mut counts,
        &mut block_lines,
        &mut start_line,
        &mut current_kind,
        source.lines().count(),
    );

    blocks
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_source_returns_no_blocks() {
        assert!(parse_blocks("").is_empty());
        assert!(parse_blocks("   \n\n  \t \n").is_empty());
    }

    #[test]
    fn single_paragraph_tracks_lines_and_content() {
        let src = "Primeira linha do parágrafo.\nSegunda linha do mesmo parágrafo.";
        let blocks = parse_blocks(src);

        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0].kind, BlockKind::Paragraph);
        assert_eq!(blocks[0].start_line, 1);
        assert_eq!(blocks[0].end_line, 2);
        assert_eq!(blocks[0].content, src);
        assert!(blocks[0].id.starts_with("blk_"));
    }

    #[test]
    fn multiple_paragraphs_separated_by_blank_lines() {
        let src = "Parágrafo A.\n\nParágrafo B linha 1.\nParágrafo B linha 2.\n\n\nParágrafo C.";
        let blocks = parse_blocks(src);

        assert_eq!(blocks.len(), 3);
        assert_eq!(blocks[0].content, "Parágrafo A.");
        assert_eq!((blocks[0].start_line, blocks[0].end_line), (1, 1));

        assert_eq!(
            blocks[1].content,
            "Parágrafo B linha 1.\nParágrafo B linha 2."
        );
        assert_eq!((blocks[1].start_line, blocks[1].end_line), (3, 4));

        assert_eq!(blocks[2].content, "Parágrafo C.");
        assert_eq!((blocks[2].start_line, blocks[2].end_line), (7, 7));
    }

    #[test]
    fn environment_with_blank_lines_stays_single_block() {
        let src = "\
Introdução.

\\begin{equation}
E = mc^2

% comentário após linha em branco
\\end{equation}

Conclusão.";
        let blocks = parse_blocks(src);

        assert_eq!(blocks.len(), 3);
        assert_eq!(blocks[0].kind, BlockKind::Paragraph);
        assert_eq!(blocks[1].kind, BlockKind::Environment("equation".into()));
        assert_eq!((blocks[1].start_line, blocks[1].end_line), (3, 7));
        assert_eq!(blocks[2].kind, BlockKind::Paragraph);
        assert_eq!((blocks[2].start_line, blocks[2].end_line), (9, 9));
    }

    #[test]
    fn nested_environments_stay_together() {
        let src = "\
\\begin{figure}
\\begin{center}
Conteúdo da figura
\\end{center}

\\caption{Exemplo}
\\end{figure}";
        let blocks = parse_blocks(src);

        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0].kind, BlockKind::Environment("figure".into()));
        assert_eq!((blocks[0].start_line, blocks[0].end_line), (1, 7));
    }

    #[test]
    fn block_id_is_stable_when_new_paragraph_inserted_above() {
        let before = "Parágrafo alvo.";
        let after = "Novo parágrafo inserido no topo.\n\nParágrafo alvo.";

        let before_blocks = parse_blocks(before);
        let after_blocks = parse_blocks(after);

        assert_eq!(before_blocks.len(), 1);
        assert_eq!(after_blocks.len(), 2);
        assert_eq!(before_blocks[0].id, after_blocks[1].id);
    }

    #[test]
    fn document_environment_splits_inner_paragraphs_and_environments() {
        let src = "\
\\documentclass{article}
\\usepackage{graphicx}

\\begin{document}
\\section{Introdução}

Primeiro parágrafo.

\\begin{equation}
E = mc^2
\\end{equation}

Segundo parágrafo.
\\end{document}";
        let blocks = parse_blocks(src);

        assert_eq!(blocks.len(), 7);
        assert!(blocks[0].content.contains("\\documentclass{article}"));
        assert_eq!(blocks[1].content, "\\begin{document}");
        assert_eq!(blocks[2].content, "\\section{Introdução}");
        assert_eq!(blocks[3].content, "Primeiro parágrafo.");
        assert_eq!(blocks[4].kind, BlockKind::Environment("equation".into()));
        assert_eq!(blocks[5].content, "Segundo parágrafo.");
        assert_eq!(blocks[6].content, "\\end{document}");
    }
}
