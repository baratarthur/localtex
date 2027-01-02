import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  compileProject,
  createProjectFile,
  createProjectFolder,
  createProjectFromTemplate,
  deleteProjectEntry,
  executeImportItem,
  getActiveLocks,
  getMcpUrl,
  getPreferences,
  getProjectViewState,
  getStartupWarning,
  gitCloneProject,
  isTauriRuntime,
  listProjectEntries,
  listProjects,
  locateInPdf,
  moveProjectEntry,
  openProjectFolder,
  pickImageFiles,
  pickProjectFolder,
  planImportFiles,
  readProjectFile,
  readProjectImage,
  savePreferences,
  saveProjectFile,
  saveProjectViewState,
  setProjectCompiler,
  watchProject,
} from "./api";
import { AboutDialog } from "./components/AboutDialog";
import { CloneDialog } from "./components/CloneDialog";
import { ConflictDialog } from "./components/ConflictDialog";
import { DeleteDialog } from "./components/DeleteDialog";
import { DropOverlay } from "./components/DropOverlay";
import { EditorPane, type EditorMode } from "./components/EditorPane";
import { FileSidebar } from "./components/FileSidebar";
import { NewProjectDialog } from "./components/NewProjectDialog";
import { PreferencesDialog } from "./components/PreferencesDialog";
import { PreviewPane } from "./components/PreviewPane";
import { TopBar } from "./components/TopBar";
import { usePaneResize } from "./hooks/usePaneResize";
import { getTranslations } from "./i18n/translations";
import type {
  ActiveLockView,
  CompileResultPayload,
  CompilerKind,
  ConflictStrategy,
  ImagePayload,
  ProjectEntryNode,
  ProjectFilePayload,
  ProjectSummary,
  ProjectTemplate,
  SyncTexPosition,
  UserPreferences,
} from "./types";
import { isImagePath } from "./utils/fileTypes";

