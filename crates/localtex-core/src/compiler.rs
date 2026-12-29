//! Abstração de compiladores LaTeX (`Tectonic` e `latexmk`) e parser estruturado de logs.
//!
//! Segurança por padrão:
//! - Nunca habilita `--shell-escape`.
//! - Executa com timeout configurável para evitar loops infinitos em macros LaTeX.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use serde::{Deserialize, Serialize};

/// Timeout padrão para uma compilação LaTeX (3 minutos para acomodar download inicial de pacotes do Tectonic).
pub const DEFAULT_COMPILE_TIMEOUT: Duration = Duration::from_secs(180);

/// Motores de compilação suportados no v1.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CompilerKind {
    Tectonic,
    Latexmk,
}

/// Severidade de um diagnóstico extraído do log de compilação.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticSeverity {
    Error,
    Warning,
}

/// Diagnóstico estruturado extraído da saída do compilador (usado pelo MCP e pela UI).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Diagnostic {
    pub file: Option<String>,
    pub line: Option<usize>,
    pub severity: DiagnosticSeverity,
    pub message: String,
}

/// Resultado de uma tentativa de compilação.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CompileOutput {
    pub success: bool,
    pub pdf_path: Option<PathBuf>,
    pub diagnostics: Vec<Diagnostic>,
    pub raw_log: String,
}

/// Erros de infraestrutura ao invocar o compilador.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CompileError {
    BinaryNotFound(String),
    Timeout(Duration),
    Io(String),
}

/// Interface comum para todos os motores LaTeX do LocalTeX.
pub trait LatexCompiler: Send + Sync {
    fn kind(&self) -> CompilerKind;

    /// Monta o `Command` pronto para compilar `main_tex` gravando artefatos em `out_dir`.
    fn build_command(&self, main_tex: &Path, out_dir: &Path) -> Command;

    /// Executa a compilação com timeout e retorna saída estruturada + diagnósticos.
    fn compile(
        &self,
        main_tex: &Path,
        out_dir: &Path,
        timeout: Duration,
    ) -> Result<CompileOutput, CompileError> {
        let mut cmd = self.build_command(main_tex, out_dir);
        apply_platform_env(&mut cmd);
        cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

        let (success, raw_log) = run_command_with_timeout(cmd, timeout)?;
        let diagnostics = parse_latex_log(&raw_log);

        let pdf_path = if success {
            main_tex
                .file_stem()
                .map(|stem| out_dir.join(format!("{}.pdf", stem.to_string_lossy())))
                .filter(|p| p.exists())
        } else {
            None
        };

        Ok(CompileOutput {
            success,
            pdf_path,
            diagnostics,
            raw_log,
        })
    }
}

/// Compilador baseado em `tectonic` (binário em Rust que baixa pacotes sob demanda).
/// Quando `binary_path` é `Some(...)`, executa o sidecar embutido no app desktop;
/// caso contrário, procura `tectonic` no `PATH`.
#[derive(Debug, Default, Clone)]
pub struct TectonicCompiler {
    pub binary_path: Option<PathBuf>,
}

impl TectonicCompiler {
    pub fn with_binary(path: PathBuf) -> Self {
        Self {
            binary_path: Some(path),
        }
    }
}

impl LatexCompiler for TectonicCompiler {
    fn kind(&self) -> CompilerKind {
        CompilerKind::Tectonic
    }

    /// Monta `tectonic -X compile --synctex --outdir <out_dir> <main_tex>` sem `--shell-escape`.
    fn build_command(&self, main_tex: &Path, out_dir: &Path) -> Command {
        let mut cmd = match &self.binary_path {
            Some(path) => Command::new(path),
            None => Command::new("tectonic"),
        };
        cmd.arg("-X")
            .arg("compile")
            .arg("--synctex")
            .arg("--outdir")
            .arg(out_dir)
            .arg(main_tex);
        cmd
    }
}

