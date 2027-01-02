import { useEffect, useState } from "react";
import type { Translations } from "../i18n/translations";
import type { Diagnostic, SyncTexPosition } from "../types";
import { PdfViewer } from "./PdfViewer";

const ZOOM_STEPS = [0.5, 0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];

interface PreviewPaneProps {
  pdfUrl: string | null;
  pdfBytes: Uint8Array | null;
  pdfFileName: string;
  compiling: boolean;
  compileFailed: boolean;
  syncTarget: SyncTexPosition | null;
  jumpSeq: number;
  diagnostics: Diagnostic[];
  rawLog: string;
  t: Translations;
}

export function PreviewPane({
  pdfUrl,
  pdfBytes,
  pdfFileName,
  compiling,
  compileFailed,
  syncTarget,
  jumpSeq,
  diagnostics,
  rawLog,
  t,
}: PreviewPaneProps) {
  const [logsOpen, setLogsOpen] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [scale, setScale] = useState(1.0);
  const [fitWidthSeq, setFitWidthSeq] = useState(0);
  const [numPages, setNumPages] = useState(0);
  const [visiblePage, setVisiblePage] = useState(1);

  useEffect(() => {
    if (!pdfBytes) {
      setNumPages(0);
      setVisiblePage(1);
    }
  }, [pdfBytes]);

  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const hasLogs = Boolean(rawLog.trim()) || diagnostics.length > 0;
  const showingPdf = Boolean(pdfBytes) && !compileFailed && !logsOpen;
  const showingLogs = logsOpen || compileFailed;
  const zoomDisabled = !showingPdf;

  function handleZoomIn() {
    const next = ZOOM_STEPS.find((step) => step > scale + 0.001);
    setScale(next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]);
  }

  function handleZoomOut() {
    for (let i = ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
      if (ZOOM_STEPS[i] < scale - 0.001) {
        setScale(ZOOM_STEPS[i]);
        return;
      }
    }
    setScale(ZOOM_STEPS[0]);
  }

  function handleZoomReset() {
    setScale(1.0);
  }

  function handleFitWidth() {
    setFitWidthSeq((prev) => prev + 1);
  }

  async function handleCopyLogs() {
    const textToCopy = rawLog.trim()
      ? rawLog
      : diagnostics
          .map(
            (d) =>
              `[${d.severity.toUpperCase()}] ${
                d.file ? `${d.file}${d.line ? `:${d.line}` : ""} — ` : d.line ? `L${d.line} — ` : ""
              }${d.message}`
          )
          .join("\n");
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedLogs(true);
      window.setTimeout(() => setCopiedLogs(false), 1800);
    } catch {
      // ignora se clipboard não estiver disponível
    }
  }

  function handleDownloadPdf() {
    if (!pdfUrl || compileFailed) return;
    const link = document.createElement("a");
    link.href = pdfUrl;
    link.download = pdfFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <section className="pane">
      <div className="pane-header">
        <span className="preview-header-title">
          {t.pdfPreview}
          {pdfBytes && !compileFailed && numPages > 0 ? (
            <span className="pdf-page-badge">{t.pdfPageOf(visiblePage, numPages)}</span>
          ) : null}
        </span>

        <div className="topbar-group">
          <div className="pdf-zoom-group" role="group" aria-label="Zoom">
            <button
              type="button"
              className="btn btn-icon btn-sm pdf-zoom-btn"
              disabled={zoomDisabled || scale <= ZOOM_STEPS[0]}
              title={t.zoomOutTitle}
              aria-label={t.zoomOutTitle}
              onClick={handleZoomOut}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <button
              type="button"
              className="btn btn-sm pdf-zoom-readout"
              disabled={zoomDisabled}
              title={t.zoomResetTitle}
              aria-label={t.zoomResetTitle}
              onClick={handleZoomReset}
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm pdf-zoom-btn"
              disabled={zoomDisabled || scale >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
              title={t.zoomInTitle}
              aria-label={t.zoomInTitle}
              onClick={handleZoomIn}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm pdf-zoom-btn"
              disabled={zoomDisabled}
              title={t.fitWidthTitle}
              aria-label={t.fitWidthTitle}
              onClick={handleFitWidth}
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
                <polyline points="8 7 3 12 8 17" />
                <polyline points="16 7 21 12 16 17" />
                <line x1="3" y1="12" x2="21" y2="12" />
              </svg>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-icon btn-sm"
            disabled={!pdfUrl || compileFailed}
            title={t.downloadPdfTitle}
            aria-label={t.downloadPdfTitle}
            onClick={handleDownloadPdf}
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
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
          <button
            type="button"
            className={`btn btn-icon btn-sm ${logsOpen ? "btn-primary" : ""}`}
            aria-pressed={logsOpen}
            title={
              diagnostics.length > 0
                ? `${t.logsBtn} (${diagnostics.length})`
                : t.logsBtn
            }
            aria-label={t.logsBtn}
            onClick={() => setLogsOpen((prev) => !prev)}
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
              <line x1="4" y1="6" x2="20" y2="6" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="18" x2="20" y2="18" />
            </svg>
            {(errorCount > 0 || compileFailed) && (
              <span className="logs-error-dot" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="preview-area">
        {showingLogs ? (
          <div
            className={`diagnostics-panel diagnostics-panel-full scroller${
              compileFailed ? " is-error-state" : ""
            }`}
          >
            {compileFailed ? (
              <div className="compile-error-banner" role="alert">
                <div className="compile-error-banner-body">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <div>
                    <strong>{t.compileErrorTitle}</strong>
                    <p>{t.compileErrorSubtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  disabled={!hasLogs}
                  title={copiedLogs ? t.copyLogsCopied : t.copyLogsBtn}
                  aria-label={copiedLogs ? t.copyLogsCopied : t.copyLogsBtn}
                  onClick={() => void handleCopyLogs()}
                >
                  {copiedLogs ? (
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
                      <polyline points="20 6 9 17 4 12" />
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
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                  )}
                </button>
              </div>
            ) : (
              <div className="logs-toolbar">
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  disabled={!hasLogs}
                  title={copiedLogs ? t.copyLogsCopied : t.copyLogsBtn}
                  aria-label={copiedLogs ? t.copyLogsCopied : t.copyLogsBtn}
                  onClick={() => void handleCopyLogs()}
                >
                  {copiedLogs ? (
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
                      <polyline points="20 6 9 17 4 12" />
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
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                  )}
                </button>
              </div>
            )}

            {diagnostics.length > 0 &&
              diagnostics.map((d, idx) => (
                <div
                  key={`${d.file ?? "log"}-${d.line ?? idx}-${idx}`}
                  className={`diag-item ${d.severity === "error" ? "error" : ""}`}
                >
                  <strong>[{d.severity.toUpperCase()}]</strong>{" "}
                  {d.file
                    ? `${d.file}${d.line ? `:${d.line}` : ""} — `
                    : d.line
                      ? `L${d.line} — `
                      : ""}
                  {d.message}
                </div>
              ))}

            {rawLog.trim() ? (
              <pre className={`raw-log-output${compileFailed ? " is-error" : ""}`}>
                {rawLog}
              </pre>
            ) : diagnostics.length === 0 ? (
              <div className="empty-state">
                <span>{t.noLogsYet}</span>
              </div>
            ) : null}
          </div>
        ) : pdfBytes ? (
          <PdfViewer
            pdfBytes={pdfBytes}
            scale={scale}
            fitWidthSeq={fitWidthSeq}
            syncTarget={syncTarget}
            jumpSeq={jumpSeq}
            renderErrorMessage={t.pdfRenderError}
            onScaleChange={setScale}
            onNumPagesChange={setNumPages}
            onVisiblePageChange={setVisiblePage}
          />
        ) : (
          <div className="empty-state">
            <span>{t.compileHint}</span>
          </div>
        )}

        {compiling && showingPdf && (
          <div className="preview-compiling-pill" role="status" aria-live="polite">
            <span className="preview-spinner" aria-hidden="true" />
            <span>{t.compiling}</span>
          </div>
        )}

        {compiling && !showingPdf && !logsOpen && (
          <div className="preview-loading-overlay" role="status" aria-live="polite">
            <div className="preview-loading-card">
              <span className="preview-spinner" aria-hidden="true" />
              <span>{t.compiling}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
