import { useEffect, useMemo, useRef, useState } from "react";
import type { Translations } from "../i18n/translations";
import type { ActiveLockView, ImagePayload, ProjectFilePayload } from "../types";
import { BlockEditor } from "./BlockEditor";
import { CodeMirrorEditor } from "./CodeMirrorEditor";
import { ImagePreview } from "./ImagePreview";

export type EditorMode = "blocks" | "raw";

interface EditorPaneProps {
  hasProject: boolean;
  activeFilePath: string | null;
  dirty: boolean;
  editorMode: EditorMode;
  mcpUrl: string;
  fileData: ProjectFilePayload | null;
  imageData: ImagePayload | null;
  draftContent: string;
  fileLevelLock: ActiveLockView | null;
  currentFileLocks: ActiveLockView[];
  externalChangePending: boolean;
  lockedBlockOwners: Map<string, string>;
  hasPdf: boolean;
  initialScrollTop: number | null;
  t: Translations;
  onReloadFromDisk: () => void;
  onDismissExternalChange: () => void;
  onNewProject: () => void;
  onOpenFolder: () => void;
  onCloneRepo: () => void;
  onToggleMode: () => void;
  onBlockChange: (blockId: string, nextContent: string) => void;
  onReorderBlocks: (fromIndex: number, toIndex: number) => void;
  onSplitBlock: (blockId: string) => void;
  onRawChange: (nextContent: string) => void;
  onLocateLine: (line: number) => void;
  onScrollPositionChange?: (scrollTop: number) => void;
}

