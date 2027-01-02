import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  ActiveLockView,
  CompileResultPayload,
  CompilerKind,
  ConflictStrategy,
  GitStatusSummary,
  HistoryEntry,
  ImagePayload,
  ImportPlan,
  ProjectEntryNode,
  ProjectFilePayload,
  ProjectSummary,
  ProjectTemplate,
  ProjectViewState,
  SyncTexPosition,
  UserPreferences,
} from "./types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getMcpUrl(): Promise<string> {
  if (!isTauriRuntime()) return "http://127.0.0.1:43120/mcp (demo)";
  return invoke<string>("get_mcp_url");
}

export async function getStartupWarning(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>("get_startup_warning");
}

export async function getPreferences(): Promise<UserPreferences> {
  if (!isTauriRuntime()) return { theme: "system", language: "pt-BR" };
  return invoke<UserPreferences>("get_preferences");
}

export async function savePreferences(prefs: UserPreferences): Promise<UserPreferences> {
  if (!isTauriRuntime()) return prefs;
  return invoke<UserPreferences>("save_preferences", { prefs });
}

export async function pickProjectFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Selecione a pasta do projeto LaTeX",
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickTemplateFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    directory: false,
    multiple: false,
    title: "Selecione um arquivo .tex ou .zip de template",
    filters: [
      {
        name: "Templates LaTeX",
        extensions: ["tex", "zip"],
      },
    ],
  });
  return typeof selected === "string" ? selected : null;
}

export async function createProjectFromTemplate(
  parentDir: string,
  projectName: string,
  template: ProjectTemplate,
  sourceFile?: string | null
): Promise<ProjectSummary> {
  return invoke<ProjectSummary>("create_project_from_template", {
    parentDir,
    projectName,
    template,
    sourceFile: sourceFile ?? null,
  });
}

export async function listProjects(): Promise<ProjectSummary[]> {
  if (!isTauriRuntime()) return [];
  return invoke<ProjectSummary[]>("list_projects");
}

export async function openProjectFolder(path: string): Promise<ProjectSummary> {
  return invoke<ProjectSummary>("open_project_folder", { path });
}

export async function listProjectFiles(projectId: string): Promise<string[]> {
  return invoke<string[]>("list_project_files", { projectId });
}

export async function listProjectEntries(projectId: string): Promise<ProjectEntryNode[]> {
  return invoke<ProjectEntryNode[]>("list_project_entries", { projectId });
}

export async function createProjectFolder(
  projectId: string,
  relPath: string
): Promise<string> {
  return invoke<string>("create_project_folder", { projectId, relPath });
}

export async function createProjectFile(
  projectId: string,
  relPath: string,
  initialContent = ""
): Promise<string> {
  return invoke<string>("create_project_file", {
    projectId,
    relPath,
    initialContent,
  });
}

export async function deleteProjectEntry(
  projectId: string,
  relPath: string
): Promise<void> {
  return invoke<void>("delete_project_entry", { projectId, relPath });
}

export async function moveProjectEntry(
  projectId: string,
  fromRel: string,
  toDirRel: string
): Promise<string> {
  return invoke<string>("move_project_entry", {
    projectId,
    fromRel,
    toDirRel,
  });
}

