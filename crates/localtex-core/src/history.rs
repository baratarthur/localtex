//! Histórico append-only de mudanças em formato JSONL amigável ao Git (`merge=union`).

use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

pub const HISTORY_FILE_NAME: &str = ".localtex-history.jsonl";
pub const MAX_HISTORY_ENTRIES: usize = 500;
pub const MAX_DIFF_LINES: usize = 30;

const LCS_CELL_LIMIT: usize = 250_000;
const GITATTRIBUTES_LINE: &str = ".localtex-history.jsonl merge=union";

static ENTRY_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChangeSource {
    UserSave,
    McpEdit,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HistoryDiffHunk {
    pub start_line: usize,
    pub end_line: usize,
    pub removed: Vec<String>,
    pub added: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub id: String,
    pub timestamp_ms: u64,
    pub file_path: String,
    pub author: String,
    pub is_ai: bool,
    pub source: ChangeSource,
    pub start_line: usize,
    pub end_line: usize,
    pub added_count: usize,
    pub removed_count: usize,
    pub hunks: Vec<HistoryDiffHunk>,
    pub truncated: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffSummary {
    pub start_line: usize,
    pub end_line: usize,
    pub added_count: usize,
    pub removed_count: usize,
    pub hunks: Vec<HistoryDiffHunk>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DiffOp {
    Equal,
    Delete,
    Insert,
}

fn split_lines(text: &str) -> Vec<&str> {
    if text.is_empty() {
        return Vec::new();
    }
    text.split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line))
        .collect()
}

fn build_lcs_ops(old_mid: &[&str], new_mid: &[&str]) -> Vec<(DiffOp, usize, usize)> {
    let n = old_mid.len();
    let m = new_mid.len();

    if n == 0 && m == 0 {
        return Vec::new();
    }
    if n == 0 {
        return (0..m).map(|j| (DiffOp::Insert, 0, j)).collect();
    }
    if m == 0 {
        return (0..n).map(|i| (DiffOp::Delete, i, 0)).collect();
    }

    if n * m > LCS_CELL_LIMIT {
        let mut ops = Vec::with_capacity(n + m);
        for i in 0..n {
            ops.push((DiffOp::Delete, i, 0));
        }
        for j in 0..m {
            ops.push((DiffOp::Insert, n, j));
        }
        return ops;
    }

    let cols = m + 1;
    let mut dp = vec![0u32; (n + 1) * cols];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i * cols + j] = if old_mid[i] == new_mid[j] {
                dp[(i + 1) * cols + (j + 1)] + 1
            } else {
                dp[(i + 1) * cols + j].max(dp[i * cols + (j + 1)])
            };
        }
    }

    let mut ops = Vec::with_capacity(n + m);
    let mut i = 0;
    let mut j = 0;
    while i < n && j < m {
        if old_mid[i] == new_mid[j] {
            ops.push((DiffOp::Equal, i, j));
            i += 1;
            j += 1;
        } else if dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)] {
            ops.push((DiffOp::Delete, i, j));
            i += 1;
        } else {
            ops.push((DiffOp::Insert, i, j));
            j += 1;
        }
    }
    while i < n {
        ops.push((DiffOp::Delete, i, j));
        i += 1;
    }
    while j < m {
        ops.push((DiffOp::Insert, i, j));
        j += 1;
    }
    ops
}

