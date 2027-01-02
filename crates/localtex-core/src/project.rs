//! Gerenciamento de projeto local: conecta acesso seguro a arquivos,
//! parser de blocos `.tex` e `LockManager`.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::blocks::{parse_blocks, TexBlock};
use crate::compiler::{
    CompileError, CompileOutput, CompilerKind, LatexCompiler, LatexmkCompiler, TectonicCompiler,
};
use crate::locks::{LockError, LockManager, LockTarget};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProjectError {
    /// Tentativa de acessar um caminho fora da pasta raiz do projeto (ex.: `../segredo.tex`).
    PathOutsideProject(String),
    /// Erro de leitura/escrita em disco.
    Io(String),
    /// Erro de permissão ou expiração de lock.
    Lock(LockError),
    /// O `block_id` informado não existe no arquivo `.tex`.
    BlockNotFound(String),
    /// Erro durante compilação LaTeX.
    Compile(CompileError),
    /// Projeto não encontrado no workspace.
    ProjectNotFound(String),
}

impl From<LockError> for ProjectError {
    fn from(err: LockError) -> Self {
        Self::Lock(err)
    }
}

impl From<CompileError> for ProjectError {
    fn from(err: CompileError) -> Self {
        Self::Compile(err)
    }
}

pub struct Project {
    root: PathBuf,
    pub locks: LockManager,
}