/// Compilador baseado em `latexmk` (TeX Live / MiKTeX).
#[derive(Debug, Default, Clone)]
pub struct LatexmkCompiler;

impl LatexCompiler for LatexmkCompiler {
    fn kind(&self) -> CompilerKind {
        CompilerKind::Latexmk
    }

    fn build_command(&self, main_tex: &Path, out_dir: &Path) -> Command {
        let mut cmd = Command::new("latexmk");
        if let Some(parent) = main_tex.parent() {
            if !parent.as_os_str().is_empty() {
                cmd.current_dir(parent);
            }
        }
        cmd.arg("-pdf")
            .arg("-synctex=1")
            .arg("-interaction=nonstopmode")
            .arg("-file-line-error")
            .arg("-no-shell-escape")
            .arg(format!("-outdir={}", out_dir.display()))
            .arg(main_tex);
        cmd
    }
}

/// Helper pronto: se uma linha de warning terminar com `"on input line N."` (ou `"on input line N"`),
/// extrai `Some(N)`.
pub fn extract_input_line(line: &str) -> Option<usize> {
    let marker = "on input line ";
    let idx = line.find(marker)? + marker.len();
    let rest = &line[idx..];
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<usize>().ok()
}

/// Helper pronto: se a linha seguir o formato `-file-line-error` (ex.: `./main.tex:12: Undefined control sequence.`),
/// retorna `Some((arquivo, linha, mensagem))`.
pub fn extract_file_line_error(line: &str) -> Option<(String, usize, String)> {
    let trimmed = line.trim();
    // Ignora caminhos de drive Windows sem linha ou linhas de log comuns
    let mut parts = trimmed.splitn(3, ':');
    let file = parts.next()?.trim();
    let line_str = parts.next()?.trim();
    let msg = parts.next()?.trim();

    if file.is_empty() || msg.is_empty() {
        return None;
    }
    // Garante que parece um arquivo TeX/Bib/Sty e que o meio é um número de linha válido
    let has_tex_ext = file.ends_with(".tex") || file.ends_with(".bib") || file.ends_with(".sty");
    if !has_tex_ext {
        return None;
    }
    let line_num = line_str.parse::<usize>().ok()?;
    Some((file.to_string(), line_num, msg.to_string()))
}

/// Missão 5 (slot 2): extrai diagnósticos estruturados (`Error` e `Warning`) de um log LaTeX.
///
/// Regras:
/// 1. Linha no formato `arquivo.tex:12: mensagem` (use `extract_file_line_error`):
///    -> `DiagnosticSeverity::Error`, `file: Some(arquivo)`, `line: Some(12)`, `message: mensagem`.
/// 2. Linha começando com `"! "` (ex.: `"! Emergency stop."`):
///    -> `DiagnosticSeverity::Error`, `file: None`, `line: None`, `message` sem o prefixo `"! "` (trimmed).
/// 3. Linha contendo `"LaTeX Warning:"` ou (`"Package "` e `" Warning:"`):
///    -> `DiagnosticSeverity::Warning`, `file: None`, `line: extract_input_line(line)`,
///       `message`: texto completo da linha (trimmed).
/// 4. Demais linhas de ruído (banners, caminhos de fontes, linhas vazias) são ignoradas.
pub fn parse_latex_log(log: &str) -> Vec<Diagnostic> {
    let mut diagnostics = Vec::new();

    for line in log.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }

        if let Some((file, line_num, message)) = extract_file_line_error(trimmed) {
            diagnostics.push(Diagnostic {
                file: Some(file),
                line: Some(line_num),
                severity: DiagnosticSeverity::Error,
                message,
            });
        } else if let Some(msg) = trimmed.strip_prefix("! ") {
            diagnostics.push(Diagnostic {
                file: None,
                line: None,
                severity: DiagnosticSeverity::Error,
                message: msg.trim().to_string(),
            });
        } else if trimmed.contains("LaTeX Warning:")
            || (trimmed.contains("Package ") && trimmed.contains(" Warning:"))
        {
            diagnostics.push(Diagnostic {
                file: None,
                line: extract_input_line(trimmed),
                severity: DiagnosticSeverity::Warning,
                message: trimmed.to_string(),
            });
        }
    }

    diagnostics
}

