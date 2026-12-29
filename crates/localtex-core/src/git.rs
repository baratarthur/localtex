//! Wrapper sobre o CLI `git` para integração com repositórios Git/GitHub no LocalTeX.
//!
//! Reaproveita automaticamente a autenticação configurada no sistema operacional
//! (Git Credential Manager / chaves SSH) e mantém `pull` restrito a `--ff-only`
//! (sem merge nem rebase implícitos).

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GitFileChange {
    pub path: String,
    /// Código de status de 2 caracteres do `git status --porcelain` (ex.: "M ", " M", "??", "A ").
    pub code: String,
    pub staged: bool,
    pub unstaged: bool,
    pub untracked: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GitBranchInfo {
    pub name: String,
    pub is_current: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GitCommitGraphRow {
    /// Prefixo visual do grafo (ex.: "* ", "|\\ ", "| * ").
    pub graph: String,
    pub short_hash: Option<String>,
    pub refs: Option<String>,
    pub subject: Option<String>,
    pub author: Option<String>,
    pub relative_date: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GitStatusSummary {
    pub is_repo: bool,
    pub current_branch: Option<String>,
    pub remote_url: Option<String>,
    pub user_name: Option<String>,
    pub user_email: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub branches: Vec<GitBranchInfo>,
    pub changes: Vec<GitFileChange>,
    pub commits: Vec<GitCommitGraphRow>,
}

fn run_git(cwd: Option<&Path>, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("git");
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    cmd.args(args);

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = cmd.output().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "Git não encontrado no PATH do sistema.".to_string()
        } else {
            format!("Falha ao executar git: {e}")
        }
    })?;

    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr).into_owned();

    if output.status.success() {
        Ok(stdout)
    } else {
        let detail = if !stderr.trim().is_empty() {
            stderr.trim().to_string()
        } else {
            stdout.trim().to_string()
        };
        Err(detail)
    }
}

/// Extrai o nome da pasta a partir de uma URL Git (ex.: `https://github.com/user/meu-paper.git` -> `meu-paper`).
pub fn repo_name_from_url(url: &str) -> Result<String, String> {
    let trimmed = url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Informe a URL do repositório GitHub.".into());
    }
    let last_segment = trimmed
        .rsplit(['/', ':'])
        .next()
        .unwrap_or("")
        .trim_end_matches(".git")
        .trim();

    if last_segment.is_empty() || last_segment == "." || last_segment == ".." {
        return Err("URL de repositório inválida.".into());
    }
    Ok(last_segment.to_string())
}

/// Clona um repositório remoto para `dest_parent/<nome_repo>` e retorna o caminho final.
pub fn clone_repo(url: &str, dest_parent: &Path) -> Result<PathBuf, String> {
    let repo_name = repo_name_from_url(url)?;
    let target_dir = dest_parent.join(&repo_name);
    if target_dir.exists() {
        return Err(format!(
            "A pasta de destino já existe: {}",
            target_dir.display()
        ));
    }
    let target_str = target_dir.to_string_lossy().into_owned();
    run_git(None, &["clone", url.trim(), &target_str])?;
    Ok(target_dir)
}

pub fn is_git_repo(root: &Path) -> bool {
    run_git(Some(root), &["rev-parse", "--is-inside-work-tree"])
        .map(|out| out.trim() == "true")
        .unwrap_or(false)
}

/// Inicializa um repositório Git novo já na branch `main`.
pub fn init_repo(root: &Path) -> Result<(), String> {
    init_repo_with_remote(root, None)
}

/// Inicializa um repositório Git na branch `main` e opcionalmente conecta o `origin`.
pub fn init_repo_with_remote(root: &Path, remote_url: Option<&str>) -> Result<(), String> {
    if !is_git_repo(root) {
        if run_git(Some(root), &["init", "-b", "main"]).is_err() {
            run_git(Some(root), &["init"])?;
            let _ = run_git(Some(root), &["symbolic-ref", "HEAD", "refs/heads/main"]);
        }
    }
    if let Some(url) = remote_url.map(str::trim).filter(|u| !u.is_empty()) {
        set_remote_origin(root, url)?;
    }
    Ok(())
}