impl Project {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            locks: LockManager::with_default_ttl(),
        }
    }

    /// Building block pronto: valida que `rel_path` não escapa da pasta `self.root`
    /// e retorna o caminho completo no disco.
    pub fn resolve_safe_path(&self, rel_path: &str) -> Result<PathBuf, ProjectError> {
        let candidate = Path::new(rel_path);
        if candidate.is_absolute() {
            return Err(ProjectError::PathOutsideProject(rel_path.to_string()));
        }
        for comp in candidate.components() {
            if matches!(comp, Component::ParentDir | Component::RootDir | Component::Prefix(_)) {
                return Err(ProjectError::PathOutsideProject(rel_path.to_string()));
            }
        }
        Ok(self.root.join(candidate))
    }

    /// Building block pronto: substitui as linhas `start_line..=end_line` (base 1, inclusivas)
    /// de `source` por `new_content`.
    pub fn replace_line_range(
        source: &str,
        start_line: usize,
        end_line: usize,
        new_content: &str,
    ) -> String {
        let lines: Vec<&str> = source.lines().collect();
        let before = &lines[..start_line.saturating_sub(1)];
        let after = &lines[end_line.min(lines.len())..];

        let mut out: Vec<&str> = Vec::new();
        out.extend_from_slice(before);
        out.extend(new_content.lines());
        out.extend_from_slice(after);
        out.join("\n")
    }

    /// Missão 4 (Assembly 1): lê um arquivo `.tex` do projeto e retorna seus blocos.
    ///
    /// Fluxo esperado:
    /// 1. Validar caminho com `self.resolve_safe_path(rel_path)?`.
    /// 2. Ler o conteúdo com `fs::read_to_string(&path)` (mapeando erro para `ProjectError::Io`).
    /// 3. Retornar `Ok(parse_blocks(&source))`.
    pub fn read_tex_blocks(&self, rel_path: &str) -> Result<Vec<TexBlock>, ProjectError> {
        let sanitized_path = self.resolve_safe_path(rel_path)?;
        let file_content = fs::read_to_string(sanitized_path.as_path()).map_err(|e| ProjectError::Io(e.to_string()))?;

        Ok(parse_blocks(&file_content))
    }

    /// Missão 4 (Assembly 2): edita um bloco `.tex` exigindo lock válido do `owner`.
    ///
    /// Fluxo esperado:
    /// 1. Construir `LockTarget::TexBlock { file_path, block_id }` e chamar
    ///    `self.locks.touch(&target, owner, now)?` para validar e renovar o lock.
    /// 2. Validar caminho seguro e ler o arquivo `.tex` do disco.
    /// 3. Rodar `parse_blocks(&source)` e encontrar o bloco cujo `id == block_id`
    ///    (se não existir, retornar `Err(ProjectError::BlockNotFound(...))`).
    /// 4. Substituir o intervalo `start_line..=end_line` usando `Self::replace_line_range`.
    /// 5. Gravar o novo conteúdo em disco com `fs::write` e retornar `Ok(parse_blocks(&updated))`.
    pub fn edit_tex_block(
        &mut self,
        rel_path: &str,
        block_id: &str,
        new_content: &str,
        owner: &str,
        now: Instant,
    ) -> Result<Vec<TexBlock>, ProjectError> {
        let target = LockTarget::TexBlock {
            file_path: rel_path.to_string(),
            block_id: block_id.to_string()
        };
        self.locks.touch(&target, owner, now)?;
        
        let sanitized_path = self.resolve_safe_path(rel_path)?;
        let content = fs::read_to_string(sanitized_path.as_path()).map_err(|e| ProjectError::Io(e.to_string()))?;
        let text_blocks = parse_blocks(&content);
        
        if let Some(block_to_edit) = text_blocks.iter().find(|b| b.id == block_id) {
            let updated_content = Self::replace_line_range(
                &content,
                block_to_edit.start_line,
                block_to_edit.end_line,
                new_content);
            fs::write(&sanitized_path.as_path(), &updated_content).map_err(|e| ProjectError::Io(e.to_string()))?;
            let _ = crate::history::record_change(
                &self.root,
                rel_path,
                &content,
                &updated_content,
                owner,
                true,
                crate::history::ChangeSource::McpEdit,
            );
            Ok(parse_blocks(&updated_content))
        } else {
            Err(ProjectError::BlockNotFound(block_id.to_string()))
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Lista todos os arquivos do projeto (caminhos relativos com `/`), ignorando diretórios internos/build.
    pub fn list_files(&self) -> Result<Vec<String>, ProjectError> {
        let mut files = Vec::new();
        collect_files(&self.root, &self.root, &mut files)?;
        files.sort();
        Ok(files)
    }

    /// Lê um arquivo de texto (`.tex`, `.bib`, `.sty`, etc.) validando o sandbox.
    pub fn read_text_file(&self, rel_path: &str) -> Result<String, ProjectError> {
        let path = self.resolve_safe_path(rel_path)?;
        fs::read_to_string(&path).map_err(|e| ProjectError::Io(e.to_string()))
    }

    /// Lê um arquivo binário (ex.: imagens PNG/JPG/SVG) validando o sandbox.
    pub fn read_binary_file(&self, rel_path: &str) -> Result<Vec<u8>, ProjectError> {
        let path = self.resolve_safe_path(rel_path)?;
        fs::read(&path).map_err(|e| ProjectError::Io(e.to_string()))
    }

    /// Compila `main_tex_rel` com o motor escolhido, gravando artefatos em `.localtex-build`.
    pub fn compile(
        &self,
        main_tex_rel: &str,
        compiler: CompilerKind,
        timeout: Duration,
    ) -> Result<CompileOutput, ProjectError> {
        self.compile_with_tectonic_bin(main_tex_rel, compiler, timeout, None)
    }

    /// Compila `main_tex_rel` permitindo informar o caminho explícito do binário sidecar `tectonic`.
    pub fn compile_with_tectonic_bin(
        &self,
        main_tex_rel: &str,
        compiler: CompilerKind,
        timeout: Duration,
        tectonic_bin: Option<&Path>,
    ) -> Result<CompileOutput, ProjectError> {
        let main_tex = self.resolve_safe_path(main_tex_rel)?;
        let out_dir = self.root.join(".localtex-build");
        fs::create_dir_all(&out_dir).map_err(|e| ProjectError::Io(e.to_string()))?;

        let output = match compiler {
            CompilerKind::Tectonic => {
                let engine = match tectonic_bin {
                    Some(bin) => TectonicCompiler::with_binary(bin.to_path_buf()),
                    None => TectonicCompiler::default(),
                };
                engine.compile(&main_tex, &out_dir, timeout)?
            }
            CompilerKind::Latexmk => LatexmkCompiler.compile(&main_tex, &out_dir, timeout)?,
        };
        Ok(output)
    }

    /// Lista pastas e arquivos do projeto (caminhos relativos com `/`), útil para árvores na UI.
    /// Em cada nível, pastas aparecem antes dos arquivos em ordem alfabética.
    pub fn list_entries(&self) -> Result<Vec<ProjectEntryNode>, ProjectError> {
        let mut nodes = Vec::new();
        collect_entries(&self.root, &self.root, &mut nodes)?;
        Ok(nodes)
    }

    /// Cria uma pasta (e ancestrais necessários) dentro do sandbox do projeto.
    pub fn create_folder(&self, rel_path: &str) -> Result<String, ProjectError> {
        let normalized = normalize_rel_input(rel_path)?;
        let full = self.resolve_safe_path(&normalized)?;
        fs::create_dir_all(&full).map_err(|e| ProjectError::Io(e.to_string()))?;
        Ok(normalized)
    }

    /// Cria um novo arquivo de texto dentro do sandbox do projeto (sem sobrescrever se já existir).
    pub fn create_file(&self, rel_path: &str, initial_content: &str) -> Result<String, ProjectError> {
        let normalized = normalize_rel_input(rel_path)?;
        let full = self.resolve_safe_path(&normalized)?;
        if full.exists() {
            return Err(ProjectError::Io(format!("Arquivo já existe: {normalized}")));
        }
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).map_err(|e| ProjectError::Io(e.to_string()))?;
        }
        fs::write(&full, initial_content).map_err(|e| ProjectError::Io(e.to_string()))?;
        Ok(normalized)
    }

    /// Copia um arquivo externo (ex.: imagem PNG/JPG/SVG) para dentro do projeto no caminho `dest_rel_path`.
    pub fn import_file(&self, source_abs: &Path, dest_rel_path: &str) -> Result<String, ProjectError> {
        let normalized = normalize_rel_input(dest_rel_path)?;
        let full_dest = self.resolve_safe_path(&normalized)?;
        if let Some(parent) = full_dest.parent() {
            fs::create_dir_all(parent).map_err(|e| ProjectError::Io(e.to_string()))?;
        }
        fs::copy(source_abs, &full_dest).map_err(|e| ProjectError::Io(e.to_string()))?;
        Ok(normalized)
    }

    /// Remove um arquivo ou pasta dentro do sandbox do projeto, impedindo exclusão se houver lock ativo.
    pub fn delete_entry(&mut self, rel_path: &str) -> Result<(), ProjectError> {
        let normalized = normalize_rel_input(rel_path)?;
        let full = self.resolve_safe_path(&normalized)?;
        if full == self.root {
            return Err(ProjectError::PathOutsideProject(rel_path.to_string()));
        }

        let dir_prefix = format!("{normalized}/");
        for (target, owner) in self.locks.active_locks(Instant::now()) {
            let locked_path = match target {
                LockTarget::TexBlock { file_path, .. } => file_path,
                LockTarget::File { file_path } => file_path,
            };
            if locked_path == normalized || locked_path.starts_with(&dir_prefix) {
                return Err(ProjectError::Lock(LockError::AlreadyLocked { owner }));
            }
        }

        if full.is_dir() {
            fs::remove_dir_all(&full).map_err(|e| ProjectError::Io(e.to_string()))?;
        } else if full.exists() {
            fs::remove_file(&full).map_err(|e| ProjectError::Io(e.to_string()))?;
        } else {
            return Err(ProjectError::Io(format!("Caminho não encontrado: {normalized}")));
        }
        Ok(())
    }

    /// Move um arquivo ou pasta para dentro de `dest_dir_rel` (ou `""` para a raiz do projeto),
    /// impedindo sobrescritas, ciclos e movimentação de itens com lock ativo.
    pub fn move_entry(
        &mut self,
        from_rel: &str,
        dest_dir_rel: &str,
    ) -> Result<String, ProjectError> {
        let from_norm = normalize_rel_input(from_rel)?;
        let src_full = self.resolve_safe_path(&from_norm)?;
        if src_full == self.root {
            return Err(ProjectError::PathOutsideProject(from_rel.to_string()));
        }
        if !src_full.exists() {
            return Err(ProjectError::Io(format!("Caminho não encontrado: {from_norm}")));
        }

        let dest_dir_trimmed = dest_dir_rel.trim().replace('\\', "/");
        let dest_dir_clean = dest_dir_trimmed.trim_matches('/');
        let (dest_dir_norm, dest_dir_full) = if dest_dir_clean.is_empty() {
            (String::new(), self.root.clone())
        } else {
            let norm = normalize_rel_input(dest_dir_clean)?;
            let full = self.resolve_safe_path(&norm)?;
            (norm, full)
        };

        if !dest_dir_full.is_dir() {
            return Err(ProjectError::Io(format!(
                "Pasta de destino não encontrada: {}",
                if dest_dir_norm.is_empty() { "/" } else { &dest_dir_norm }
            )));
        }

        let file_name = src_full
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .ok_or_else(|| ProjectError::Io("Nome de arquivo inválido".into()))?;

        let dest_rel = if dest_dir_norm.is_empty() {
            file_name
        } else {
            format!("{dest_dir_norm}/{file_name}")
        };

        if dest_rel == from_norm {
            return Ok(dest_rel);
        }

        if src_full.is_dir() {
            let self_prefix = format!("{from_norm}/");
            if dest_dir_norm == from_norm || dest_dir_norm.starts_with(&self_prefix) {
                return Err(ProjectError::Io(
                    "Não é possível mover uma pasta para dentro de si mesma.".into(),
                ));
            }
        }

        let dir_prefix = format!("{from_norm}/");
        for (target, owner) in self.locks.active_locks(Instant::now()) {
            let locked_path = match target {
                LockTarget::TexBlock { file_path, .. } => file_path,
                LockTarget::File { file_path } => file_path,
            };
            if locked_path == from_norm || locked_path.starts_with(&dir_prefix) {
                return Err(ProjectError::Lock(LockError::AlreadyLocked { owner }));
            }
        }

        let dest_full = self.resolve_safe_path(&dest_rel)?;
        if dest_full.exists() {
            return Err(ProjectError::Io(format!(
                "Já existe um item em '{dest_rel}'."
            )));
        }

        fs::rename(&src_full, &dest_full).map_err(|e| ProjectError::Io(e.to_string()))?;
        Ok(dest_rel)
    }
}