export async function pickImageFiles(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  const selected = await open({
    directory: false,
    multiple: true,
    title: "Selecione imagens para adicionar ao projeto",
    filters: [
      {
        name: "Imagens",
        extensions: ["png", "jpg", "jpeg", "svg", "webp", "gif", "pdf"],
      },
    ],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function importProjectFiles(
  projectId: string,
  sourcePaths: string[],
  targetDir?: string
): Promise<string[]> {
  return invoke<string[]>("import_project_files", {
    projectId,
    targetDir: targetDir ?? "",
    sourcePaths,
  });
}

export async function planImportFiles(
  projectId: string,
  sourcePaths: string[],
  targetDir?: string
): Promise<ImportPlan> {
  return invoke<ImportPlan>("plan_import_files", {
    projectId,
    targetDir: targetDir ?? "",
    sourcePaths,
  });
}

export async function executeImportItem(
  projectId: string,
  sourcePath: string,
  destRelPath: string,
  strategy: ConflictStrategy
): Promise<string | null> {
  return invoke<string | null>("execute_import_item", {
    projectId,
    sourcePath,
    destRelPath,
    strategy,
  });
}

export async function readProjectImage(
  projectId: string,
  path: string
): Promise<ImagePayload> {
  return invoke<ImagePayload>("read_project_image", { projectId, path });
}

export async function readProjectFile(
  projectId: string,
  path: string
): Promise<ProjectFilePayload> {
  return invoke<ProjectFilePayload>("read_project_file", { projectId, path });
}

export async function saveProjectFile(
  projectId: string,
  path: string,
  content: string
): Promise<ProjectFilePayload> {
  return invoke<ProjectFilePayload>("save_project_file", {
    projectId,
    path,
    content,
  });
}

export async function getActiveLocks(projectId: string): Promise<ActiveLockView[]> {
  if (!isTauriRuntime()) return [];
  return invoke<ActiveLockView[]>("get_active_locks", { projectId });
}

export async function setProjectCompiler(
  projectId: string,
  compiler: CompilerKind
): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("set_project_compiler", { projectId, compiler });
}

export async function compileProject(
  projectId: string,
  mainTex: string,
  compiler: CompilerKind
): Promise<CompileResultPayload> {
  return invoke<CompileResultPayload>("compile_project", {
    projectId,
    mainTex,
    compiler,
  });
}

export async function getProjectViewState(
  projectId: string
): Promise<ProjectViewState> {
  if (!isTauriRuntime()) {
    return {
      last_file_path: null,
      editor_mode: null,
      selected_folder: null,
      collapsed_folders: [],
      scroll_top: null,
    };
  }
  return invoke<ProjectViewState>("get_project_view_state", { projectId });
}

export async function saveProjectViewState(
  projectId: string,
  viewState: ProjectViewState
): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("save_project_view_state", { projectId, viewState });
}

export async function locateInPdf(
  projectId: string,
  filePath: string,
  line: number,
  mainTex?: string
): Promise<SyncTexPosition | null> {
  if (!isTauriRuntime()) return null;
  return invoke<SyncTexPosition | null>("locate_in_pdf", {
    projectId,
    filePath,
    line,
    mainTex: mainTex ?? null,
  });
}

export async function gitCloneProject(
  url: string,
  destParent: string
): Promise<ProjectSummary> {
  return invoke<ProjectSummary>("git_clone_project", { url, destParent });
}

export async function gitInit(projectId: string): Promise<void> {
  return invoke<void>("git_init", { projectId });
}

export async function gitConnectRemote(
  projectId: string,
  remoteUrl: string,
  userName?: string,
  userEmail?: string
): Promise<void> {
  return invoke<void>("git_connect_remote", {
    projectId,
    remoteUrl,
    userName: userName?.trim() || null,
    userEmail: userEmail?.trim() || null,
  });
}

export async function gitSetIdentity(
  projectId: string,
  userName: string,
  userEmail: string
): Promise<void> {
  return invoke<void>("git_set_identity", { projectId, userName, userEmail });
}

export async function gitStatus(projectId: string): Promise<GitStatusSummary> {
  return invoke<GitStatusSummary>("git_status", { projectId });
}

export async function gitCheckoutBranch(
  projectId: string,
  branch: string
): Promise<void> {
  return invoke<void>("git_checkout_branch", { projectId, branch });
}

export async function gitCreateBranch(
  projectId: string,
  branch: string
): Promise<void> {
  return invoke<void>("git_create_branch", { projectId, branch });
}

export async function gitStage(projectId: string, paths: string[]): Promise<void> {
  return invoke<void>("git_stage", { projectId, paths });
}

export async function gitUnstage(projectId: string, paths: string[]): Promise<void> {
  return invoke<void>("git_unstage", { projectId, paths });
}

export async function gitDiscard(projectId: string, paths: string[]): Promise<void> {
  return invoke<void>("git_discard", { projectId, paths });
}

export async function gitCommit(projectId: string, message: string): Promise<string> {
  return invoke<string>("git_commit", { projectId, message });
}

export async function gitFetch(projectId: string): Promise<string> {
  return invoke<string>("git_fetch", { projectId });
}

export async function gitPull(projectId: string): Promise<string> {
  return invoke<string>("git_pull", { projectId });
}

export async function gitPush(projectId: string): Promise<string> {
  return invoke<string>("git_push", { projectId });
}

export async function watchProject(projectId: string | null): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("watch_project", { projectId });
}

export async function listProjectHistory(
  projectId: string,
  limit = 200
): Promise<HistoryEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<HistoryEntry[]>("list_project_history", { projectId, limit });
}