/// Define ou atualiza o remote `origin` do repositório.
pub fn set_remote_origin(root: &Path, remote_url: &str) -> Result<(), String> {
    let trimmed = remote_url.trim();
    if trimmed.is_empty() {
        return Err("Informe uma URL de repositório válida.".into());
    }
    if run_git(Some(root), &["remote", "get-url", "origin"]).is_ok() {
        run_git(Some(root), &["remote", "set-url", "origin", trimmed])?;
    } else {
        run_git(Some(root), &["remote", "add", "origin", trimmed])?;
    }
    Ok(())
}

/// Configura `user.name` e `user.email` localmente (`.git/config`) apenas para este projeto.
pub fn set_local_identity(root: &Path, name: &str, email: &str) -> Result<(), String> {
    let name_trimmed = name.trim();
    let email_trimmed = email.trim();
    if !name_trimmed.is_empty() {
        run_git(Some(root), &["config", "--local", "user.name", name_trimmed])?;
    }
    if !email_trimmed.is_empty() {
        run_git(Some(root), &["config", "--local", "user.email", email_trimmed])?;
    }
    Ok(())
}

fn read_git_config(root: &Path, key: &str) -> Option<String> {
    run_git(Some(root), &["config", "--local", key])
        .or_else(|_| run_git(Some(root), &["config", key]))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn has_commits(root: &Path) -> bool {
    run_git(Some(root), &["rev-parse", "--verify", "HEAD"]).is_ok()
}

fn compute_ahead_behind(root: &Path) -> (usize, usize) {
    if !has_commits(root) {
        return (0, 0);
    }

    if let Ok(out) = run_git(Some(root), &["rev-list", "--left-right", "--count", "@{u}...HEAD"]) {
        let mut parts = out.split_whitespace();
        let behind = parts.next().and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);
        let ahead = parts.next().and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);
        return (ahead, behind);
    }

    // Sem upstream configurado ainda: todos os commits locais ainda não foram pushados
    let local_count = run_git(Some(root), &["rev-list", "--count", "HEAD"])
        .ok()
        .and_then(|s| s.trim().parse::<usize>().ok())
        .unwrap_or(0);
    (local_count, 0)
}