fn normalize_rel_input(rel_path: &str) -> Result<String, ProjectError> {
    let trimmed = rel_path.trim().replace('\\', "/");
    let cleaned = trimmed.trim_matches('/');
    if cleaned.is_empty() {
        return Err(ProjectError::Io("Caminho vazio".into()));
    }
    Ok(cleaned.to_string())
}

/// Nó da árvore de arquivos do projeto (pasta ou arquivo).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ProjectEntryNode {
    pub path: String,
    pub is_dir: bool,
}

fn collect_entries(
    root: &Path,
    dir: &Path,
    out: &mut Vec<ProjectEntryNode>,
) -> Result<(), ProjectError> {
    let entries = fs::read_dir(dir).map_err(|e| ProjectError::Io(e.to_string()))?;
    let mut level: Vec<(bool, String, PathBuf)> = Vec::new();

    for entry in entries {
        let entry = entry.map_err(|e| ProjectError::Io(e.to_string()))?;
        let path = entry.path();
        let name_str = entry.file_name().to_string_lossy().into_owned();

        if path.is_dir() {
            if matches!(
                name_str.as_str(),
                ".git" | "target" | "node_modules" | ".localtex-build"
            ) {
                continue;
            }
            level.push((true, name_str.to_lowercase(), path));
        } else if path.is_file() {
            if name_str == crate::history::HISTORY_FILE_NAME {
                continue;
            }
            level.push((false, name_str.to_lowercase(), path));
        }
    }

    level.sort_by(|a, b| (!a.0).cmp(&(!b.0)).then_with(|| a.1.cmp(&b.1)));

    for (is_dir, _, path) in level {
        if let Ok(rel) = path.strip_prefix(root) {
            out.push(ProjectEntryNode {
                path: rel.to_string_lossy().replace('\\', "/"),
                is_dir,
            });
        }
        if is_dir {
            collect_entries(root, &path, out)?;
        }
    }
    Ok(())
}

