import { useState } from "react";
import type { Translations } from "../i18n/translations";
import type { Diagnostic } from "../types";

interface PreviewPaneProps {
  pdfUrl: string | null;
  pdfFileName: string;
  diagnostics: Diagnostic[];
  rawLog: string;
  t: Translations;
}

export function PreviewPane({
  pdfUrl,
  pdfFileName,
  diagnostics,
  rawLog,
  t,
}: PreviewPaneProps) {
  const [logsOpen, setLogsOpen] = useState(false);

  const errorCount = diagnostics.filter((d) => d.severity === "error").length;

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
        <span>{t.pdfPreview}</span>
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
        ) : pdfUrl ? (
          <iframe className="pdf-frame" title="Preview PDF" src={pdfUrl} />
        ) : (
          <div className="empty-state">
            <span>{t.compileHint}</span>
          </div>
        )}
      </div>
    </section>
  );
}