pub fn get_status_summary(root: &Path, max_commits: usize) -> Result<GitStatusSummary, String> {
    if !is_git_repo(root) {
        return Ok(GitStatusSummary {
            is_repo: false,
            current_branch: None,
            remote_url: None,
            user_name: None,
            user_email: None,
            ahead: 0,
            behind: 0,
            branches: Vec::new(),
            changes: Vec::new(),
            commits: Vec::new(),
        });
    }

    // `symbolic-ref --short HEAD` funciona inclusive em repositórios vazios (sem nenhum commit)
    let current_branch = run_git(Some(root), &["symbolic-ref", "--short", "HEAD"])
        .or_else(|_| run_git(Some(root), &["rev-parse", "--abbrev-ref", "HEAD"]))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let mut branches = list_branches(root)?;
    if branches.is_empty() {
        if let Some(ref unborn) = current_branch {
            branches.push(GitBranchInfo {
                name: unborn.clone(),
                is_current: true,
            });
        }
    }

    let remote_url = run_git(Some(root), &["remote", "get-url", "origin"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let user_name = read_git_config(root, "user.name");
    let user_email = read_git_config(root, "user.email");

    let (ahead, behind) = compute_ahead_behind(root);
    let changes = list_changes(root)?;
    let commits = if has_commits(root) {
        list_commit_graph(root, max_commits).unwrap_or_default()
    } else {
        Vec::new()
    };

    Ok(GitStatusSummary {
        is_repo: true,
        current_branch,
        remote_url,
        user_name,
        user_email,
        ahead,
        behind,
        branches,
        changes,
        commits,
    })
}

pub fn list_branches(root: &Path) -> Result<Vec<GitBranchInfo>, String> {
    let out = run_git(
        Some(root),
        &["branch", "--format=%(HEAD)|%(refname:short)"],
    )?;
    let mut branches = Vec::new();
    for line in out.lines() {
        if let Some((head, name)) = line.split_once('|') {
            let trimmed = name.trim();
            if !trimmed.is_empty() {
                branches.push(GitBranchInfo {
                    name: trimmed.to_string(),
                    is_current: head.trim() == "*",
                });
            }
        }
    }
    Ok(branches)
}

pub fn list_changes(root: &Path) -> Result<Vec<GitFileChange>, String> {
    let out = run_git(Some(root), &["status", "--porcelain=v1", "-uall"])?;
    let mut changes = Vec::new();
    for line in out.lines() {
        if line.len() < 4 {
            continue;
        }
        let code = &line[..2];
        let raw_path = line[3..].trim().trim_matches('"');
        // Em caso de rename ("old -> new"), pega o destino
        let path = raw_path
            .rsplit_once(" -> ")
            .map(|(_, dst)| dst)
            .unwrap_or(raw_path)
            .replace('\\', "/");

        let mut chars = code.chars();
        let x = chars.next().unwrap_or(' ');
        let y = chars.next().unwrap_or(' ');
        let untracked = code == "??";
        let staged = !untracked && x != ' ';
        let unstaged = untracked || y != ' ';

        changes.push(GitFileChange {
            path,
            code: code.to_string(),
            staged,
            unstaged,
            untracked,
        });
    }
    Ok(changes)
}

pub fn list_commit_graph(root: &Path, limit: usize) -> Result<Vec<GitCommitGraphRow>, String> {
    let limit_arg = format!("-n{limit}");
    let out = run_git(
        Some(root),
        &[
            "log",
            "--graph",
            "--all",
            "--decorate=short",
            &limit_arg,
            "--format=__COMMIT__%h%x1f%D%x1f%s%x1f%an%x1f%cr",
        ],
    )?;

    let mut rows = Vec::new();
    for line in out.lines() {
        if let Some((graph, rest)) = line.split_once("__COMMIT__") {
            let parts: Vec<&str> = rest.split('\x1f').collect();
            let short_hash = parts.first().map(|s| s.to_string());
            let refs = parts
                .get(1)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let subject = parts.get(2).map(|s| s.to_string());
            let author = parts.get(3).map(|s| s.to_string());
            let relative_date = parts.get(4).map(|s| s.to_string());

            rows.push(GitCommitGraphRow {
                graph: graph.to_string(),
                short_hash,
                refs,
                subject,
                author,
                relative_date,
            });
        } else {
            // Linha estrutural do grafo (ex.: "|\" ou "|/")
            rows.push(GitCommitGraphRow {
                graph: line.to_string(),
                short_hash: None,
                refs: None,
                subject: None,
                author: None,
                relative_date: None,
            });
        }
    }
    Ok(rows)
}

pub fn checkout_branch(root: &Path, branch: &str) -> Result<(), String> {
    let changes = list_changes(root)?;
    if !changes.is_empty() {
        return Err(
            "Existem alterações pendentes no repositório. Faça commit ou descarte antes de trocar de branch."
                .into(),
        );
    }
    run_git(Some(root), &["checkout", branch.trim()])?;
    Ok(())
}

pub fn create_branch(root: &Path, branch: &str) -> Result<(), String> {
    let trimmed = branch.trim();
    if trimmed.is_empty() {
        return Err("Informe o nome da nova branch.".into());
    }

    // Em repositório vazio (sem commits ainda), ajusta o HEAD simbólico diretamente (ex.: criar/definir `main`)
    if !has_commits(root) {
        let target_ref = format!("refs/heads/{trimmed}");
        run_git(Some(root), &["symbolic-ref", "HEAD", &target_ref])?;
        return Ok(());
    }

    let changes = list_changes(root)?;
    if !changes.is_empty() {
        return Err(
            "Existem alterações pendentes no repositório. Faça commit ou descarte antes de criar/trocar de branch."
                .into(),
        );
    }
    run_git(Some(root), &["checkout", "-b", trimmed])?;
    Ok(())
}

pub fn stage_files(root: &Path, paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        run_git(Some(root), &["add", "-A"])?;
    } else {
        let mut args = vec!["add", "--"];
        for p in paths {
            args.push(p.as_str());
        }
        run_git(Some(root), &args)?;
    }
    Ok(())
}

pub fn unstage_files(root: &Path, paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        run_git(Some(root), &["reset", "HEAD"])?;
    } else {
        let mut args = vec!["reset", "HEAD", "--"];
        for p in paths {
            args.push(p.as_str());
        }
        run_git(Some(root), &args)?;
    }
    Ok(())
}

