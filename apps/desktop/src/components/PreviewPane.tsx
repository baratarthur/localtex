import { useState } from "react";
import type { Translations } from "../i18n/translations";
import type { Diagnostic } from "../types";

interface PreviewPaneProps {
  pdfUrl: string | null;
  pdfFileName: string;
  compiling: boolean;
  targetPage: number | null;
  jumpSeq: number;
  diagnostics: Diagnostic[];
  rawLog: string;
  t: Translations;
}

export function PreviewPane({
  pdfUrl,
  pdfFileName,
  compiling,
  targetPage,
  jumpSeq,
  diagnostics,
  rawLog,
  t,
}: PreviewPaneProps) {
  const [logsOpen, setLogsOpen] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);

  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const hasLogs = Boolean(rawLog.trim()) || diagnostics.length > 0;
  const iframeSrc = pdfUrl
    ? targetPage && targetPage > 0
      ? `${pdfUrl}#page=${targetPage}`
      : pdfUrl
    : null;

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
    if (!pdfUrl) return;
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
          {targetPage && pdfUrl ? (
            <span className="pdf-page-badge">{t.pdfPageBadge(targetPage)}</span>
          ) : null}
        </span>
        <div className="topbar-group">
          <button
            type="button"
            className="btn btn-icon btn-sm"
            disabled={!pdfUrl}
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
            {errorCount > 0 && <span className="logs-error-dot" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="preview-area">
        {logsOpen ? (
          <div className="diagnostics-panel diagnostics-panel-full scroller">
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
              <pre className="raw-log-output">{rawLog}</pre>
            ) : diagnostics.length === 0 ? (
              <div className="empty-state">
                <span>{t.noLogsYet}</span>
              </div>
            ) : null}
          </div>
        ) : iframeSrc ? (
          <iframe
            key={`${pdfUrl ?? "empty"}-${jumpSeq}`}
            className="pdf-frame"
            title="Preview PDF"
            src={iframeSrc}
          />
        ) : (
          <div className="empty-state">
            <span>{t.compileHint}</span>
          </div>
        )}

        {compiling && !logsOpen && (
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
