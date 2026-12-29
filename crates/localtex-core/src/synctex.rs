//! Parser leve de arquivos `.synctex.gz` / `.synctex` para mapear `(arquivo, linha) -> (página, x, y)`.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};

use flate2::read::GzDecoder;
use serde::Serialize;

const SP_PER_PT: f64 = 65536.0;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SyncTexPosition {
    pub page: usize,
    pub x_pt: f64,
    pub y_pt: f64,
}

/// Procura o arquivo `.synctex.gz` (ou `.synctex`) correspondente em `build_dir`.
pub fn find_synctex_file(build_dir: &Path, preferred_tex_rel: Option<&str>) -> Option<PathBuf> {
    if !build_dir.is_dir() {
        return None;
    }

    if let Some(rel) = preferred_tex_rel {
        if let Some(stem) = Path::new(rel).file_stem().and_then(|s| s.to_str()) {
            for ext in ["synctex.gz", "synctex"] {
                let candidate = build_dir.join(format!("{stem}.{ext}"));
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    let entries = fs::read_dir(build_dir).ok()?;
    let mut fallback_plain: Option<PathBuf> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if name.ends_with(".synctex.gz") {
            return Some(path);
        }
        if name.ends_with(".synctex") && fallback_plain.is_none() {
            fallback_plain = Some(path);
        }
    }
    fallback_plain
}

fn normalize_comparable_path(raw: &str, project_root: &Path) -> String {
    let replaced = raw.trim().replace('\\', "/");
    let stripped = replaced.strip_prefix("./").unwrap_or(&replaced);

    let root_norm = project_root
        .to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_string();

    let candidate_path = Path::new(stripped);
    let rel = if candidate_path.is_absolute() {
        let s_norm = stripped.trim_start_matches("//?/");
        if cfg!(windows) {
            let root_lower = root_norm.trim_start_matches("//?/").to_ascii_lowercase();
            let s_lower = s_norm.to_ascii_lowercase();
            if let Some(rest) = s_lower.strip_prefix(&format!("{root_lower}/")) {
                rest.to_string()
            } else {
                s_norm.to_string()
            }
        } else if let Some(rest) = s_norm.strip_prefix(&format!("{root_norm}/")) {
            rest.to_string()
        } else {
            s_norm.to_string()
        }
    } else {
        stripped.to_string()
    };

    let mut clean = rel.trim_start_matches("./").trim_start_matches('/').to_string();
    // Colapsa segmentos `/./` se existirem (ex.: `sections/./intro.tex`)
    while clean.contains("/./") {
        clean = clean.replace("/./", "/");
    }
    if cfg!(windows) {
        clean.to_ascii_lowercase()
    } else {
        clean
    }
}

fn parse_node_record(line: &str) -> Option<(usize, usize, f64, f64)> {
    let first = line.chars().next()?;
    if !matches!(first, '(' | '[' | 'v' | 'h' | 'x' | 'g' | 'k' | '$') {
        return None;
    }

    let rest = &line[first.len_utf8()..];
    let (head, tail) = rest.split_once(':')?;

    let mut head_parts = head.split(',');
    let tag: usize = head_parts.next()?.trim().parse().ok()?;
    let line_num: usize = head_parts.next()?.trim().parse().ok()?;

    let coords_part = tail.split(':').next()?;
    let mut coord_parts = coords_part.split(',');
    let x_sp: f64 = coord_parts.next()?.trim().parse().ok()?;
    let y_sp: f64 = coord_parts.next()?.trim().parse().ok()?;

    Some((tag, line_num, x_sp / SP_PER_PT, y_sp / SP_PER_PT))
}

/// Resolve a posição `(page, x_pt, y_pt)` no PDF mais próxima de `(file_rel, line)`.
pub fn resolve_pdf_position(
    synctex_path: &Path,
    project_root: &Path,
    file_rel: &str,
    line: usize,
) -> Result<Option<SyncTexPosition>, String> {
    let file = File::open(synctex_path).map_err(|e| format!("Falha ao abrir SyncTeX: {e}"))?;
    let is_gz = synctex_path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("gz"));

    let reader: Box<dyn BufRead> = if is_gz {
        Box::new(BufReader::new(GzDecoder::new(file)))
    } else {
        Box::new(BufReader::new(file))
    };

    let target_norm = normalize_comparable_path(file_rel, project_root);
    let target_filename = Path::new(&target_norm)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_string();

    let mut exact_tags = HashSet::new();
    let mut filename_tags = HashSet::new();
    let mut current_page: usize = 0;

    // (distância de linha, página, x_pt, y_pt)
    let mut best_exact: Option<(usize, usize, f64, f64)> = None;
    let mut best_fallback: Option<(usize, usize, f64, f64)> = None;

    for raw_line in reader.lines() {
        let Ok(l) = raw_line else {
            continue;
        };
        let trimmed = l.trim();
        if trimmed.is_empty() {
            continue;
        }

        if let Some(rest) = trimmed.strip_prefix("Input:") {
            if let Some((id_str, path_str)) = rest.split_once(':') {
                if let Ok(tag_id) = id_str.trim().parse::<usize>() {
                    let norm = normalize_comparable_path(path_str, project_root);
                    if norm == target_norm || norm.ends_with(&format!("/{target_norm}")) {
                        exact_tags.insert(tag_id);
                    } else if !target_filename.is_empty()
                        && Path::new(&norm)
                            .file_name()
                            .and_then(|n| n.to_str())
                            .is_some_and(|n| n == target_filename)
                    {
                        filename_tags.insert(tag_id);
                    }
                }
            }
            continue;
        }

        if let Some(page_str) = trimmed.strip_prefix('{') {
            if let Ok(p) = page_str.trim().parse::<usize>() {
                current_page = p;
            }
            continue;
        }

        if trimmed.starts_with('}') {
            current_page = 0;
            continue;
        }

        if current_page == 0 {
            continue;
        }

        if let Some((tag, rec_line, x_pt, y_pt)) = parse_node_record(trimmed) {
            let dist = rec_line.abs_diff(line);
            if exact_tags.contains(&tag) {
                if best_exact.is_none_or(|(best_d, _, _, _)| dist < best_d) {
                    best_exact = Some((dist, current_page, x_pt, y_pt));
                    if dist == 0 {
                        break;
                    }
                }
            } else if filename_tags.contains(&tag)
                && best_fallback.is_none_or(|(best_d, _, _, _)| dist < best_d)
            {
                best_fallback = Some((dist, current_page, x_pt, y_pt));
            }
        }
    }

    let chosen = best_exact.or(best_fallback);
    Ok(chosen.map(|(_, page, x_pt, y_pt)| SyncTexPosition { page, x_pt, y_pt }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::GzEncoder;
    use flate2::Compression;
    use std::io::Write;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn resolve_pdf_position_parses_gzipped_synctex_and_matches_closest_line() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("localtex_synctex_{nanos}_{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();

        let synctex_content = format!(
            "SyncTeX Version:1\n\
             Input:1:{}/main.tex\n\
             Input:2:./sections/intro.tex\n\
             {{1\n\
             h1,10:4736286,6553600:100000,50000,0\n\
             }}1\n\
             {{2\n\
             h2,24:5242880,13107200:100000,50000,0\n\
             x2,30:5242880,19660800\n\
             }}2\n",
            dir.display()
        );

        let gz_path = dir.join("main.synctex.gz");
        let f = File::create(&gz_path).unwrap();
        let mut encoder = GzEncoder::new(f, Compression::default());
        encoder.write_all(synctex_content.as_bytes()).unwrap();
        encoder.finish().unwrap();

        let pos = resolve_pdf_position(&gz_path, &dir, "sections/intro.tex", 25)
            .unwrap()
            .expect("deveria encontrar posição na página 2");
        assert_eq!(pos.page, 2);
        assert!((pos.x_pt - 80.0).abs() < 0.01);
        assert!((pos.y_pt - 200.0).abs() < 0.01);

        let pos_main = resolve_pdf_position(&gz_path, &dir, "main.tex", 10)
            .unwrap()
            .expect("deveria encontrar main.tex na página 1");
        assert_eq!(pos_main.page, 1);

        let _ = fs::remove_dir_all(dir);
    }
}