fn collect_files(root: &Path, dir: &Path, out: &mut Vec<String>) -> Result<(), ProjectError> {
    let entries = fs::read_dir(dir).map_err(|e| ProjectError::Io(e.to_string()))?;
    for entry in entries {
        let entry = entry.map_err(|e| ProjectError::Io(e.to_string()))?;
        let path = entry.path();
        let name = entry.file_name();
        let name_str = name.to_string_lossy();

        if path.is_dir() {
            if matches!(
                name_str.as_ref(),
                ".git" | "target" | "node_modules" | ".localtex-build"
            ) {
                continue;
            }
            collect_files(root, &path, out)?;
        } else if path.is_file() {
            if name_str == crate::history::HISTORY_FILE_NAME {
                continue;
            }
            if let Ok(rel) = path.strip_prefix(root) {
                let normalized = rel.to_string_lossy().replace('\\', "/");
                out.push(normalized);
            }
        }
    }
    Ok(())
}

/// Metadados públicos de um projeto cadastrado no LocalTeX (usado pela UI e pelo MCP).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub root: String,
    pub compiler: CompilerKind,
}

pub struct ProjectEntry {
    pub id: String,
    pub name: String,
    pub project: Project,
    pub compiler: CompilerKind,
}

/// Estado compartilhado em memória entre a UI (Tauri v2) e o servidor MCP (`localtex-mcp`).
#[derive(Default)]
pub struct Workspace {
    projects: BTreeMap<String, ProjectEntry>,
    tectonic_binary: Option<PathBuf>,
}

