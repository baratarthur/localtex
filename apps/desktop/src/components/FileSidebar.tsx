import { useEffect, useState } from "react";
import type { Translations } from "../i18n/translations";
import type { ActiveLockView, ProjectEntryNode } from "../types";
import { isImagePath } from "../utils/fileTypes";
import { GitPanel } from "./GitPanel";

type CreateKind = "file" | "folder" | null;
type SidebarTab = "files" | "git";

interface FileSidebarProps {
  open: boolean;
  projectId: string | null;
  hasProject: boolean;
  editorDirty: boolean;
  entries: ProjectEntryNode[];
  fileCount: number;
  selectedFolder: string;
  activeFilePath: string | null;
  allLocks: ActiveLockView[];
  t: Translations;
  externalCreateTrigger: { kind: "file" | "folder"; seq: number } | null;
  onToggleOpen: () => void;
  onSelectFolder: (folder: string) => void;
  onSelectFile: (path: string) => void;
  onCreateFolder: (relPath: string) => Promise<void>;
  onCreateFile: (relPath: string) => Promise<void>;
  onRequestDelete: (path: string, isDir: boolean) => void;
  onUploadImages: () => void;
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
  activeFilePath,
  allLocks,
  t,
  externalCreateTrigger,
  onToggleOpen,
  onSelectFolder,
  onSelectFile,
  onCreateFolder,
  onCreateFile,
  onRequestDelete,
  onUploadImages,
  onStatusMessage,
  onRepoChanged,
}: FileSidebarProps) {
  const [activeTab, setActiveTab] = useState<SidebarTab>("files");
  const [createKind, setCreateKind] = useState<CreateKind>(null);
  const [createPathInput, setCreatePathInput] = useState("");
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!externalCreateTrigger) return;
    setActiveTab("files");
    const prefix = selectedFolder ? `${selectedFolder}/` : "";
    setCreateKind(externalCreateTrigger.kind);
    setCreatePathInput(prefix);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger?.seq]);

  function toggleFolderCollapse(folderPath: string) {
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
        className="file-list scroller"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onSelectFolder("");
          }
        }}
      >
        {entries.length === 0 ? (
          <div className="empty-state">
            <span>Nenhum projeto aberto.</span>
          </div>
        ) : (
          entries
            .filter((entry) => !isHiddenByCollapsedAncestor(entry.path))
            .map((entry) => {
              const depth = entry.path.split("/").length - 1;
              const displayName = entry.path.split("/").pop() ?? entry.path;

              if (entry.is_dir) {
                const isSelectedDir = selectedFolder === entry.path;
                const isCollapsed = collapsedFolders.has(entry.path);
                return (
                  <div key={`dir:${entry.path}`} className="file-row">
                    <button
                      type="button"
                      className={`file-item folder ${isSelectedDir ? "active" : ""}`}
                      style={{ paddingLeft: `${9 + depth * 14}px` }}
                      aria-expanded={!isCollapsed}
                      title="Clique para expandir/retrair e selecionar esta pasta como destino"
                      onClick={() => {
                        toggleFolderCollapse(entry.path);
                        onSelectFolder(isCollapsed ? entry.path : isSelectedDir ? "" : entry.path);
                      }}
                    >
                      <span>
                        {isCollapsed ? "▸" : "▾"} 📁 {displayName}/
                      </span>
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

              const fileLockCount = allLocks.filter((l) => l.file_path === entry.path).length;
              const icon = isImagePath(entry.path) ? "🖼️" : "📄";
              return (
                <div key={`file:${entry.path}`} className="file-row">
                  <button
                    type="button"
                    className={`file-item ${activeFilePath === entry.path ? "active" : ""}`}
                    style={{ paddingLeft: `${9 + depth * 14}px` }}
                    onClick={() => {
                      if (!entry.path.includes("/")) {
                        onSelectFolder("");
                      }
                      onSelectFile(entry.path);
                    }}
                  >
                    <span>
                      {icon} {displayName}
                    </span>
                    {fileLockCount > 0 && (
                      <span className="lock-badge" title="Bloqueado por agente MCP">
                        Lock {fileLockCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="delete-entry-btn"
                    disabled={fileLockCount > 0}
                    title={
                      fileLockCount > 0
                        ? "Arquivo bloqueado por agente MCP"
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
        </>
      )}
    </aside>
  );
}
