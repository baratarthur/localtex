import { useEffect, useState } from "react";
import type { Translations } from "../i18n/translations";
import type { ActiveLockView, ImagePayload, ProjectFilePayload } from "../types";
import { BlockEditor } from "./BlockEditor";
import { CodeMirrorEditor } from "./CodeMirrorEditor";
import { ImagePreview } from "./ImagePreview";

export type EditorMode = "blocks" | "raw";

interface EditorPaneProps {
  activeFilePath: string | null;
  dirty: boolean;
  editorMode: EditorMode;
  mcpUrl: string;
  fileData: ProjectFilePayload | null;
  imageData: ImagePayload | null;
  draftContent: string;
  fileLevelLock: ActiveLockView | null;
  lockedBlockOwners: Map<string, string>;
  t: Translations;
  onToggleMode: () => void;
  onBlockChange: (blockId: string, nextContent: string) => void;
  onReorderBlocks: (fromIndex: number, toIndex: number) => void;
  onRawChange: (nextContent: string) => void;
}

export function EditorPane({
  activeFilePath,
  dirty,
  editorMode,
  mcpUrl,
  fileData,
  imageData,
  draftContent,
  fileLevelLock,
  lockedBlockOwners,
  t,
  onToggleMode,
  onBlockChange,
  onReorderBlocks,
  onRawChange,
}: EditorPaneProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());

  const blocks = fileData?.blocks ?? [];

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
            <button
              type="button"
              className="btn btn-icon btn-sm"
              title={editorMode === "blocks" ? t.codeMode : t.blocksMode}
              aria-label={editorMode === "blocks" ? t.codeMode : t.blocksMode}
              onClick={onToggleMode}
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

      <div className="editor-body scroller">
        {imageData ? (
          <ImagePreview image={imageData} />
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
            onToggleCollapse={handleToggleCollapse}
            onBlockChange={onBlockChange}
            onReorderBlocks={onReorderBlocks}
          />
        ) : (
          <CodeMirrorEditor
            value={draftContent}
            fileKind={fileData.kind}
            readOnly={Boolean(fileLevelLock)}
            showLineNumbers
            onChange={onRawChange}
          />
        )}
      </div>
    </section>
  );
}