export default function App() {
  const [mcpUrl, setMcpUrl] = useState("http://localhost:43120/mcp");

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [entries, setEntries] = useState<ProjectEntryNode[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>("");
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);

  const [fileData, setFileData] = useState<ProjectFilePayload | null>(null);
  const [imageData, setImageData] = useState<ImagePayload | null>(null);
  const [draftContent, setDraftContent] = useState("");
  const [dirty, setDirty] = useState(false);

  const [editorMode, setEditorMode] = useState<EditorMode>("blocks");
  const [compiler, setCompiler] = useState<CompilerKind>("tectonic");
  const [allLocks, setAllLocks] = useState<ActiveLockView[]>([]);

  const [compiling, setCompiling] = useState(false);
  const [compileResult, setCompileResult] = useState<CompileResultPayload | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [, setStatusMsg] = useState("Abra uma pasta local para começar.");

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectError, setNewProjectError] = useState<string | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [preferences, setPreferences] = useState<UserPreferences>({
    theme: "system",
    language: "pt-BR",
  });
  const [focusMode, setFocusMode] = useState(false);
  const [autoCompileEnabled, setAutoCompileEnabled] = useState(true);
  const [externalCreateTrigger, setExternalCreateTrigger] = useState<{
    kind: "file" | "folder";
    seq: number;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ path: string; isDir: boolean } | null>(null);
  const [conflictFilePath, setConflictFilePath] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [initialScrollTop, setInitialScrollTop] = useState<number | null>(null);
  const [pdfSyncTarget, setPdfSyncTarget] = useState<SyncTexPosition | null>(null);
  const [pdfJumpSeq, setPdfJumpSeq] = useState(0);
  const [externalChangePending, setExternalChangePending] = useState(false);
  const [historyRefreshSeq, setHistoryRefreshSeq] = useState(0);

  const viewStateReadyRef = useRef(false);
  const scrollTopRef = useRef<number | null>(null);
  const saveViewTimerRef = useRef<number | null>(null);
  const lastCompiledMainTexRef = useRef<string | null>(null);
  const lastLocatedRef = useRef<{ filePath: string; line: number } | null>(null);
  const sidebarBeforeFocusRef = useRef(true);
  const compilingRef = useRef(false);
  const queuedCompileRef = useRef(false);
  const draftContentRef = useRef(draftContent);
  const dirtyRef = useRef(dirty);
  const editorModeRef = useRef<EditorMode>(editorMode);
  const currentFileLocksCountRef = useRef(0);
  const prevFileLockStateRef = useRef<{ key: string; count: number }>({
    key: "",
    count: 0,
  });
  const blockUndoStackRef = useRef<ProjectFilePayload["blocks"][]>([]);
  const blockRedoStackRef = useRef<ProjectFilePayload["blocks"][]>([]);

  draftContentRef.current = draftContent;
  dirtyRef.current = dirty;
  editorModeRef.current = editorMode;

  const t = useMemo(() => getTranslations(preferences.language), [preferences.language]);
  const conflictResolverRef = useRef<
    ((choice: { strategy: ConflictStrategy; applyToAll: boolean }) => void) | null
  >(null);

  const workspaceGridRef = useRef<HTMLElement | null>(null);
  const {
    sidebarWidth,
    editorRatio,
    isResizing,
    startSidebarResize,
    startEditorResize,
  } = usePaneResize();

  const files = useMemo(
    () => entries.filter((e) => !e.is_dir).map((e) => e.path),
    [entries]
  );

  const refreshEntries = useCallback(async (projectId: string, selectIfEmpty = false) => {
    try {
      const list = await listProjectEntries(projectId);
      setEntries(list);
      if (selectIfEmpty) {
        const onlyFiles = list.filter((e) => !e.is_dir).map((e) => e.path);
        const preferred =
          onlyFiles.find((f) => f === "main.tex") ??
          onlyFiles.find((f) => f.endsWith(".tex")) ??
          onlyFiles[0] ??
          null;
        setActiveFilePath(preferred);
      }
    } catch (err) {
      setStatusMsg(`Erro ao listar arquivos: ${String(err)}`);
    }
  }, []);

  useEffect(() => {
    void getMcpUrl().then(setMcpUrl);
    void getPreferences().then(setPreferences);
    void getStartupWarning().then((warning) => {
      if (warning) setStatusMsg(warning);
    });
    void listProjects().then((list) => {
      setProjects(list);
      const isEmptyWindow =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("empty") === "1";
      if (list.length > 0 && !isEmptyWindow) {
        setActiveProjectId(list[0].id);
        setCompiler(list[0].compiler);
      }
    });
  }, []);

  // Aplica tema (system | light | dark | eye-fatigue) no elemento raiz
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = preferences.theme;
    root.style.colorScheme =
      preferences.theme === "system"
        ? "light dark"
        : preferences.theme === "eye-fatigue"
          ? "light"
          : preferences.theme;
  }, [preferences.theme]);

  async function handleUpdatePreferences(next: UserPreferences) {
    setPreferences(next);
    await savePreferences(next);
  }

  const persistCurrentViewState = useCallback(
    (projectId: string) => {
      if (!viewStateReadyRef.current) return;
      if (saveViewTimerRef.current !== null) {
        window.clearTimeout(saveViewTimerRef.current);
      }
      saveViewTimerRef.current = window.setTimeout(() => {
        void saveProjectViewState(projectId, {
          last_file_path: activeFilePath,
          editor_mode: editorMode,
          selected_folder: selectedFolder || null,
          collapsed_folders: Array.from(collapsedFolders),
          scroll_top: scrollTopRef.current,
        });
      }, 250);
    },
    [activeFilePath, editorMode, selectedFolder, collapsedFolders]
  );

  useEffect(() => {
    if (!activeProjectId) return;
    persistCurrentViewState(activeProjectId);
  }, [activeProjectId, persistCurrentViewState]);

  useEffect(() => {
    if (!activeProjectId) return;
    let cancelled = false;
    viewStateReadyRef.current = false;
    setSelectedFolder("");
    setCollapsedFolders(new Set());
    setInitialScrollTop(null);
    scrollTopRef.current = null;
    setPdfSyncTarget(null);
    setExternalChangePending(false);
    lastLocatedRef.current = null;

    void Promise.all([
      listProjectEntries(activeProjectId),
      getProjectViewState(activeProjectId),
    ])
      .then(([list, saved]) => {
        if (cancelled) return;
        setEntries(list);
        const onlyFiles = list.filter((e) => !e.is_dir).map((e) => e.path);

        if (saved.editor_mode === "blocks" || saved.editor_mode === "raw") {
          setEditorMode(saved.editor_mode);
        } else {
          setEditorMode("blocks");
        }

        if (saved.selected_folder) {
          const dirExists = list.some((e) => e.is_dir && e.path === saved.selected_folder);
          setSelectedFolder(dirExists ? saved.selected_folder : "");
        }

        setCollapsedFolders(new Set(saved.collapsed_folders ?? []));

        const preferred =
          (saved.last_file_path && onlyFiles.includes(saved.last_file_path)
            ? saved.last_file_path
            : null) ??
          onlyFiles.find((f) => f === "main.tex") ??
          onlyFiles.find((f) => f.endsWith(".tex")) ??
          onlyFiles[0] ??
          null;

        setInitialScrollTop(saved.scroll_top ?? null);
        scrollTopRef.current = saved.scroll_top ?? null;
        setActiveFilePath(preferred);
        viewStateReadyRef.current = true;
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusMsg(`Erro ao listar arquivos: ${String(err)}`);
          viewStateReadyRef.current = true;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  useEffect(() => {
    setExternalChangePending(false);
    if (!activeProjectId || !activeFilePath) {
      setFileData(null);
      setImageData(null);
      setDraftContent("");
      setDirty(false);
      return;
    }

    let cancelled = false;
    if (isImagePath(activeFilePath)) {
      setFileData(null);
      setDraftContent("");
      setDirty(false);
      void readProjectImage(activeProjectId, activeFilePath)
        .then((img) => {
          if (cancelled) return;
          setImageData(img);
          setStatusMsg(`Imagem aberta: ${img.path}`);
        })
        .catch((err) => {
          if (!cancelled) setStatusMsg(`Erro ao ler imagem: ${String(err)}`);
        });
    } else {
      setImageData(null);
      void readProjectFile(activeProjectId, activeFilePath)
        .then((payload) => {
          if (cancelled) return;
          setFileData(payload);
          setDraftContent(payload.raw_content);
          setDirty(false);
          setStatusMsg(`Arquivo aberto: ${payload.path}`);
        })
        .catch((err) => {
          if (!cancelled) setStatusMsg(`Erro ao ler arquivo: ${String(err)}`);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, activeFilePath]);

  const syncFromDisk = useCallback(
    async (projectId: string, changedPaths?: string[]) => {
      await refreshEntries(projectId, false);
      setHistoryRefreshSeq((prev) => prev + 1);
      if (!activeFilePath) return;
      const shouldCheckActive =
        !changedPaths ||
        changedPaths.length === 0 ||
        changedPaths.includes(activeFilePath);
      if (!shouldCheckActive) return;

      // No Modo Código, adia o reload do conteúdo enquanto a IA ainda segura locks neste arquivo
      if (editorModeRef.current === "raw" && currentFileLocksCountRef.current > 0) {
        return;
      }

      if (isImagePath(activeFilePath)) {
        try {
          const img = await readProjectImage(projectId, activeFilePath);
          setImageData(img);
        } catch {
          // ignora se a imagem foi removida externamente
        }
        return;
      }

      try {
        const payload = await readProjectFile(projectId, activeFilePath);
        if (payload.raw_content === draftContentRef.current) {
          return;
        }
        if (!dirtyRef.current) {
          setFileData(payload);
          setDraftContent(payload.raw_content);
          setExternalChangePending(false);
        } else {
          setExternalChangePending(true);
        }
      } catch {
        // ignora se o arquivo foi removido ou ainda está sendo escrito externamente
      }
    },
    [activeFilePath, refreshEntries]
  );

  // Ativa o watcher nativo de arquivos no backend Rust para o projeto aberto
  useEffect(() => {
    if (!isTauriRuntime()) return;
    if (!activeProjectId) {
      void watchProject(null);
      return;
    }
    void watchProject(activeProjectId);
    return () => {
      void watchProject(null);
    };
  }, [activeProjectId]);

  // Recebe eventos coalescidos do backend Rust quando arquivos mudam no disco
  useEffect(() => {
    if (!isTauriRuntime() || !activeProjectId) return;
    let unlisten: (() => void) | null = null;
    void listen<{ project_id: string; paths: string[] }>(
      "project-files-changed",
      (event) => {
        if (event.payload.project_id === activeProjectId) {
          void syncFromDisk(activeProjectId, event.payload.paths);
        }
      }
    ).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, [activeProjectId, syncFromDisk]);

  const handleManualRefresh = useCallback(async () => {
    if (!activeProjectId) return;
    await syncFromDisk(activeProjectId);
    setStatusMsg("Arquivos sincronizados com o disco.");
  }, [activeProjectId, syncFromDisk]);

  const handleReloadFromDisk = useCallback(async () => {
    if (!activeProjectId || !activeFilePath || isImagePath(activeFilePath)) return;
    try {
      const payload = await readProjectFile(activeProjectId, activeFilePath);
      setFileData(payload);
      setDraftContent(payload.raw_content);
      setDirty(false);
      setExternalChangePending(false);
      setStatusMsg(`Arquivo recarregado do disco: ${payload.path}`);
    } catch (err) {
      setStatusMsg(`Erro ao recarregar arquivo: ${String(err)}`);
    }
  }, [activeProjectId, activeFilePath]);

  const handleDismissExternalChange = useCallback(() => {
    setExternalChangePending(false);
  }, []);

  // Poll de locks ativos (1.5s) para refletir locks feitos por agentes MCP em tempo real
  useEffect(() => {
    if (!activeProjectId) return;
    const poll = async () => {
      try {
        const locks = await getActiveLocks(activeProjectId);
        setAllLocks(locks);
      } catch {
        // ignora erros transitórios
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1500);
    return () => window.clearInterval(timer);
  }, [activeProjectId]);

  // Converte PDF base64 em Uint8Array e Blob URL para o preview
  useEffect(() => {
    if (!compileResult?.pdf_base64) {
      setPdfUrl(null);
      setPdfBytes(null);
      return;
    }
    const binary = atob(compileResult.pdf_base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    setPdfBytes(bytes);
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [compileResult]);

  const currentFileLocks = useMemo(
    () => allLocks.filter((l) => l.file_path === activeFilePath),
    [allLocks, activeFilePath]
  );

  currentFileLocksCountRef.current = currentFileLocks.length;

  const fileLevelLock = useMemo(
    () => currentFileLocks.find((l) => l.block_id === null) ?? null,
    [currentFileLocks]
  );

  const rawModeAiLocked = Boolean(
    fileData?.kind === "tex" && editorMode === "raw" && currentFileLocks.length > 0
  );
  const saveBlocked = Boolean(fileLevelLock) || rawModeAiLocked;

  // Fast reload assim que todos os locks do arquivo ativo são liberados
  useEffect(() => {
    const key = `${activeProjectId ?? ""}::${activeFilePath ?? ""}`;
    const prev = prevFileLockStateRef.current;
    const count = currentFileLocks.length;
    prevFileLockStateRef.current = { key, count };

    if (prev.key !== key) return;
    if (prev.count > 0 && count === 0 && activeProjectId) {
      void syncFromDisk(activeProjectId, activeFilePath ? [activeFilePath] : undefined);
    }
  }, [activeProjectId, activeFilePath, currentFileLocks.length, syncFromDisk]);

  const lockedBlockOwners = useMemo(() => {
    const map = new Map<string, string>();
    for (const lock of currentFileLocks) {
      if (lock.block_id) map.set(lock.block_id, lock.owner);
    }
    return map;
  }, [currentFileLocks]);

  async function handleOpenFolder() {
    const folder = await pickProjectFolder();
    if (!folder) return;
    try {
      const summary = await openProjectFolder(folder);
      setProjects((prev) => [...prev.filter((p) => p.id !== summary.id), summary]);
      setActiveProjectId(summary.id);
      setCompiler(summary.compiler);
      setStatusMsg(`Projeto carregado: ${summary.name}`);
    } catch (err) {
      setStatusMsg(`Falha ao abrir pasta: ${String(err)}`);
    }
  }

  async function handleCloneRepo(url: string, destParent: string) {
    setCloning(true);
    setCloneError(null);
    setStatusMsg("Clonando repositório do GitHub...");
    try {
      const summary = await gitCloneProject(url, destParent);
      setProjects((prev) => [...prev.filter((p) => p.id !== summary.id), summary]);
      setActiveProjectId(summary.id);
      setCompiler(summary.compiler);
      setCloneOpen(false);
      setStatusMsg(`Repositório clonado e aberto: ${summary.name}`);
    } catch (err) {
      const msg = String(err);
      setCloneError(msg);
      setStatusMsg(`Falha ao clonar: ${msg}`);
    } finally {
      setCloning(false);
    }
  }

  const handleRepoChanged = useCallback(async () => {
    if (!activeProjectId) return;
    await refreshEntries(activeProjectId, false);
    setHistoryRefreshSeq((prev) => prev + 1);
    if (activeFilePath && !isImagePath(activeFilePath)) {
      try {
        const payload = await readProjectFile(activeProjectId, activeFilePath);
        setFileData(payload);
        setDraftContent(payload.raw_content);
        setDirty(false);
      } catch {
        setActiveFilePath(null);
      }
    }
  }, [activeProjectId, activeFilePath, refreshEntries]);

  async function handleCreateFolder(relPath: string) {
    if (!activeProjectId) return;
    try {
      const created = await createProjectFolder(activeProjectId, relPath);
      setSelectedFolder(created);
      setStatusMsg(`Pasta criada: ${created}/`);
      await refreshEntries(activeProjectId, false);
    } catch (err) {
      setStatusMsg(`Erro ao criar pasta: ${String(err)}`);
    }
  }

  async function handleCreateFile(relPath: string) {
    if (!activeProjectId) return;
    try {
      const created = await createProjectFile(activeProjectId, relPath, "");
      setActiveFilePath(created);
      setStatusMsg(`Arquivo criado: ${created}`);
      await refreshEntries(activeProjectId, false);
    } catch (err) {
      setStatusMsg(`Erro ao criar arquivo: ${String(err)}`);
    }
  }

  async function handleConfirmDelete() {
    if (!activeProjectId || !deleteTarget) return;
    const { path, isDir } = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteProjectEntry(activeProjectId, path);
      const prefix = `${path}/`;
      if (activeFilePath === path || (isDir && activeFilePath?.startsWith(prefix))) {
        setActiveFilePath(null);
      }
      if (selectedFolder === path || (isDir && selectedFolder.startsWith(prefix))) {
        setSelectedFolder("");
      }
      await refreshEntries(activeProjectId, false);
      setStatusMsg(`Excluído: ${path}`);
    } catch (err) {
      setStatusMsg(`Erro ao excluir: ${String(err)}`);
    }
  }

  async function handleMoveEntries(
    items: Array<{ path: string; isDir: boolean }>,
    toDirRel: string
  ) {
    if (!activeProjectId || items.length === 0) return;

    const affectsActive = items.some(({ path, isDir }) => {
      const prefix = `${path}/`;
      return activeFilePath === path || (isDir && Boolean(activeFilePath?.startsWith(prefix)));
    });
    if (dirty && affectsActive) {
      setStatusMsg("Salve ou descarte as alterações antes de mover o arquivo aberto.");
      return;
    }

    let nextActiveFile = activeFilePath;
    let nextSelectedFolder = selectedFolder;
    let movedCount = 0;
    let lastMovedPath = "";
    const errors: string[] = [];

    for (const { path: fromRel, isDir } of items) {
      try {
        const nextRel = await moveProjectEntry(activeProjectId, fromRel, toDirRel);
        if (nextRel === fromRel) continue;
        movedCount += 1;
        lastMovedPath = nextRel;

        const prefix = `${fromRel}/`;
        if (nextActiveFile === fromRel) {
          nextActiveFile = nextRel;
        } else if (isDir && nextActiveFile?.startsWith(prefix)) {
          nextActiveFile = `${nextRel}${nextActiveFile.slice(fromRel.length)}`;
        }
        if (nextSelectedFolder === fromRel) {
          nextSelectedFolder = nextRel;
        } else if (isDir && nextSelectedFolder.startsWith(prefix)) {
          nextSelectedFolder = `${nextRel}${nextSelectedFolder.slice(fromRel.length)}`;
        }
      } catch (err) {
        errors.push(`${fromRel}: ${String(err)}`);
      }
    }

    if (nextActiveFile !== activeFilePath) {
      setActiveFilePath(nextActiveFile);
    }
    if (nextSelectedFolder !== selectedFolder) {
      setSelectedFolder(nextSelectedFolder);
    }

    await refreshEntries(activeProjectId, false);
    if (errors.length > 0 && movedCount === 0) {
      setStatusMsg(`Erro ao mover: ${errors[0]}`);
    } else if (errors.length > 0) {
      setStatusMsg(`${movedCount} movido(s); erro em ${errors.length} (${errors[0]})`);
    } else if (movedCount === 1) {
      setStatusMsg(`Movido para: ${lastMovedPath}`);
    } else if (movedCount > 1) {
      const destLabel = toDirRel ? `${toDirRel}/` : "raiz do projeto";
      setStatusMsg(`${movedCount} itens movidos para ${destLabel}`);
    }
  }

  const askConflictStrategy = useCallback((filePath: string) => {
    return new Promise<{ strategy: ConflictStrategy; applyToAll: boolean }>((resolve) => {
      conflictResolverRef.current = resolve;
      setConflictFilePath(filePath);
    });
  }, []);

  const handleResolveConflict = useCallback(
    (strategy: ConflictStrategy, applyToAll: boolean) => {
      setConflictFilePath(null);
      const resolver = conflictResolverRef.current;
      conflictResolverRef.current = null;
      if (resolver) {
        resolver({ strategy, applyToAll });
      }
    },
    []
  );

  const runImportFlow = useCallback(
    async (sourcePaths: string[]) => {
      if (!activeProjectId || sourcePaths.length === 0) return;

      try {
        const plan = await planImportFiles(
          activeProjectId,
          sourcePaths,
          selectedFolder || undefined
        );

        let applyAllStrategy: ConflictStrategy | null = null;
        const imported: string[] = [];
        let skippedConflicts = 0;

        for (const item of plan.items) {
          let strategy: ConflictStrategy = "overwrite";
          if (item.exists) {
            if (applyAllStrategy) {
              strategy = applyAllStrategy;
            } else {
              const choice = await askConflictStrategy(item.dest_rel_path);
              strategy = choice.strategy;
              if (choice.applyToAll) {
                applyAllStrategy = choice.strategy;
              }
            }
          }

          const saved = await executeImportItem(
            activeProjectId,
            item.source_path,
            item.dest_rel_path,
            strategy
          );
          if (saved) {
            imported.push(saved);
          } else {
            skippedConflicts += 1;
          }
        }

        await refreshEntries(activeProjectId, false);
        if (imported.length > 0) {
          setActiveFilePath(imported[0]);
        }

        const parts: string[] = [];
        if (imported.length > 0) {
          parts.push(
            imported.length === 1
              ? `1 arquivo importado (${imported[0]})`
              : `${imported.length} arquivos importados`
          );
        }
        if (skippedConflicts > 0) {
          parts.push(`${skippedConflicts} pulado(s)`);
        }
        if (plan.skipped_disallowed > 0) {
          parts.push(`${plan.skipped_disallowed} ignorado(s) por extensão não permitida`);
        }
        setStatusMsg(parts.length > 0 ? parts.join(" • ") : "Nenhum arquivo compatível para importar.");
      } catch (err) {
        setStatusMsg(`Erro ao importar arquivos: ${String(err)}`);
      } finally {
        setConflictFilePath(null);
        conflictResolverRef.current = null;
      }
    },
    [activeProjectId, selectedFolder, askConflictStrategy, refreshEntries]
  );

  // Listener nativo de Drag & Drop do Tauri v2
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!activeProjectId) return;
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setIsDraggingOver(true);
        } else if (payload.type === "leave") {
          setIsDraggingOver(false);
        } else if (payload.type === "drop") {
          setIsDraggingOver(false);
          void runImportFlow(payload.paths);
        }
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      if (unlisten) unlisten();
    };
  }, [activeProjectId, runImportFlow]);

  async function handleUploadImages() {
    if (!activeProjectId) return;
    const selected = await pickImageFiles();
    if (selected.length === 0) return;
    await runImportFlow(selected);
  }

  async function handleSave(contentToSave = draftContentRef.current, preserveBlocks = false) {
    if (!activeProjectId || !activeFilePath || isImagePath(activeFilePath)) return;
    try {
      const updated = await saveProjectFile(activeProjectId, activeFilePath, contentToSave);
      if (!preserveBlocks) {
        setFileData(updated);
        setDraftContent(updated.raw_content);
      }
      if (draftContentRef.current === contentToSave) {
        setDirty(false);
        setExternalChangePending(false);
      }
      setHistoryRefreshSeq((prev) => prev + 1);
      setStatusMsg(`Salvo: ${updated.path}`);
    } catch (err) {
      setStatusMsg(`Erro ao salvar: ${String(err)}`);
    }
  }

  function handleBlockChange(blockId: string, nextBlockText: string) {
    if (!fileData) return;
    const nextBlocks = fileData.blocks.map((b) =>
      b.id === blockId ? { ...b, content: nextBlockText } : b
    );
    const merged = nextBlocks.map((b) => b.content).join("\n\n");
    setFileData({ ...fileData, blocks: nextBlocks, raw_content: merged });
    setDraftContent(merged);
    setDirty(true);
  }

  function handleReorderBlocks(fromIndex: number, toIndex: number) {
    if (!fileData) return;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= fileData.blocks.length ||
      toIndex >= fileData.blocks.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    blockUndoStackRef.current.push(fileData.blocks);
    blockRedoStackRef.current = [];

    const nextBlocks = [...fileData.blocks];
    const [moved] = nextBlocks.splice(fromIndex, 1);
    nextBlocks.splice(toIndex, 0, moved);

    const merged = nextBlocks.map((b) => b.content).join("\n\n");
    setFileData({ ...fileData, blocks: nextBlocks, raw_content: merged });
    setDraftContent(merged);
    setDirty(true);
  }

  function handleSplitBlock(blockId: string) {
    if (!fileData) return;
    const idx = fileData.blocks.findIndex((b) => b.id === blockId);
    if (idx === -1) return;
    const target = fileData.blocks[idx];
    const parts = target.content
      .split(/\n\s*\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    if (parts.length < 2) return;

    blockUndoStackRef.current.push(fileData.blocks);
    blockRedoStackRef.current = [];

    const now = Date.now();
    let cursorLine = target.start_line;
    const replacement = parts.map((part, i) => {
      const lineCount = part.split("\n").length;
      const start = cursorLine;
      const end = start + lineCount - 1;
      cursorLine = end + 2;
      return {
        id: i === 0 ? target.id : `blk_split_${now}_${i}`,
        kind: { type: "paragraph" as const },
        start_line: start,
        end_line: end,
        content: part,
      };
    });

    const nextBlocks = [
      ...fileData.blocks.slice(0, idx),
      ...replacement,
      ...fileData.blocks.slice(idx + 1),
    ];
    const merged = nextBlocks.map((b) => b.content).join("\n\n");
    setFileData({ ...fileData, blocks: nextBlocks, raw_content: merged });
    setDraftContent(merged);
    setDirty(true);
  }

  async function handleDiscard() {
    if (!activeProjectId || !activeFilePath || isImagePath(activeFilePath)) return;
    try {
      const payload = await readProjectFile(activeProjectId, activeFilePath);
      setFileData(payload);
      setDraftContent(payload.raw_content);
      setDirty(false);
      setExternalChangePending(false);
      setStatusMsg(`Alterações descartadas: ${payload.path}`);
    } catch (err) {
      setStatusMsg(`Erro ao recarregar arquivo: ${String(err)}`);
    }
  }

  async function toggleFocusMode(forceNext?: boolean) {
    const next = typeof forceNext === "boolean" ? forceNext : !focusMode;
    setFocusMode(next);
    if (next) {
      sidebarBeforeFocusRef.current = sidebarOpen;
      setSidebarOpen(false);
    } else {
      setSidebarOpen(sidebarBeforeFocusRef.current);
    }
    if (isTauriRuntime()) {
      try {
        await getCurrentWindow().setFullscreen(next);
      } catch {
        // ignora se o ambiente não suportar fullscreen
      }
    }
  }

  // Atalhos globais: F11 (Modo Foco), Esc (sai do Foco), Ctrl+S (salva e compila), Ctrl+, (Preferências), Ctrl+Z/Y estrutural
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F5") {
        e.preventDefault();
        if (activeProjectId) {
          void handleManualRefresh();
        }
        return;
      }
      if (e.key === "F11") {
        e.preventDefault();
        void toggleFocusMode();
        return;
      }
      if (
        e.key === "Escape" &&
        focusMode &&
        !prefsOpen &&
        !aboutOpen &&
        !cloneOpen &&
        !newProjectOpen &&
        !deleteTarget &&
        !conflictFilePath
      ) {
        e.preventDefault();
        void toggleFocusMode(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setPrefsOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!activeProjectId) return;
        if (compilingRef.current) {
          queuedCompileRef.current = true;
          return;
        }
        void (async () => {
          if (dirtyRef.current && !saveBlocked) {
            await handleSave(draftContentRef.current, true);
          }
          await handleCompile(true);
        })();
        return;
      }

      // Undo/Redo estrutural de blocos (reordenação/divisão) quando o foco não está num campo de texto
      const activeEl = document.activeElement as HTMLElement | null;
      const inEditable = Boolean(
        activeEl?.closest(".cm-content") ||
          activeEl?.tagName === "INPUT" ||
          activeEl?.tagName === "TEXTAREA"
      );
      if (!inEditable && editorMode === "blocks" && fileData) {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
          const prev = blockUndoStackRef.current.pop();
          if (prev) {
            e.preventDefault();
            blockRedoStackRef.current.push(fileData.blocks);
            const merged = prev.map((b) => b.content).join("\n\n");
            setFileData({ ...fileData, blocks: prev, raw_content: merged });
            setDraftContent(merged);
            setDirty(true);
          }
        } else if (
          (e.ctrlKey || e.metaKey) &&
          (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))
        ) {
          const next = blockRedoStackRef.current.pop();
          if (next) {
            e.preventDefault();
            blockUndoStackRef.current.push(fileData.blocks);
            const merged = next.map((b) => b.content).join("\n\n");
            setFileData({ ...fileData, blocks: next, raw_content: merged });
            setDraftContent(merged);
            setDirty(true);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Auto-compilação com debounce de 2,5s dentro do Modo Foco (fila coalescente: mantém só a última alteração)
  useEffect(() => {
    if (!focusMode || !autoCompileEnabled || !dirty || !activeProjectId || saveBlocked) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (compilingRef.current) {
        queuedCompileRef.current = true;
      } else {
        void handleCompile(true);
      }
    }, 2000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMode, autoCompileEnabled, dirty, draftContent, activeProjectId, saveBlocked]);

  // Listener dos itens do menu nativo do SO (Arquivo / Preferências)
  const menuHandlersRef = useRef({
    newProject: () => {},
    openFolder: () => {},
    openClone: () => {},
    newFile: () => {},
    newFolder: () => {},
    uploadImages: () => {},
    save: () => {},
    discard: () => {},
    openPreferences: () => {},
    openAbout: () => {},
  });

  menuHandlersRef.current = {
    newProject: () => {
      setNewProjectError(null);
      setNewProjectOpen(true);
    },
    openFolder: () => void handleOpenFolder(),
    openClone: () => {
      setCloneError(null);
      setCloneOpen(true);
    },
    newFile: () => {
      if (!activeProjectId) return;
      setSidebarOpen(true);
      setExternalCreateTrigger((prev) => ({ kind: "file", seq: (prev?.seq ?? 0) + 1 }));
    },
    newFolder: () => {
      if (!activeProjectId) return;
      setSidebarOpen(true);
      setExternalCreateTrigger((prev) => ({ kind: "folder", seq: (prev?.seq ?? 0) + 1 }));
    },
    uploadImages: () => void handleUploadImages(),
    save: () => {
      if (!activeProjectId || compiling) return;
      void (async () => {
        if (dirty && !saveBlocked) {
          await handleSave();
        }
        await handleCompile();
      })();
    },
    discard: () => void handleDiscard(),
    openPreferences: () => setPrefsOpen(true),
    openAbout: () => setAboutOpen(true),
  };

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;

    void listen<string>("menu-action", (event) => {
      const h = menuHandlersRef.current;
      switch (event.payload) {
        case "menu_new_project":
          h.newProject();
          break;
        case "menu_open_folder":
          h.openFolder();
          break;
        case "menu_clone_github":
          h.openClone();
          break;
        case "menu_new_file":
          h.newFile();
          break;
        case "menu_new_folder":
          h.newFolder();
          break;
        case "menu_upload_images":
          h.uploadImages();
          break;
        case "menu_save":
          h.save();
          break;
        case "menu_discard":
          h.discard();
          break;
        case "menu_preferences":
          h.openPreferences();
          break;
        case "menu_about":
          h.openAbout();
          break;
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  function handleRawChange(nextContent: string) {
    setDraftContent(nextContent);
    setDirty(true);
  }

  async function handleCompilerChange(next: CompilerKind) {
    setCompiler(next);
    if (activeProjectId) {
      await setProjectCompiler(activeProjectId, next);
      setStatusMsg(`Compilador alterado para ${next}`);
    }
  }

  async function handleCompile(preserveBlocksOnSave = false) {
    if (!activeProjectId) return;
    if (compilingRef.current) {
      queuedCompileRef.current = true;
      return;
    }

    if (dirtyRef.current && !saveBlocked) {
      await handleSave(draftContentRef.current, preserveBlocksOnSave);
    }
    const targetTex =
      (activeFilePath?.endsWith(".tex") ? activeFilePath : null) ??
      files.find((f) => f === "main.tex") ??
      files.find((f) => f.endsWith(".tex"));

    if (!targetTex) {
      setStatusMsg("Nenhum arquivo .tex encontrado para compilar.");
      return;
    }

    compilingRef.current = true;
    setCompiling(true);
    setStatusMsg(`Compilando ${targetTex} com ${compiler}...`);
    try {
      const res = await compileProject(activeProjectId, targetTex, compiler);
      lastCompiledMainTexRef.current = targetTex;
      setCompileResult(res);
      if (res.success && lastLocatedRef.current) {
        try {
          const pinned = lastLocatedRef.current;
          const pos = await locateInPdf(
            activeProjectId,
            pinned.filePath,
            pinned.line,
            targetTex
          );
          if (pos && pos.page > 0) {
            setPdfSyncTarget(pos);
            setPdfJumpSeq((prev) => prev + 1);
          }
        } catch {
          // ignora se o SyncTeX não puder ser consultado
        }
      } else if (!lastLocatedRef.current) {
        setPdfSyncTarget(null);
      }
      setStatusMsg(
        res.success
          ? `Compilado com sucesso (${res.diagnostics.length} diagnósticos).`
          : `Compilação falhou (${res.diagnostics.length} diagnósticos).`
      );
    } catch (err) {
      setStatusMsg(`Erro ao compilar: ${String(err)}`);
    } finally {
      compilingRef.current = false;
      setCompiling(false);
      if (queuedCompileRef.current) {
        queuedCompileRef.current = false;
        void handleCompile(true);
      }
    }
  }

  async function handleLocateInPdf(line: number) {
    if (!activeProjectId || !activeFilePath || !pdfUrl) return;
    lastLocatedRef.current = { filePath: activeFilePath, line };
    try {
      const pos = await locateInPdf(
        activeProjectId,
        activeFilePath,
        line,
        lastCompiledMainTexRef.current ?? undefined
      );
      if (pos && pos.page > 0) {
        setPdfSyncTarget(pos);
        setPdfJumpSeq((prev) => prev + 1);
        setStatusMsg(`Localizado no PDF: página ${pos.page}`);
      } else {
        setStatusMsg("Posição não encontrada no SyncTeX. Compile o projeto novamente.");
      }
    } catch (err) {
      setStatusMsg(`Erro ao localizar no PDF: ${String(err)}`);
    }
  }

  async function handleCreateNewProject(params: {
    parentDir: string;
    projectName: string;
    template: ProjectTemplate;
    sourceFile: string | null;
  }) {
    setCreatingProject(true);
    setNewProjectError(null);
    try {
      const summary = await createProjectFromTemplate(
        params.parentDir,
        params.projectName,
        params.template,
        params.sourceFile
      );
      setProjects((prev) => [summary, ...prev.filter((p) => p.id !== summary.id)]);
      setActiveProjectId(summary.id);
      setCompiler(summary.compiler);
      setActiveFilePath(null);
      setCompileResult(null);
      setNewProjectOpen(false);
      setStatusMsg(`Projeto criado: ${summary.root}`);
    } catch (err) {
      setNewProjectError(String(err));
    } finally {
      setCreatingProject(false);
    }
  }

  function handleToggleFolderCollapse(folderPath: string) {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  }

  function handleEditorScrollPositionChange(scrollTop: number) {
    scrollTopRef.current = scrollTop;
    if (activeProjectId) {
      persistCurrentViewState(activeProjectId);
    }
  }

  const activeProjectName = useMemo(
    () => projects.find((p) => p.id === activeProjectId)?.name ?? null,
    [projects, activeProjectId]
  );

  return (
    <div
      className={`app-shell ${isResizing ? "is-resizing" : ""} ${
        focusMode ? "is-focus-mode" : ""
      }`}
    >
      <TopBar
        activeProjectName={activeProjectName}
        hasProject={Boolean(activeProjectId)}
        compiler={compiler}
        dirty={dirty}
        fileLocked={saveBlocked}
        compiling={compiling}
        focusMode={focusMode}
        autoCompileEnabled={autoCompileEnabled}
        mcpUrl={mcpUrl}
        t={t}
        onChangeCompiler={(next) => void handleCompilerChange(next)}
        onDiscard={() => void handleDiscard()}
        onSave={() => void handleSave()}
        onCompile={() => void handleCompile()}
        onToggleFocusMode={() => void toggleFocusMode()}
        onToggleAutoCompile={() => setAutoCompileEnabled((prev) => !prev)}
      />

      <main
        ref={workspaceGridRef}
        className="workspace-grid"
        style={{
          gridTemplateColumns: sidebarOpen
            ? `${sidebarWidth}px 6px minmax(240px, ${editorRatio}fr) 6px minmax(240px, ${1 - editorRatio}fr)`
            : `36px minmax(240px, ${editorRatio}fr) 6px minmax(240px, ${1 - editorRatio}fr)`,
        }}
      >
        <FileSidebar
          open={sidebarOpen}
          projectId={activeProjectId}
          hasProject={Boolean(activeProjectId)}
          editorDirty={dirty}
          entries={entries}
          fileCount={files.length}
          selectedFolder={selectedFolder}
          collapsedFolders={collapsedFolders}
          activeFilePath={activeFilePath}
          allLocks={allLocks}
          historyRefreshSeq={historyRefreshSeq}
          t={t}
          externalCreateTrigger={externalCreateTrigger}
          onToggleOpen={() => setSidebarOpen((prev) => !prev)}
          onToggleFolderCollapse={handleToggleFolderCollapse}
          onSelectFolder={setSelectedFolder}
          onSelectFile={setActiveFilePath}
          onCreateFolder={handleCreateFolder}
          onCreateFile={handleCreateFile}
          onMoveEntries={handleMoveEntries}
          onRequestDelete={(path, isDir) => setDeleteTarget({ path, isDir })}
          onUploadImages={() => void handleUploadImages()}
          onRefreshFiles={() => void handleManualRefresh()}
          onStatusMessage={setStatusMsg}
          onRepoChanged={handleRepoChanged}
        />

        {sidebarOpen && (
          <div
            className="resize-handle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar barra de arquivos"
            onMouseDown={startSidebarResize}
          />
        )}

        <EditorPane
          hasProject={Boolean(activeProjectId)}
          activeFilePath={activeFilePath}
          dirty={dirty}
          editorMode={editorMode}
          mcpUrl={mcpUrl}
          fileData={fileData}
          imageData={imageData}
          draftContent={draftContent}
          fileLevelLock={fileLevelLock}
          currentFileLocks={currentFileLocks}
          externalChangePending={externalChangePending}
          lockedBlockOwners={lockedBlockOwners}
          hasPdf={Boolean(pdfBytes && compileResult?.success)}
          initialScrollTop={initialScrollTop}
          t={t}
          onReloadFromDisk={() => void handleReloadFromDisk()}
          onDismissExternalChange={handleDismissExternalChange}
          onNewProject={() => {
            setNewProjectError(null);
            setNewProjectOpen(true);
          }}
          onOpenFolder={() => void handleOpenFolder()}
          onCloneRepo={() => {
            setCloneError(null);
            setCloneOpen(true);
          }}
          onToggleMode={() => setEditorMode(editorMode === "blocks" ? "raw" : "blocks")}
          onBlockChange={handleBlockChange}
          onReorderBlocks={handleReorderBlocks}
          onSplitBlock={handleSplitBlock}
          onRawChange={handleRawChange}
          onLocateLine={(line) => void handleLocateInPdf(line)}
          onScrollPositionChange={handleEditorScrollPositionChange}
        />

        <div
          className="resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar editor e preview PDF"
          onMouseDown={(e) => startEditorResize(e, workspaceGridRef.current, sidebarOpen)}
        />

        <PreviewPane
          pdfUrl={pdfUrl}
          pdfBytes={pdfBytes}
          pdfFileName={
            (activeFilePath?.endsWith(".tex")
              ? activeFilePath.split("/").pop()?.replace(/\.tex$/i, ".pdf")
              : null) ?? "documento.pdf"
          }
          compiling={compiling}
          compileFailed={compileResult !== null && !compileResult.success}
          syncTarget={pdfSyncTarget}
          jumpSeq={pdfJumpSeq}
          diagnostics={compileResult?.diagnostics ?? []}
          rawLog={compileResult?.raw_log ?? ""}
          t={t}
        />
      </main>

      <DropOverlay visible={isDraggingOver} targetFolder={selectedFolder} />
      <ConflictDialog filePath={conflictFilePath} onResolve={handleResolveConflict} />
      <DeleteDialog
        target={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
      <NewProjectDialog
        open={newProjectOpen}
        creating={creatingProject}
        error={newProjectError}
        t={t}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleCreateNewProject}
      />
      <CloneDialog
        open={cloneOpen}
        cloning={cloning}
        error={cloneError}
        onClose={() => setCloneOpen(false)}
        onClone={handleCloneRepo}
      />
      <PreferencesDialog
        open={prefsOpen}
        preferences={preferences}
        t={t}
        onChange={(next) => void handleUpdatePreferences(next)}
        onClose={() => setPrefsOpen(false)}
      />
      <AboutDialog open={aboutOpen} t={t} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