/// Calcula o diff linha-a-linha entre `old_content` e `new_content`, limitando o total
/// de linhas armazenadas em `hunks` a `max_diff_lines`.
pub fn compute_line_diff(
    old_content: &str,
    new_content: &str,
    max_diff_lines: usize,
) -> Option<DiffSummary> {
    if old_content == new_content {
        return None;
    }

    let old_lines = split_lines(old_content);
    let new_lines = split_lines(new_content);

    let min_len = old_lines.len().min(new_lines.len());
    let mut prefix = 0;
    while prefix < min_len && old_lines[prefix] == new_lines[prefix] {
        prefix += 1;
    }

    let mut suffix = 0;
    while suffix < (old_lines.len() - prefix)
        && suffix < (new_lines.len() - prefix)
        && old_lines[old_lines.len() - 1 - suffix] == new_lines[new_lines.len() - 1 - suffix]
    {
        suffix += 1;
    }

    let old_mid = &old_lines[prefix..old_lines.len() - suffix];
    let new_mid = &new_lines[prefix..new_lines.len() - suffix];

    if old_mid.is_empty() && new_mid.is_empty() {
        return None;
    }

    let ops = build_lcs_ops(old_mid, new_mid);

    let mut raw_hunks: Vec<HistoryDiffHunk> = Vec::new();
    let mut current: Option<HistoryDiffHunk> = None;
    let mut added_count = 0usize;
    let mut removed_count = 0usize;

    let mut old_cursor = prefix;
    let mut new_cursor = prefix;

    for (op, _, _) in ops {
        match op {
            DiffOp::Equal => {
                if let Some(hunk) = current.take() {
                    raw_hunks.push(hunk);
                }
                old_cursor += 1;
                new_cursor += 1;
            }
            DiffOp::Delete => {
                let line_no = new_cursor + 1;
                let hunk = current.get_or_insert_with(|| HistoryDiffHunk {
                    start_line: line_no,
                    end_line: line_no,
                    removed: Vec::new(),
                    added: Vec::new(),
                });
                hunk.removed.push(old_lines[old_cursor].to_string());
                hunk.end_line = hunk.end_line.max(line_no);
                removed_count += 1;
                old_cursor += 1;
            }
            DiffOp::Insert => {
                let line_no = new_cursor + 1;
                let hunk = current.get_or_insert_with(|| HistoryDiffHunk {
                    start_line: line_no,
                    end_line: line_no,
                    removed: Vec::new(),
                    added: Vec::new(),
                });
                hunk.added.push(new_lines[new_cursor].to_string());
                hunk.end_line = hunk.end_line.max(line_no);
                added_count += 1;
                new_cursor += 1;
            }
        }
    }

    if let Some(hunk) = current.take() {
        raw_hunks.push(hunk);
    }

    if raw_hunks.is_empty() {
        return None;
    }

    let start_line = raw_hunks.first().map(|h| h.start_line).unwrap_or(1);
    let end_line = raw_hunks.last().map(|h| h.end_line).unwrap_or(start_line);

    // Trunca linhas armazenadas nos hunks respeitando `max_diff_lines`
    let mut remaining = max_diff_lines;
    let mut truncated = false;
    let mut capped_hunks = Vec::new();

    for hunk in raw_hunks {
        let total_in_hunk = hunk.removed.len() + hunk.added.len();
        if remaining == 0 {
            if total_in_hunk > 0 {
                truncated = true;
            }
            break;
        }
        if total_in_hunk <= remaining {
            remaining -= total_in_hunk;
            capped_hunks.push(hunk);
        } else {
            let take_removed = hunk.removed.len().min(remaining);
            remaining -= take_removed;
            let take_added = hunk.added.len().min(remaining);
            remaining -= take_added;
            truncated = true;
            capped_hunks.push(HistoryDiffHunk {
                start_line: hunk.start_line,
                end_line: hunk.end_line,
                removed: hunk.removed.into_iter().take(take_removed).collect(),
                added: hunk.added.into_iter().take(take_added).collect(),
            });
        }
    }

    Some(DiffSummary {
        start_line,
        end_line,
        added_count,
        removed_count,
        hunks: capped_hunks,
        truncated,
    })
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn ensure_gitattributes_union_merge(project_root: &Path) {
    if !project_root.join(".git").exists() {
        return;
    }
    let attrs_path = project_root.join(".gitattributes");
    let existing = fs::read_to_string(&attrs_path).unwrap_or_default();
    let already_present = existing
        .lines()
        .any(|line| line.trim() == GITATTRIBUTES_LINE);
    if already_present {
        return;
    }
    let mut updated = existing;
    if !updated.is_empty() && !updated.ends_with('\n') {
        updated.push('\n');
    }
    updated.push_str(GITATTRIBUTES_LINE);
    updated.push('\n');
    let _ = fs::write(attrs_path, updated);
}

fn read_valid_entries(history_path: &Path) -> Vec<HistoryEntry> {
    let Ok(raw) = fs::read_to_string(history_path) else {
        return Vec::new();
    };
    raw.lines()
        .filter(|line| !line.trim().is_empty())
        .filter_map(|line| serde_json::from_str::<HistoryEntry>(line).ok())
        .collect()
}

/// Registra uma mudança no arquivo `.localtex-history.jsonl` do projeto.
/// Retorna `Ok(None)` quando não houve diferença textual real.
pub fn record_change(
    project_root: &Path,
    rel_path: &str,
    old_content: &str,
    new_content: &str,
    author: &str,
    is_ai: bool,
    source: ChangeSource,
) -> Result<Option<HistoryEntry>, String> {
    let Some(diff) = compute_line_diff(old_content, new_content, MAX_DIFF_LINES) else {
        return Ok(None);
    };

    let timestamp_ms = now_epoch_ms();
    let seq = ENTRY_SEQ.fetch_add(1, Ordering::Relaxed);
    let entry = HistoryEntry {
        id: format!("chg_{timestamp_ms}_{seq}"),
        timestamp_ms,
        file_path: rel_path.replace('\\', "/"),
        author: author.to_string(),
        is_ai,
        source,
        start_line: diff.start_line,
        end_line: diff.end_line,
        added_count: diff.added_count,
        removed_count: diff.removed_count,
        hunks: diff.hunks,
        truncated: diff.truncated,
    };

    let history_path = project_root.join(HISTORY_FILE_NAME);
    let mut entries = read_valid_entries(&history_path);
    entries.push(entry.clone());

    if entries.len() > MAX_HISTORY_ENTRIES {
        let drop_count = entries.len() - MAX_HISTORY_ENTRIES;
        entries.drain(0..drop_count);
    }

    let mut out = String::with_capacity(entries.len() * 128);
    for item in &entries {
        let line = serde_json::to_string(item).map_err(|e| e.to_string())?;
        out.push_str(&line);
        out.push('\n');
    }
    fs::write(&history_path, out).map_err(|e| e.to_string())?;

    ensure_gitattributes_union_merge(project_root);
    Ok(Some(entry))
}

/// Lê o histórico do projeto em ordem cronológica reversa (mais recente primeiro).
pub fn read_history(project_root: &Path, limit: Option<usize>) -> Result<Vec<HistoryEntry>, String> {
    let history_path = project_root.join(HISTORY_FILE_NAME);
    if !history_path.exists() {
        return Ok(Vec::new());
    }
    let mut entries = read_valid_entries(&history_path);
    entries.reverse();
    if let Some(max) = limit {
        entries.truncate(max);
    }
    Ok(entries)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn make_temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "localtex_history_test_{}_{}_{}",
            tag,
            std::process::id(),
            now_epoch_ms()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn identical_content_returns_none() {
        assert!(compute_line_diff("a\nb\nc", "a\nb\nc", MAX_DIFF_LINES).is_none());
    }

    #[test]
    fn single_line_and_multi_hunk_diffs_are_accurate() {
        let old = "line1\nold2\nline3\nline4\nold5\nline6";
        let new = "line1\nnew2\nline3\nline4\nnew5\nline6";
        let diff = compute_line_diff(old, new, MAX_DIFF_LINES).unwrap();
        assert_eq!(diff.removed_count, 2);
        assert_eq!(diff.added_count, 2);
        assert_eq!(diff.hunks.len(), 2);
        assert_eq!(diff.hunks[0].start_line, 2);
        assert_eq!(diff.hunks[0].removed, vec!["old2"]);
        assert_eq!(diff.hunks[0].added, vec!["new2"]);
        assert_eq!(diff.hunks[1].start_line, 5);
        assert_eq!(diff.hunks[1].removed, vec!["old5"]);
        assert_eq!(diff.hunks[1].added, vec!["new5"]);
        assert!(!diff.truncated);
    }

    #[test]
    fn truncates_stored_lines_at_cap_while_keeping_totals() {
        let old = "";
        let new = (1..=60)
            .map(|i| format!("line {i}"))
            .collect::<Vec<_>>()
            .join("\n");
        let diff = compute_line_diff(old, &new, MAX_DIFF_LINES).unwrap();
        assert_eq!(diff.added_count, 60);
        assert_eq!(diff.removed_count, 0);
        assert!(diff.truncated);
        let stored: usize = diff.hunks.iter().map(|h| h.added.len() + h.removed.len()).sum();
        assert_eq!(stored, MAX_DIFF_LINES);
    }

    #[test]
    fn record_and_read_respect_retention_and_newest_first() {
        let dir = make_temp_dir("retention");
        for i in 1..=(MAX_HISTORY_ENTRIES + 5) {
            let old = format!("v{}", i - 1);
            let new = format!("v{i}");
            record_change(&dir, "main.tex", &old, &new, "user", false, ChangeSource::UserSave)
                .unwrap();
        }
        let entries = read_history(&dir, None).unwrap();
        assert_eq!(entries.len(), MAX_HISTORY_ENTRIES);
        assert_eq!(
            entries[0].hunks[0].added,
            vec![format!("v{}", MAX_HISTORY_ENTRIES + 5)]
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn adds_gitattributes_union_merge_once_when_git_exists() {
        let dir = make_temp_dir("gitattrs");
        fs::create_dir_all(dir.join(".git")).unwrap();

        record_change(&dir, "main.tex", "a", "b", "user", false, ChangeSource::UserSave).unwrap();
        record_change(&dir, "main.tex", "b", "c", "claude", true, ChangeSource::McpEdit).unwrap();

        let attrs = fs::read_to_string(dir.join(".gitattributes")).unwrap();
        let count = attrs
            .lines()
            .filter(|l| l.trim() == GITATTRIBUTES_LINE)
            .count();
        assert_eq!(count, 1);

        // Corrupt line should be skipped gracefully
        let history_path = dir.join(HISTORY_FILE_NAME);
        let mut raw = fs::read_to_string(&history_path).unwrap();
        raw.push_str("{broken json line\n");
        fs::write(&history_path, raw).unwrap();

        let entries = read_history(&dir, None).unwrap();
        assert_eq!(entries.len(), 2);
        assert!(entries[0].is_ai);
        assert_eq!(entries[0].author, "claude");
        let _ = fs::remove_dir_all(&dir);
    }
}