impl Workspace {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_tectonic_binary(&mut self, path: PathBuf) {
        self.tectonic_binary = Some(path);
    }

    pub fn tectonic_binary(&self) -> Option<&Path> {
        self.tectonic_binary.as_deref()
    }

    pub fn register_project(
        &mut self,
        id: impl Into<String>,
        name: impl Into<String>,
        root: PathBuf,
        compiler: CompilerKind,
    ) -> ProjectSummary {
        let id = id.into();
        let name = name.into();
        let root_str = root.to_string_lossy().into_owned();
        let entry = ProjectEntry {
            id: id.clone(),
            name: name.clone(),
            project: Project::new(root),
            compiler,
        };
        self.projects.insert(id.clone(), entry);
        ProjectSummary {
            id,
            name,
            root: root_str,
            compiler,
        }
    }

    pub fn list_projects(&self) -> Vec<ProjectSummary> {
        self.projects
            .values()
            .map(|entry| ProjectSummary {
                id: entry.id.clone(),
                name: entry.name.clone(),
                root: entry.project.root().to_string_lossy().into_owned(),
                compiler: entry.compiler,
            })
            .collect()
    }

    pub fn get(&self, project_id: &str) -> Result<&ProjectEntry, ProjectError> {
        self.projects
            .get(project_id)
            .ok_or_else(|| ProjectError::ProjectNotFound(project_id.to_string()))
    }

