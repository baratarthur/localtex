import { useEffect, useRef, useState } from "react";
import type { Translations } from "../i18n/translations";
import type { ActiveLockView, ProjectEntryNode } from "../types";
import { isImagePath } from "../utils/fileTypes";
import { GitPanel } from "./GitPanel";
import { HistoryPanel } from "./HistoryPanel";

type CreateKind = "file" | "folder" | null;
type SidebarTab = "files" | "git" | "history";

interface MoveItem {
  path: string;
  isDir: boolean;
}

interface FileSidebarProps {
  open: boolean;
  projectId: string | null;
  hasProject: boolean;
  editorDirty: boolean;
  entries: ProjectEntryNode[];
  fileCount: number;
  selectedFolder: string;
  collapsedFolders: Set<string>;
  activeFilePath: string | null;
  allLocks: ActiveLockView[];
  historyRefreshSeq: number;
  t: Translations;
  externalCreateTrigger: { kind: "file" | "folder"; seq: number } | null;
  onToggleOpen: () => void;
  onToggleFolderCollapse: (folderPath: string) => void;
  onSelectFolder: (folder: string) => void;
  onSelectFile: (path: string) => void;
  onCreateFolder: (relPath: string) => Promise<void>;
  onCreateFile: (relPath: string) => Promise<void>;
  onMoveEntries: (items: MoveItem[], toDirRel: string) => Promise<void>;
  onRequestDelete: (path: string, isDir: boolean) => void;
  onUploadImages: () => void;
  onRefreshFiles: () => void;
  onStatusMessage: (msg: string) => void;
  onRepoChanged: () => Promise<void>;
}