/// Garante que apps GUI (especialmente no macOS, onde o Finder não herda o PATH do shell)
/// encontrem ferramentas instaladas via Homebrew (`/opt/homebrew/bin`, `/usr/local/bin`),
/// MacTeX (`/Library/TeX/texbin`) ou ao lado do próprio binário sidecar (ex.: `biber`).
///
/// O diretório do próprio binário sidecar tem prioridade máxima (inserido no início do PATH)
/// para que o `biber` embutido na versão compatível com o Tectonic sempre vença qualquer
/// outra versão instalada globalmente no sistema.
fn apply_platform_env(cmd: &mut Command) {
    let mut paths: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();

    if let Some(parent) = Path::new(cmd.get_program()).parent() {
        if !parent.as_os_str().is_empty() {
            let parent_buf = parent.to_path_buf();
            paths.retain(|existing| existing != &parent_buf);
            paths.insert(0, parent_buf);
        }
    }

    #[cfg(target_os = "macos")]
    {
        let mut extra_dirs = vec![
            PathBuf::from("/opt/homebrew/bin"),
            PathBuf::from("/usr/local/bin"),
            PathBuf::from("/Library/TeX/texbin"),
        ];
        if let Some(home) = std::env::var_os("HOME") {
            extra_dirs.push(PathBuf::from(home).join(".cargo").join("bin"));
        }
        for dir in extra_dirs {
            if !paths.iter().any(|existing| existing == &dir) {
                paths.push(dir);
            }
        }
    }

    if let Ok(joined) = std::env::join_paths(paths) {
        cmd.env("PATH", joined);
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// Helper pronto: executa um `Command` respeitando `timeout` e drena stdout/stderr
/// concorrentemente para evitar deadlock de buffer de pipe (4 KB no Windows).
fn run_command_with_timeout(mut cmd: Command, timeout: Duration) -> Result<(bool, String), CompileError> {
    let mut child = cmd.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            CompileError::BinaryNotFound(e.to_string())
        } else {
            CompileError::Io(e.to_string())
        }
    })?;

    let stdout_handle = child.stdout.take().map(|mut pipe| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = pipe.read_to_end(&mut buf);
            buf
        })
    });

    let stderr_handle = child.stderr.take().map(|mut pipe| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = pipe.read_to_end(&mut buf);
            buf
        })
    });

    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if start.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(CompileError::Timeout(timeout));
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(e) => return Err(CompileError::Io(e.to_string())),
        }
    };

    let stdout_bytes = stdout_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let stderr_bytes = stderr_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();

    let mut combined = String::from_utf8_lossy(&stdout_bytes).into_owned();
    let stderr = String::from_utf8_lossy(&stderr_bytes);
    if !stderr.is_empty() {
        if !combined.is_empty() {
            combined.push('\n');
        }
        combined.push_str(&stderr);
    }

    Ok((status.success(), combined))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn command_args(cmd: &Command) -> Vec<String> {
        cmd.get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect()
    }

    #[test]
    fn tectonic_command_disables_shell_escape_and_sets_outdir() {
        let compiler = TectonicCompiler::default();
        let cmd = compiler.build_command(Path::new("main.tex"), Path::new("build"));
        let args = command_args(&cmd);

        assert_eq!(cmd.get_program().to_string_lossy(), "tectonic");
        assert!(args.contains(&"--outdir".to_string()));
        assert!(args.contains(&"build".to_string()));
        assert!(args.contains(&"main.tex".to_string()));
        assert!(!args.iter().any(|a| a.contains("shell-escape")));
    }

    #[test]
    fn tectonic_command_uses_custom_sidecar_binary_when_configured() {
        let compiler = TectonicCompiler::with_binary(PathBuf::from("binaries/tectonic.exe"));
        let cmd = compiler.build_command(Path::new("main.tex"), Path::new("build"));
        assert_eq!(cmd.get_program().to_string_lossy(), "binaries/tectonic.exe");
    }

    #[test]
    fn latexmk_command_uses_safe_flags_and_sets_outdir() {
        let compiler = LatexmkCompiler;
        let cmd = compiler.build_command(Path::new("main.tex"), Path::new("build"));
        let args = command_args(&cmd);

        assert_eq!(cmd.get_program().to_string_lossy(), "latexmk");
        assert!(args.contains(&"-pdf".to_string()));
        assert!(args.contains(&"-interaction=nonstopmode".to_string()));
        assert!(args.contains(&"-file-line-error".to_string()));
        assert!(args.contains(&"-no-shell-escape".to_string()));
        assert!(
            args.contains(&"-outdir=build".to_string())
                || args.windows(2).any(|w| w[0] == "-outdir" && w[1] == "build"),
            "esperava -outdir=build ou -outdir build, recebeu: {args:?}"
        );
        assert!(args.contains(&"main.tex".to_string()));
    }

    #[test]
    fn parse_log_extracts_file_line_errors() {
        let log = "\
This is pdfTeX, Version 3.141592653
./main.tex:12: Undefined control sequence.
./chapters/intro.tex:45: Missing $ inserted.
";
        let diags = parse_latex_log(log);

        assert_eq!(diags.len(), 2);
        assert_eq!(
            diags[0],
            Diagnostic {
                file: Some("./main.tex".into()),
                line: Some(12),
                severity: DiagnosticSeverity::Error,
                message: "Undefined control sequence.".into(),
            }
        );
        assert_eq!(
            diags[1],
            Diagnostic {
                file: Some("./chapters/intro.tex".into()),
                line: Some(45),
                severity: DiagnosticSeverity::Error,
                message: "Missing $ inserted.".into(),
            }
        );
    }

    #[test]
    fn parse_log_extracts_bang_errors() {
        let log = "\
! Emergency stop.
! LaTeX Error: File `foo.sty' not found.
";
        let diags = parse_latex_log(log);

        assert_eq!(diags.len(), 2);
        assert_eq!(diags[0].severity, DiagnosticSeverity::Error);
        assert_eq!(diags[0].file, None);
        assert_eq!(diags[0].line, None);
        assert_eq!(diags[0].message, "Emergency stop.");
        assert_eq!(diags[1].message, "LaTeX Error: File `foo.sty' not found.");
    }

    #[test]
    fn parse_log_extracts_latex_and_package_warnings_with_line() {
        let log = "\
LaTeX Warning: Reference `fig:arch' on page 1 undefined on input line 42.
Package natbib Warning: Citation `knuth84' on page 2 undefined on input line 88.
LaTeX Warning: There were undefined references.
";
        let diags = parse_latex_log(log);

        assert_eq!(diags.len(), 3);
        assert_eq!(diags[0].severity, DiagnosticSeverity::Warning);
        assert_eq!(diags[0].line, Some(42));
        assert_eq!(diags[1].severity, DiagnosticSeverity::Warning);
        assert_eq!(diags[1].line, Some(88));
        assert_eq!(diags[2].severity, DiagnosticSeverity::Warning);
        assert_eq!(diags[2].line, None);
    }

    #[test]
    fn parse_log_ignores_noise_lines() {
        let log = "\
This is XeTeX, Version 3.141592653
entering extended mode
(main.tex (/usr/share/texlive/article.cls))
[1] (main.aux)
Output written on main.pdf (1 page).
";
        assert!(parse_latex_log(log).is_empty());
    }
}
