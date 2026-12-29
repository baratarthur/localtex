import { useEffect, useRef, useState } from "react";
import type { TexBlock } from "../types";
import { CodeMirrorEditor } from "./CodeMirrorEditor";

interface BlockEditorProps {
  blocks: TexBlock[];
  lockedBlockOwners: Map<string, string>;
  collapsedIds: Set<string>;
  hasPdf: boolean;
  spellcheck: boolean;
  language: string;
  extraLabels: string[];
  locateLabel: string;
  splitLabel: string;
  onToggleCollapse: (blockId: string) => void;
  onBlockChange: (blockId: string, nextContent: string) => void;
  onReorderBlocks: (fromIndex: number, toIndex: number) => void;
  onSplitBlock: (blockId: string) => void;
  onLocateLine: (line: number) => void;
}

type Zone = "preamble" | "body" | "after" | "boundary";

function getBlockZone(index: number, docStartIdx: number, docEndIdx: number): Zone {
  if (docStartIdx < 0) return "body";
  if (index === docStartIdx || index === docEndIdx) return "boundary";
  if (index < docStartIdx) return "preamble";
  if (docEndIdx >= 0 && index > docEndIdx) return "after";
  return "body";
}

export function BlockEditor({
  blocks,
  lockedBlockOwners,
  collapsedIds,
  hasPdf,
  spellcheck,
  language,
  extraLabels,
  locateLabel,
  splitLabel,
  onToggleCollapse,
  onBlockChange,
  onReorderBlocks,
  onSplitBlock,
  onLocateLine,
}: BlockEditorProps) {
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const draggingRef = useRef<number | null>(null);
  const dropTargetRef = useRef<number | null>(null);
  const onReorderRef = useRef(onReorderBlocks);
  onReorderRef.current = onReorderBlocks;

  const docStartIdx = blocks.findIndex((b) => b.content.trim() === "\\begin{document}");
  const docEndIdx = blocks.findIndex((b) => b.content.trim() === "\\end{document}");

  function canDropOn(fromIdx: number, targetIdx: number): boolean {
    if (fromIdx === targetIdx) return false;
    const fromZone = getBlockZone(fromIdx, docStartIdx, docEndIdx);
    const targetZone = getBlockZone(targetIdx, docStartIdx, docEndIdx);
    if (fromZone === "boundary" || targetZone === "boundary") return false;
    return fromZone === targetZone;
  }

  // Pointer-based drag & drop (evita conflito com o handler nativo de arquivos do Tauri v2/WebView2)
  useEffect(() => {
    if (draggingIndex === null) return;

    const onPointerMove = (e: PointerEvent) => {
      const fromIdx = draggingRef.current;
      if (fromIdx === null) return;

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const slot = el?.closest<HTMLElement>("[data-block-index]");
      if (!slot) return;

      const targetIdx = Number(slot.dataset.blockIndex);
      if (Number.isNaN(targetIdx)) return;

      if (canDropOn(fromIdx, targetIdx)) {
        dropTargetRef.current = targetIdx;
        setDropTargetIndex(targetIdx);
      } else if (targetIdx === fromIdx) {
        dropTargetRef.current = null;
        setDropTargetIndex(null);
      }
    };

    const finishDrag = () => {
      const fromIdx = draggingRef.current;
      const toIdx = dropTargetRef.current;
      if (fromIdx !== null && toIdx !== null && canDropOn(fromIdx, toIdx)) {
        onReorderRef.current(fromIdx, toIdx);
      }
      draggingRef.current = null;
      dropTargetRef.current = null;
      setDraggingIndex(null);
      setDropTargetIndex(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draggingIndex, docStartIdx, docEndIdx]);

  function startPointerDrag(e: React.PointerEvent, index: number, isLocked: boolean) {
    if (isLocked || e.button !== 0) return;
    e.preventDefault();
    draggingRef.current = index;
    dropTargetRef.current = null;
    setDraggingIndex(index);
    setDropTargetIndex(null);
  }

  return (
    <div className={`blocks-list ${draggingIndex !== null ? "is-dragging-block" : ""}`}>
      {blocks.map((block, index) => {
        const zone = getBlockZone(index, docStartIdx, docEndIdx);

        // \begin{document} e \end{document} são marcadores estruturais fixos (não arrastáveis)
        if (zone === "boundary") {
          return (
            <div key={block.id} className="document-boundary-marker">
              <code>{block.content.trim()}</code>
            </div>
          );
        }

        const lockedBy = lockedBlockOwners.get(block.id);
        const isCollapsed = collapsedIds.has(block.id);
        const isPreamble = zone === "preamble";
        const isLocked = Boolean(lockedBy);
        const kindLabel =
          block.kind.type === "paragraph" ? "Parágrafo" : `\\begin{${block.kind.name}}`;
        const firstLine = block.content.split("\n").find((l) => l.trim().length > 0) ?? "";

        const isDragging = draggingIndex === index;
        const isDropTarget =
          dropTargetIndex === index &&
          draggingIndex !== null &&
          canDropOn(draggingIndex, index);

        return (
          <div
            key={block.id}
            data-block-index={index}
            data-block-id={block.id}
            className={`block-slot ${isDropTarget ? "drop-target" : ""}`}
          >
            {docStartIdx > 0 && index === 0 && (
              <div className="blocks-section-divider">Preâmbulo</div>
            )}

            <div
              className={`block-card ${isLocked ? "locked" : ""} ${isCollapsed ? "collapsed" : ""} ${isPreamble ? "preamble" : ""} ${isDragging ? "dragging" : ""}`}
            >
              <div className="block-card-header">
                <div className="block-header-left">
                  <button
                    type="button"
                    className={`drag-handle ${isLocked ? "disabled" : ""}`}
                    disabled={isLocked}
                    title={
                      isLocked
                        ? `Bloqueado por ${lockedBy} — não pode ser realocado`
                        : "Arraste para reordenar este bloco"
                    }
                    onPointerDown={(e) => startPointerDrag(e, index, isLocked)}
                  >
                    ⋮⋮
                  </button>

                  <button
                    type="button"
                    className="block-collapse-btn"
                    aria-expanded={!isCollapsed}
                    title={isCollapsed ? "Expandir bloco" : "Retrair bloco"}
                    onClick={() => onToggleCollapse(block.id)}
                  >
                    <span className="block-chevron">{isCollapsed ? "▸" : "▾"}</span>
                    <span>
                      {kindLabel} • L{block.start_line}–{block.end_line} • {block.id}
                    </span>
                  </button>
                </div>

                <div className="block-header-actions">
                  {lockedBy && <span className="lock-badge">Bloqueado por {lockedBy}</span>}
                  {!isPreamble &&
                    !isLocked &&
                    block.kind.type === "paragraph" &&
                    /\n\s*\n/.test(block.content.trim()) && (
                      <button
                        type="button"
                        className="btn btn-sm block-split-btn"
                        title={splitLabel}
                        onClick={() => onSplitBlock(block.id)}
                      >
                        ✂ {splitLabel}
                      </button>
                    )}
                  {!isPreamble && (
                    <button
                      type="button"
                      className="btn btn-icon btn-sm block-locate-btn"
                      disabled={!hasPdf}
                      title={locateLabel}
                      aria-label={locateLabel}
                      onClick={() => onLocateLine(block.start_line)}
                    >
                      <svg
                        width="13"
                        height="13"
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
                </div>
              </div>

              {isCollapsed ? (
                <button
                  type="button"
                  className="block-collapsed-preview"
                  onClick={() => onToggleCollapse(block.id)}
                >
                  {firstLine || "(bloco vazio)"}
                </button>
              ) : (
                <CodeMirrorEditor
                  value={block.content}
                  fileKind="tex"
                  readOnly={isLocked}
                  autoHeight
                  spellcheck={spellcheck}
                  language={language}
                  extraLabels={extraLabels}
                  onChange={(next) => onBlockChange(block.id, next)}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