export function FileSidebar({
  open,
  projectId,
  hasProject,
  editorDirty,
  entries,
  fileCount,
  selectedFolder,
  collapsedFolders,
  activeFilePath,
  allLocks,
  historyRefreshSeq,
  t,
  externalCreateTrigger,
  onToggleOpen,
  onToggleFolderCollapse,
  onSelectFolder,
  onSelectFile,
  onCreateFolder,
  onCreateFile,
  onMoveEntries,
  onRequestDelete,
  onUploadImages,
  onRefreshFiles,
  onStatusMessage,
  onRepoChanged,
}: FileSidebarProps) {
  const [activeTab, setActiveTab] = useState<SidebarTab>("files");
  const [createKind, setCreateKind] = useState<CreateKind>(null);
  const [createPathInput, setCreatePathInput] = useState("");
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [pointerTracking, setPointerTracking] = useState(false);
  const [draggingState, setDraggingState] = useState<{
    items: MoveItem[];
    x: number;
    y: number;
  } | null>(null);
  const [dropTargetDir, setDropTargetDir] = useState<string | null>(null);

  const lastClickedPathRef = useRef<string | null>(null);
  const pendingDragRef = useRef<{
    items: MoveItem[];
    startX: number;
    startY: number;
  } | null>(null);
  const draggingItemsRef = useRef<MoveItem[] | null>(null);
  const dropTargetRef = useRef<string | null>(null);
  const suppressClickRef = useRef(false);
  const onMoveEntriesRef = useRef(onMoveEntries);
  onMoveEntriesRef.current = onMoveEntries;

  const visibleEntries = entries.filter((entry) => !isHiddenByCollapsedAncestor(entry.path));

  useEffect(() => {
    setSelectedPaths(new Set());
    lastClickedPathRef.current = null;
  }, [projectId]);

  function isEntryLocked(entryPath: string, isDir: boolean): boolean {
    if (!isDir) {
      return allLocks.some((l) => l.file_path === entryPath);
    }
    const prefix = `${entryPath}/`;
    return allLocks.some((l) => l.file_path === entryPath || l.file_path.startsWith(prefix));
  }

  function normalizeMoveItems(rawItems: MoveItem[]): MoveItem[] {
    const dirPaths = rawItems.filter((i) => i.isDir).map((i) => `${i.path}/`);
    return rawItems.filter(
      (item) => !dirPaths.some((prefix) => item.path.startsWith(prefix))
    );
  }

  function canDropItems(items: MoveItem[], toDir: string): boolean {
    if (items.length === 0) return false;
    for (const item of items) {
      if (item.isDir && (toDir === item.path || toDir.startsWith(`${item.path}/`))) {
        return false;
      }
    }
    return items.some((item) => {
      const slashIdx = item.path.lastIndexOf("/");
      const currentParent = slashIdx === -1 ? "" : item.path.slice(0, slashIdx);
      return toDir !== currentParent;
    });
  }

  useEffect(() => {
    if (!pointerTracking) return;

    const onPointerMove = (e: PointerEvent) => {
      if (!draggingItemsRef.current && pendingDragRef.current) {
        const dx = e.clientX - pendingDragRef.current.startX;
        const dy = e.clientY - pendingDragRef.current.startY;
        if (Math.hypot(dx, dy) < 5) return;

        draggingItemsRef.current = pendingDragRef.current.items;
        suppressClickRef.current = true;
        setDraggingState({
          items: draggingItemsRef.current,
          x: e.clientX,
          y: e.clientY,
        });
      }

      if (!draggingItemsRef.current) return;

      setDraggingState((prev) =>
        prev ? { ...prev, x: e.clientX, y: e.clientY } : null
      );

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const dropEl = el?.closest<HTMLElement>("[data-drop-dir]");
      if (dropEl) {
        const candidate = dropEl.dataset.dropDir ?? "";
        if (canDropItems(draggingItemsRef.current, candidate)) {
          dropTargetRef.current = candidate;
          setDropTargetDir(candidate);
        } else {
          dropTargetRef.current = null;
          setDropTargetDir(null);
        }
      } else {
        dropTargetRef.current = null;
        setDropTargetDir(null);
      }
    };

    const finishPointer = () => {
      const dragged = draggingItemsRef.current;
      const targetDir = dropTargetRef.current;
      if (dragged && targetDir !== null && canDropItems(dragged, targetDir)) {
        void onMoveEntriesRef.current(dragged, targetDir).then(() => {
          setSelectedPaths(new Set());
        });
      }

      pendingDragRef.current = null;
      draggingItemsRef.current = null;
      dropTargetRef.current = null;
      setDraggingState(null);
      setDropTargetDir(null);
      setPointerTracking(false);

      if (suppressClickRef.current) {
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finishPointer);
    window.addEventListener("pointercancel", finishPointer);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishPointer);
      window.removeEventListener("pointercancel", finishPointer);
    };
  }, [pointerTracking]);

  function startEntryPointerDown(
    e: React.PointerEvent,
    entryPath: string,
    isDir: boolean
  ) {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if ((e.target as HTMLElement | null)?.closest(".delete-entry-btn")) return;

    const useSelection = selectedPaths.has(entryPath) && selectedPaths.size > 1;
    const rawItems: MoveItem[] = useSelection
      ? visibleEntries
          .filter((item) => selectedPaths.has(item.path))
          .map((item) => ({ path: item.path, isDir: item.is_dir }))
      : [{ path: entryPath, isDir }];

    const items = normalizeMoveItems(rawItems);
    if (items.some((item) => isEntryLocked(item.path, item.isDir))) {
      return;
    }

    pendingDragRef.current = {
      items,
      startX: e.clientX,
      startY: e.clientY,
    };
    setPointerTracking(true);
  }

  function handleMultiSelectClick(
    e: React.MouseEvent,
    entryPath: string
  ): boolean {
    if (e.shiftKey) {
      const anchor = lastClickedPathRef.current ?? activeFilePath ?? (selectedFolder || null);
      const anchorIdx = anchor
        ? visibleEntries.findIndex((item) => item.path === anchor)
        : -1;
      const currentIdx = visibleEntries.findIndex((item) => item.path === entryPath);

      if (anchorIdx !== -1 && currentIdx !== -1) {
        const start = Math.min(anchorIdx, currentIdx);
        const end = Math.max(anchorIdx, currentIdx);
        const range = visibleEntries.slice(start, end + 1).map((item) => item.path);
        setSelectedPaths(new Set(range));
      } else {
        setSelectedPaths(new Set([entryPath]));
        lastClickedPathRef.current = entryPath;
      }
      return true;
    }

    if (e.ctrlKey || e.metaKey) {
      setSelectedPaths((prev) => {
        const next = new Set(prev);
        if (next.size === 0 && activeFilePath && activeFilePath !== entryPath) {
          next.add(activeFilePath);
        }
        if (next.has(entryPath)) {
          next.delete(entryPath);
        } else {
          next.add(entryPath);
        }
        return next;
      });
      lastClickedPathRef.current = entryPath;
      return true;
    }

    setSelectedPaths(new Set());
    lastClickedPathRef.current = entryPath;
    return false;
  }

  useEffect(() => {
    if (!externalCreateTrigger) return;
    setActiveTab("files");
    const prefix = selectedFolder ? `${selectedFolder}/` : "";
    setCreateKind(externalCreateTrigger.kind);
    setCreatePathInput(prefix);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger?.seq]);

  function toggleFolderCollapse(folderPath: string) {
    onToggleFolderCollapse(folderPath);
  }

  function isHiddenByCollapsedAncestor(entryPath: string): boolean {
    const parts = entryPath.split("/");
    let current = "";
    for (let i = 0; i < parts.length - 1; i += 1) {
      current = current ? `${current}/${parts[i]}` : parts[i];
      if (collapsedFolders.has(current)) {
        return true;
      }
    }
    return false;
  }

  function startCreate(kind: "file" | "folder") {
    const prefix = selectedFolder ? `${selectedFolder}/` : "";
    setCreateKind(kind);
    setCreatePathInput(prefix);
  }

  async function handleConfirmCreate() {
    const raw = createPathInput.trim();
    if (!raw || !createKind) return;

    if (createKind === "folder") {
      await onCreateFolder(raw);
    } else {
      await onCreateFile(raw);
    }
    setCreateKind(null);
    setCreatePathInput("");
  }

  if (!open) {
    return (
      <aside className="pane sidebar-collapsed-rail">
        <button
          type="button"
          className="sidebar-toggle-btn"
          title="Expandir aba de arquivos"
          aria-label="Expandir aba de arquivos"
          onClick={onToggleOpen}
        >
          »
        </button>
      </aside>
    );
  }

  return (
    <aside className="pane">
      <div className="pane-header sidebar-tabs-header">
        <div className="sidebar-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "files"}
            className={`sidebar-tab ${activeTab === "files" ? "active" : ""}`}
            onClick={() => setActiveTab("files")}
          >
            {t.filesTab} ({fileCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "git"}
            className={`sidebar-tab ${activeTab === "git" ? "active" : ""}`}
            onClick={() => setActiveTab("git")}
          >
            {t.gitTab}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            className={`sidebar-tab ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            {t.historyTab}
          </button>
        </div>
        <button
          type="button"
          className="sidebar-toggle-btn"
          title="Retrair barra lateral"
          aria-label="Retrair barra lateral"
          onClick={onToggleOpen}
        >
          «
        </button>
      </div>

      {activeTab === "git" ? (
        <GitPanel
          projectId={projectId}
          editorDirty={editorDirty}
          t={t}
          onStatusMessage={onStatusMessage}
          onRepoChanged={onRepoChanged}
        />
      ) : activeTab === "history" ? (
        <HistoryPanel
          projectId={projectId}
          activeFilePath={activeFilePath}
          refreshSeq={historyRefreshSeq}
          t={t}
          onSelectFile={onSelectFile}
        />
      ) : (
        <>
          {hasProject && (
        <div className="sidebar-toolbar">
          <button
            type="button"
            className="btn btn-icon btn-sm"
            title={t.newFileTitle}
            aria-label={t.newFileTitle}
            onClick={() => startCreate("file")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="18" x2="12" y2="12" />
              <line x1="9" y1="15" x2="15" y2="15" />
            </svg>
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            title={t.newFolderTitle}
            aria-label={t.newFolderTitle}
            onClick={() => startCreate("folder")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            title={t.importImagesTitle}
            aria-label={t.importImagesTitle}
            onClick={onUploadImages}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
          </button>
          <button
            type="button"
            className="btn btn-icon btn-sm sidebar-refresh-btn"
            title={t.refreshFilesTitle}
            aria-label={t.refreshFilesTitle}
            onClick={onRefreshFiles}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>
        </div>
      )}

      {createKind && (
        <div className="create-bar">
          <input
            className="create-input"
            autoFocus
            placeholder={
              createKind === "folder" ? "ex.: images ou chapters" : "ex.: chapters/intro.tex"
            }
            value={createPathInput}
            onChange={(e) => setCreatePathInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleConfirmCreate();
              if (e.key === "Escape") setCreateKind(null);
            }}
          />
          <div className="create-bar-actions">
            <button className="btn btn-sm" onClick={() => setCreateKind(null)}>
              Cancelar
            </button>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => void handleConfirmCreate()}
            >
              Criar
            </button>
          </div>
        </div>
      )}

      <div
        data-drop-dir=""
        className={`file-list scroller ${draggingState ? "is-dragging-tree" : ""} ${
          dropTargetDir === "" ? "drop-target-root" : ""
        }`}
        onClick={(e) => {
          if (suppressClickRef.current) return;
          if (e.target === e.currentTarget) {
            setSelectedPaths(new Set());
            onSelectFolder("");
          }
        }}
      >
        {entries.length === 0 ? (
          <div className="empty-state">
            <span>Nenhum projeto aberto.</span>
          </div>
        ) : (
          visibleEntries.map((entry) => {
            const depth = entry.path.split("/").length - 1;
            const displayName = entry.path.split("/").pop() ?? entry.path;
            const isMultiSelected = selectedPaths.has(entry.path);
            const isBeingDragged = Boolean(
              draggingState?.items.some((item) => item.path === entry.path)
            );

            if (entry.is_dir) {
              const isSelectedDir = selectedFolder === entry.path;
              const isCollapsed = collapsedFolders.has(entry.path);
              const isDropTarget = dropTargetDir === entry.path;
              const hasAiActivityInside = isEntryLocked(entry.path, true);
              return (
                <div
                  key={`dir:${entry.path}`}
                  data-drop-dir={entry.path}
                  className={`file-row ${isMultiSelected ? "is-multi-selected" : ""} ${
                    isDropTarget ? "drop-target-dir" : ""
                  } ${isBeingDragged ? "is-dragging-item" : ""}`}
                  onPointerDown={(e) => startEntryPointerDown(e, entry.path, true)}
                >
                  <button
                    type="button"
                    className={`file-item folder ${isSelectedDir ? "active" : ""}`}
                    style={{ paddingLeft: `${9 + depth * 14}px` }}
                    aria-expanded={!isCollapsed}
                    title="Clique para expandir/retrair, Shift/Ctrl+clique para selecionar vários ou arraste para mover"
                    onClick={(e) => {
                      if (suppressClickRef.current) return;
                      if (handleMultiSelectClick(e, entry.path)) return;
                      toggleFolderCollapse(entry.path);
                      onSelectFolder(isCollapsed ? entry.path : isSelectedDir ? "" : entry.path);
                    }}
                  >
                    <span>
                      {isCollapsed ? "▸" : "▾"} 📁 {displayName}/
                    </span>
                    {isCollapsed && hasAiActivityInside && (
                      <span
                        className="ai-folder-dot"
                        title={t.aiEditingCodeLockTitle}
                        aria-label={t.aiEditingCodeLockTitle}
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    className="delete-entry-btn"
                    title={`Excluir pasta ${entry.path}`}
                    aria-label={`Excluir pasta ${entry.path}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDelete(entry.path, true);
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            }

            const fileLocks = allLocks.filter((l) => l.file_path === entry.path);
            const fileLockCount = fileLocks.length;
            const hasWholeFileLock = fileLocks.some((l) => l.block_id === null);
            const blockCount = fileLocks.filter((l) => l.block_id !== null).length;
            const owners = Array.from(new Set(fileLocks.map((l) => l.owner))).join(", ");
            const aiTooltip =
              fileLockCount > 0
                ? t.aiEditingFileTooltip(owners, blockCount, hasWholeFileLock)
                : "";
            const icon = isImagePath(entry.path) ? "🖼️" : "📄";
            return (
              <div
                key={`file:${entry.path}`}
                className={`file-row ${fileLockCount > 0 ? "is-ai-active" : ""} ${
                  isMultiSelected ? "is-multi-selected" : ""
                } ${isBeingDragged ? "is-dragging-item" : ""}`}
                onPointerDown={(e) => startEntryPointerDown(e, entry.path, false)}
              >
                <button
                  type="button"
                  className={`file-item ${activeFilePath === entry.path ? "active" : ""}`}
                  style={{ paddingLeft: `${9 + depth * 14}px` }}
                  onClick={(e) => {
                    if (suppressClickRef.current) return;
                    if (handleMultiSelectClick(e, entry.path)) return;
                    if (!entry.path.includes("/")) {
                      onSelectFolder("");
                    }
                    onSelectFile(entry.path);
                  }}
                >
                  <span className="file-item-label">
                    {fileLockCount > 0 ? (
                      <span
                        className="ai-activity-icon"
                        title={aiTooltip}
                        aria-label={aiTooltip}
                      >
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" />
                        </svg>
                      </span>
                    ) : (
                      icon
                    )}{" "}
                    {displayName}
                  </span>
                  {fileLockCount > 0 && (
                    <span className="ai-activity-badge" title={aiTooltip}>
                      {t.aiBadgeLabel}
                      {!hasWholeFileLock && blockCount > 0 ? ` · ${blockCount}` : ""}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className="delete-entry-btn"
                  disabled={fileLockCount > 0}
                  title={
                    fileLockCount > 0
                      ? aiTooltip
                      : `Excluir arquivo ${entry.path}`
                  }
                    aria-label={`Excluir arquivo ${entry.path}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDelete(entry.path, false);
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })
        )}
          </div>
          {draggingState && (
            <div
              className="tree-drag-ghost"
              style={{ left: draggingState.x + 12, top: draggingState.y + 12 }}
            >
              {draggingState.items.length > 1
                ? `📦 ${draggingState.items.length} itens`
                : `${draggingState.items[0].isDir ? "📁" : "📄"} ${draggingState.items[0].path
                    .split("/")
                    .pop()}`}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