/// Reverte alterações não commitadas (checkout em arquivos rastreados e limpeza de untracked).
/// Quando `paths` está vazio, reverte todos os arquivos da árvore de trabalho.
pub fn discard_files(root: &Path, paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        let _ = run_git(Some(root), &["checkout", "--", "."]);
        run_git(Some(root), &["clean", "-fd"])?;
        return Ok(());
    }

    for p in paths {
        let is_tracked = run_git(Some(root), &["ls-files", "--error-unmatch", "--", p]).is_ok();
        if is_tracked {
            run_git(Some(root), &["checkout", "--", p])?;
        } else {
            let full = root.join(p);
            if full.is_dir() {
                std::fs::remove_dir_all(&full).map_err(|e| e.to_string())?;
            } else if full.exists() {
                std::fs::remove_file(&full).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

pub fn commit(root: &Path, message: &str) -> Result<String, String> {
    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err("Informe uma mensagem de commit.".into());
    }
    run_git(Some(root), &["commit", "-m", trimmed])
}

/// Executa `git fetch --prune` para atualizar referências remotas sem alterar a árvore local.
pub fn fetch(root: &Path) -> Result<String, String> {
    run_git(Some(root), &["fetch", "--prune"])
}

/// Executa `git pull --ff-only` (sem rebase e sem merge automático).
pub fn pull_ff_only(root: &Path) -> Result<String, String> {
    let changes = list_changes(root)?;
    if !changes.is_empty() {
        return Err(
            "Existem alterações locais não commitadas. Faça commit ou descarte antes de dar pull."
                .into(),
        );
    }
    run_git(Some(root), &["pull", "--ff-only"])
}

pub fn push(root: &Path) -> Result<String, String> {
    let has_upstream =
        run_git(Some(root), &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]).is_ok();
    if has_upstream {
        run_git(Some(root), &["push"])
    } else {
        let branch = run_git(Some(root), &["symbolic-ref", "--short", "HEAD"])
            .map(|s| s.trim().to_string())
            .unwrap_or_else(|_| "main".to_string());
        run_git(Some(root), &["push", "-u", "origin", &branch])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(prefix: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("{prefix}_{nanos}_{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn extracts_repo_name_from_https_and_ssh_urls() {
        assert_eq!(
            repo_name_from_url("https://github.com/user/meu-paper.git").unwrap(),
            "meu-paper"
        );
        assert_eq!(
            repo_name_from_url("https://github.com/user/tese/").unwrap(),
            "tese"
        );
        assert_eq!(
            repo_name_from_url("git@github.com:user/artigo.git").unwrap(),
            "artigo"
        );
        assert!(repo_name_from_url("   ").is_err());
    }

    #[test]
    fn stage_commit_branch_and_graph_work_end_to_end() {
        let dir = temp_dir("localtex_git_test");
        run_git(Some(&dir), &["init"]).unwrap();
        run_git(Some(&dir), &["config", "user.name", "LocalTeX Test"]).unwrap();
        run_git(Some(&dir), &["config", "user.email", "test@localtex.dev"]).unwrap();

        fs::write(dir.join("main.tex"), "\\documentclass{article}\n").unwrap();

        let status1 = get_status_summary(&dir, 20).unwrap();
        assert!(status1.is_repo);
        assert_eq!(status1.changes.len(), 1);
        assert!(status1.changes[0].untracked);

        stage_files(&dir, &["main.tex".into()]).unwrap();
        commit(&dir, "Initial commit").unwrap();

        create_branch(&dir, "feature/intro").unwrap();
        let status2 = get_status_summary(&dir, 20).unwrap();
        assert_eq!(status2.current_branch.as_deref(), Some("feature/intro"));
        assert!(status2.changes.is_empty());
        assert_eq!(status2.commits.len(), 1);
        assert_eq!(status2.commits[0].subject.as_deref(), Some("Initial commit"));

        // Alteração pendente bloqueia troca de branch
        fs::write(dir.join("main.tex"), "editado").unwrap();
        assert!(checkout_branch(&dir, "master").is_err() || checkout_branch(&dir, "main").is_err());

        let _ = fs::remove_dir_all(dir);
    }
}