    pub fn get_mut(&mut self, project_id: &str) -> Result<&mut ProjectEntry, ProjectError> {
        self.projects
            .get_mut(project_id)
            .ok_or_else(|| ProjectError::ProjectNotFound(project_id.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    fn create_temp_project(files: &[(&str, &str)]) -> (PathBuf, Project) {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("localtex_test_{nanos}_{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        for (rel, content) in files {
            let full = dir.join(rel);
            if let Some(parent) = full.parent() {
                fs::create_dir_all(parent).unwrap();
            }
            fs::write(full, content).unwrap();
        }
        let project = Project::new(dir.clone());
        (dir, project)
    }

    #[test]
    fn read_tex_blocks_reads_file_and_blocks_path_traversal() {
        let (dir, project) = create_temp_project(&[("main.tex", "Intro.\n\nDesenvolvimento.")]);

        let blocks = project.read_tex_blocks("main.tex").unwrap();
        assert_eq!(blocks.len(), 2);
        assert_eq!(blocks[0].content, "Intro.");
        assert_eq!(blocks[1].content, "Desenvolvimento.");

        let err = project.read_tex_blocks("../fora.tex").unwrap_err();
        assert!(matches!(err, ProjectError::PathOutsideProject(_)));

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn edit_tex_block_requires_valid_lock_and_persists_to_disk() {
        let (dir, mut project) =
            create_temp_project(&[("main.tex", "Parágrafo 1.\n\nParágrafo 2.\n\nParágrafo 3.")]);
        let t0 = Instant::now();

        let blocks = project.read_tex_blocks("main.tex").unwrap();
        let target_id = blocks[1].id.clone();

        // Sem lock -> deve falhar sem alterar o arquivo
        let err = project
            .edit_tex_block("main.tex", &target_id, "Editado.", "agent-a", t0)
            .unwrap_err();
        assert_eq!(err, ProjectError::Lock(LockError::NotLocked));

        // Com lock -> deve editar apenas o parágrafo 2 e persistir no disco
        let target = LockTarget::TexBlock {
            file_path: "main.tex".into(),
            block_id: target_id.clone(),
        };
        project.locks.acquire(target, "agent-a", t0).unwrap();

        let updated = project
            .edit_tex_block(
                "main.tex",
                &target_id,
                "Parágrafo 2 revisado pelo agente.",
                "agent-a",
                t0 + Duration::from_secs(30),
            )
            .unwrap();

        assert_eq!(updated.len(), 3);
        assert_eq!(updated[0].content, "Parágrafo 1.");
        assert_eq!(updated[1].content, "Parágrafo 2 revisado pelo agente.");
        assert_eq!(updated[2].content, "Parágrafo 3.");

        // Confirma que foi realmente salvo no disco
        let reread = project.read_tex_blocks("main.tex").unwrap();
        assert_eq!(reread[1].content, "Parágrafo 2 revisado pelo agente.");

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn move_entry_moves_files_and_folders_and_enforces_guards() {
        let (dir, mut project) = create_temp_project(&[
            ("main.tex", "hello"),
            ("sections/intro.tex", "intro"),
            ("archive/old.txt", "old"),
        ]);

        // Mover arquivo para dentro de pasta
        let moved = project.move_entry("main.tex", "sections").unwrap();
        assert_eq!(moved, "sections/main.tex");
        assert!(dir.join("sections/main.tex").is_file());
        assert!(!dir.join("main.tex").exists());

        // Mover de volta para a raiz
        let back = project.move_entry("sections/main.tex", "").unwrap();
        assert_eq!(back, "main.tex");
        assert!(dir.join("main.tex").is_file());

        // Mover pasta para dentro de outra pasta
        let moved_dir = project.move_entry("sections", "archive").unwrap();
        assert_eq!(moved_dir, "archive/sections");
        assert!(dir.join("archive/sections/intro.tex").is_file());

        // Impede mover pasta para dentro de si mesma
        let cycle_err = project.move_entry("archive", "archive/sections").unwrap_err();
        assert!(matches!(cycle_err, ProjectError::Io(_)));

        // Impede mover arquivo com lock ativo
        let t0 = Instant::now();
        project
            .locks
            .acquire(LockTarget::File { file_path: "main.tex".into() }, "agent-a", t0)
            .unwrap();
        let lock_err = project.move_entry("main.tex", "archive").unwrap_err();
        assert_eq!(
            lock_err,
            ProjectError::Lock(LockError::AlreadyLocked {
                owner: "agent-a".into()
            })
        );

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn list_entries_shows_folders_before_files_at_each_level() {
        let (dir, project) = create_temp_project(&[
            ("a_file.tex", "a"),
            ("z_folder/sub/deep.tex", "d"),
            ("z_folder/b_file.tex", "b"),
            ("b_folder/c.tex", "c"),
        ]);

        let entries = project.list_entries().unwrap();
        let paths: Vec<(&str, bool)> = entries
            .iter()
            .map(|e| (e.path.as_str(), e.is_dir))
            .collect();

        assert_eq!(
            paths,
            vec![
                ("b_folder", true),
                ("b_folder/c.tex", false),
                ("z_folder", true),
                ("z_folder/sub", true),
                ("z_folder/sub/deep.tex", false),
                ("z_folder/b_file.tex", false),
                ("a_file.tex", false),
            ]
        );

        let _ = fs::remove_dir_all(dir);
    }
}