export function EditorPane({
  hasProject,
  activeFilePath,
  dirty,
  editorMode,
  mcpUrl,
  fileData,
  imageData,
  draftContent,
  fileLevelLock,
  currentFileLocks,
  externalChangePending,
  lockedBlockOwners,
  hasPdf,
  initialScrollTop,
  t,
  onReloadFromDisk,
  onDismissExternalChange,
  onNewProject,
  onOpenFolder,
  onCloneRepo,
  onToggleMode,
  onBlockChange,
  onReorderBlocks,
  onSplitBlock,
  onRawChange,
  onLocateLine,
  onScrollPositionChange,
}: EditorPaneProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [cursorLine, setCursorLine] = useState(1);
  const [rawScrollToLine, setRawScrollToLine] = useState<number | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);
  const appliedScrollForPathRef = useRef<string | null>(null);
  const rawTopLineRef = useRef<number>(1);
  const pendingBlockSyncLineRef = useRef<number | null>(null);

  const blocks = fileData?.blocks ?? [];
  const isCodeModeAiLocked = Boolean(
    fileData?.kind === "tex" && editorMode === "raw" && currentFileLocks.length > 0
  );
  const aiOwners = useMemo(
    () => Array.from(new Set(currentFileLocks.map((l) => l.owner))),
    [currentFileLocks]
  );

  // Ao voltar do Modo Código para o Modo Blocos, rola até o bloco da mesma linha
  useEffect(() => {
    if (editorMode !== "blocks" || pendingBlockSyncLineRef.current === null) return;
    const targetLine = pendingBlockSyncLineRef.current;
    pendingBlockSyncLineRef.current = null;
    requestAnimationFrame(() => {
      const container = editorBodyRef.current;
      if (!container) return;
      const slots = Array.from(
        container.querySelectorAll<HTMLElement>("[data-start-line]")
      );
      const match =
        slots.find((el) => {
          const start = Number(el.dataset.startLine);
          const end = Number(el.dataset.endLine ?? start);
          return targetLine >= start && targetLine <= end;
        }) ??
        slots.find((el) => Number(el.dataset.startLine) >= targetLine) ??
        slots[slots.length - 1];
      if (match) {
        const containerRect = container.getBoundingClientRect();
        const matchRect = match.getBoundingClientRect();
        container.scrollTop += matchRect.top - containerRect.top - 10;
      }
    });
  }, [editorMode, fileData?.path]);

  function handleToggleModeSynced() {
    if (editorMode === "blocks") {
      const container = editorBodyRef.current;
      if (container) {
        const containerRect = container.getBoundingClientRect();
        const slots = Array.from(
          container.querySelectorAll<HTMLElement>("[data-start-line]")
        );
        const firstVisible = slots.find(
          (el) => el.getBoundingClientRect().bottom >= containerRect.top + 8
        );
        if (firstVisible) {
          const line = Number(firstVisible.dataset.startLine);
          if (!Number.isNaN(line) && line > 0) {
            setRawScrollToLine(line);
          }
        }
      }
    } else {
      pendingBlockSyncLineRef.current = rawTopLineRef.current;
    }
    onToggleMode();
  }

  const documentLabels = useMemo(() => {
    const found = new Set<string>();
    const re = /\\label\{([^}\s]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(draftContent)) !== null) {
      if (m[1]) found.add(m[1]);
    }
    return Array.from(found);
  }, [draftContent]);

  useEffect(() => {
    if (
      initialScrollTop !== null &&
      fileData?.path &&
      appliedScrollForPathRef.current !== fileData.path &&
      editorBodyRef.current
    ) {
      appliedScrollForPathRef.current = fileData.path;
      requestAnimationFrame(() => {
        if (editorBodyRef.current) {
          editorBodyRef.current.scrollTop = initialScrollTop;
        }
      });
    }
  }, [fileData?.path, initialScrollTop]);

  // Ao carregar um arquivo novo, retrai automaticamente o Preâmbulo (tudo antes de \begin{document})
  useEffect(() => {
    const docStartIdx = blocks.findIndex((b) => b.content.trim() === "\\begin{document}");
    if (docStartIdx > 0) {
      const preambleIds = blocks.slice(0, docStartIdx).map((b) => b.id);
      setCollapsedIds(new Set(preambleIds));
    } else {
      setCollapsedIds(new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileData?.path]);
  const allCollapsed =
    blocks.length > 0 && blocks.every((b) => collapsedIds.has(b.id));

  function handleToggleCollapse(blockId: string) {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(blockId)) {
        next.delete(blockId);
      } else {
        next.add(blockId);
      }
      return next;
    });
  }

  function handleToggleAll() {
    if (allCollapsed) {
      setCollapsedIds(new Set());
    } else {
      setCollapsedIds(new Set(blocks.map((b) => b.id)));
    }
  }

  return (
    <section className="pane">
      <div className="pane-header">
        <span>
          {activeFilePath ?? t.editor} {dirty ? `• ${t.modified}` : ""}
        </span>
        {fileData?.kind === "tex" && (
          <div className="topbar-group">
            {editorMode === "blocks" && blocks.length > 0 && (
              <button className="btn btn-sm" onClick={handleToggleAll}>
                {allCollapsed ? t.expandAll : t.collapseAll}
              </button>
            )}
            {editorMode === "raw" && (
              <button
                type="button"
                className="btn btn-icon btn-sm"
                disabled={!hasPdf}
                title={t.locateInPdf}
                aria-label={t.locateInPdf}
                onClick={() => onLocateLine(cursorLine)}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="7" />
                  <circle cx="12" cy="12" r="2" />
                  <line x1="12" y1="2" x2="12" y2="5" />
                  <line x1="12" y1="19" x2="12" y2="22" />
                  <line x1="2" y1="12" x2="5" y2="12" />
                  <line x1="19" y1="12" x2="22" y2="12" />
                </svg>
              </button>
            )}
            <button
              type="button"
              className={`btn btn-icon btn-sm btn-mode-toggle${
                isCodeModeAiLocked ? " is-guided-target" : ""
              }`}
              title={editorMode === "blocks" ? t.codeMode : t.blocksMode}
              aria-label={editorMode === "blocks" ? t.codeMode : t.blocksMode}
              onClick={handleToggleModeSynced}
            >
              {editorMode === "blocks" ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="4 17 10 11 4 5" />
                  <line x1="12" y1="19" x2="20" y2="19" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="18" height="7" rx="1.5" />
                  <rect x="3" y="14" width="18" height="7" rx="1.5" />
                </svg>
              )}
            </button>
          </div>
        )}
      </div>

      {fileLevelLock && (
        <div className="file-lock-banner">
          Arquivo bloqueado pelo agente <strong>{fileLevelLock.owner}</strong> (TTL: 3 min de
          inatividade). Edição temporariamente desabilitada.
        </div>
      )}

      {externalChangePending && (
        <div className="external-change-banner" role="alert">
          <span>{t.externalChangeBanner}</span>
          <div className="external-change-actions">
            <button type="button" className="btn btn-sm btn-primary" onClick={onReloadFromDisk}>
              {t.reloadFromDiskBtn}
            </button>
            <button type="button" className="btn btn-sm" onClick={onDismissExternalChange}>
              {t.keepLocalDraftBtn}
            </button>
          </div>
        </div>
      )}

      <div
        ref={editorBodyRef}
        className="editor-body scroller"
        onScroll={(e) => onScrollPositionChange?.(e.currentTarget.scrollTop)}
      >
        {imageData ? (
          <ImagePreview image={imageData} />
        ) : !hasProject ? (
          <div className="welcome-hub">
            <div className="welcome-hero">
              <h2>{t.welcomeTitle}</h2>
              <p>{t.welcomeSubtitle}</p>
              <div className="welcome-actions">
                <button
                  type="button"
                  className="btn btn-primary welcome-primary-btn"
                  onClick={onNewProject}
                >
                  + {t.newProjectBtn}
                </button>
                <button type="button" className="btn" onClick={onOpenFolder}>
                  {t.openFolderBtn}
                </button>
                <button type="button" className="btn" onClick={onCloneRepo}>
                  {t.cloneRepoBtn}
                </button>
              </div>
            </div>

            <div className="welcome-tips-section">
              <div className="welcome-tips-title">{t.welcomeShortcutsTitle}</div>
              <div className="welcome-tips-grid">
                {t.welcomeTips.map((tip) => (
                  <div key={tip.title} className="welcome-tip-card">
                    <strong>{tip.title}</strong>
                    <span>{tip.desc}</span>
                  </div>
                ))}
              </div>
              <div className="welcome-mcp-line">
                MCP: <code>{mcpUrl}</code>
              </div>
            </div>
          </div>
        ) : !fileData ? (
          <div className="empty-state">
            <strong>{t.welcomeTitle}</strong>
            <span>
              {t.welcomeHint} MCP: <code>{mcpUrl}</code>.
            </span>
          </div>
        ) : fileData.kind === "tex" && editorMode === "blocks" ? (
          <BlockEditor
            blocks={blocks}
            lockedBlockOwners={lockedBlockOwners}
            collapsedIds={collapsedIds}
            hasPdf={hasPdf}
            extraLabels={documentLabels}
            locateLabel={t.locateInPdf}
            splitLabel={t.splitBlockBtn}
            onToggleCollapse={handleToggleCollapse}
            onBlockChange={onBlockChange}
            onReorderBlocks={onReorderBlocks}
            onSplitBlock={onSplitBlock}
            onLocateLine={onLocateLine}
          />
        ) : (
          <div className="code-mode-container">
            <CodeMirrorEditor
              value={draftContent}
              fileKind={fileData.kind}
              readOnly={Boolean(fileLevelLock) || isCodeModeAiLocked}
              showLineNumbers
              extraLabels={documentLabels}
              scrollToLine={rawScrollToLine}
              onChange={onRawChange}
              onCursorLineChange={setCursorLine}
              onTopLineChange={(line) => {
                rawTopLineRef.current = line;
              }}
            />

            {isCodeModeAiLocked && (
              <div className="code-mode-lock-overlay" role="dialog" aria-live="polite">
                <div className="code-mode-lock-arrow" aria-hidden="true">
                  <svg
                    width="36"
                    height="44"
                    viewBox="0 0 36 44"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 40 L18 6" />
                    <path d="M8 16 L18 5 L28 16" />
                  </svg>
                </div>

                <div className="code-mode-lock-card">
                  <div className="code-mode-lock-icon" aria-hidden="true">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" />
                    </svg>
                  </div>
                  <strong>{t.aiEditingCodeLockTitle}</strong>
                  <span className="code-mode-lock-owners">
                    {t.aiEditingCodeLockOwners(aiOwners.join(", "))}
                  </span>
                  <p>{t.aiEditingCodeLockHint}</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleToggleModeSynced}
                  >
                    {t.switchToBlocksModeBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
