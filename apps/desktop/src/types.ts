export type CompilerKind = "tectonic" | "latexmk";
export type ProjectTemplate = "blank" | "ieee" | "acm" | "sbc" | "from-file";

export interface ProjectSummary {
  id: string;
  name: string;
  root: string;
  compiler: CompilerKind;
}

export interface ProjectEntryNode {
  path: string;
  is_dir: boolean;
}

export interface ImagePayload {
  path: string;
  mime_type: string;
  data_base64: string;
}

export type ConflictStrategy = "overwrite" | "rename" | "skip";

export interface PlannedImportItem {
  source_path: string;
  dest_rel_path: string;
  exists: boolean;
}

export interface ImportPlan {
  items: PlannedImportItem[];
  skipped_disallowed: number;
}

export interface GitFileChange {
  path: string;
  code: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

export interface GitBranchInfo {
  name: string;
  is_current: boolean;
}

export interface GitCommitGraphRow {
  graph: string;
  short_hash: string | null;
  refs: string | null;
  subject: string | null;
  author: string | null;
  relative_date: string | null;
}

export interface GitStatusSummary {
  is_repo: boolean;
  current_branch: string | null;
  remote_url: string | null;
  user_name: string | null;
  user_email: string | null;
  ahead: number;
  behind: number;
  branches: GitBranchInfo[];
  changes: GitFileChange[];
  commits: GitCommitGraphRow[];
}

export interface UserPreferences {
  theme: "system" | "light" | "dark" | "eye-fatigue";
  language: "pt-BR" | "en" | "es";
}

export type BlockKind =
  | { type: "paragraph" }
  | { type: "environment"; name: string };

export interface TexBlock {
  id: string;
  kind: BlockKind;
  start_line: number;
  end_line: number;
  content: string;
}

export interface ActiveLockView {
  file_path: string;
  block_id: string | null;
  owner: string;
}

export interface ProjectFilePayload {
  path: string;
  kind: "tex" | "bib" | "sty" | "text";
  raw_content: string;
  blocks: TexBlock[];
  active_locks: ActiveLockView[];
}

export interface Diagnostic {
  file: string | null;
  line: number | null;
  severity: "error" | "warning";
  message: string;
}

export interface CompileResultPayload {
  success: boolean;
  pdf_base64: string | null;
  diagnostics: Diagnostic[];
  raw_log: string;
}

export interface ProjectViewState {
  last_file_path: string | null;
  editor_mode: "blocks" | "raw" | null;
  selected_folder: string | null;
  collapsed_folders: string[];
  scroll_top: number | null;
}

export interface SyncTexPosition {
  page: number;
  x_pt: number;
  y_pt: number;
}

export type ChangeSource = "user_save" | "mcp_edit";

export interface HistoryDiffHunk {
  start_line: number;
  end_line: number;
  removed: string[];
  added: string[];
}

export interface HistoryEntry {
  id: string;
  timestamp_ms: number;
  file_path: string;
  author: string;
  is_ai: boolean;
  source: ChangeSource;
  start_line: number;
  end_line: number;
  added_count: number;
  removed_count: number;
  hunks: HistoryDiffHunk[];
  truncated: boolean;
}
