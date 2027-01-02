import { useCallback, useEffect, useMemo, useState } from "react";
import { listProjectHistory } from "../api";
import type { Translations } from "../i18n/translations";
import type { HistoryEntry } from "../types";

type AuthorFilter = "all" | "user" | "ai";

interface HistoryPanelProps {
  projectId: string | null;
  activeFilePath: string | null;
  refreshSeq: number;
  t: Translations;
  onSelectFile: (path: string) => void;
}

function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  if (isToday) {
    return `${hh}:${mm}`;
  }
  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mo} ${hh}:${mm}`;
}

export function HistoryPanel({
  projectId,
  activeFilePath,
  refreshSeq,
  t,
  onSelectFile,
}: HistoryPanelProps) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [authorFilter, setAuthorFilter] = useState<AuthorFilter>("all");
  const [onlyActiveFile, setOnlyActiveFile] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const loadHistory = useCallback(async () => {
    if (!projectId) {
      setEntries([]);
      return;
    }
    setLoading(true);
    try {
      const list = await listProjectHistory(projectId, 200);
      setEntries(list);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, refreshSeq]);

  const filteredEntries = useMemo(() => {
    return entries.filter((item) => {
      if (authorFilter === "user" && item.is_ai) return false;
      if (authorFilter === "ai" && !item.is_ai) return false;
      if (onlyActiveFile && activeFilePath && item.file_path !== activeFilePath) {
        return false;
      }
      return true;
    });
  }, [entries, authorFilter, onlyActiveFile, activeFilePath]);

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  if (!projectId) {
    return (
      <div className="empty-state">
        <span>{t.noProjectOpen}</span>
      </div>
    );
  }

  return (
    <div className="history-panel">
      <div className="history-toolbar">
        <div className="history-filters" role="group" aria-label={t.historyTab}>
          <button
            type="button"
            className={`history-filter-chip${authorFilter === "all" ? " active" : ""}`}
            onClick={() => setAuthorFilter("all")}
          >
            {t.historyFilterAll}
          </button>
          <button
            type="button"
            className={`history-filter-chip${authorFilter === "user" ? " active" : ""}`}
            onClick={() => setAuthorFilter("user")}
          >
            {t.historyFilterUser}
          </button>
          <button
            type="button"
            className={`history-filter-chip${authorFilter === "ai" ? " active" : ""}`}
            onClick={() => setAuthorFilter("ai")}
          >
            {t.historyFilterAi}
          </button>
        </div>

        <button
          type="button"
          className="btn btn-icon btn-sm"
          title={t.historyRefreshTitle}
          aria-label={t.historyRefreshTitle}
          onClick={() => void loadHistory()}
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
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </button>
      </div>

      {activeFilePath && (
        <div className="history-file-filter-row">
          <button
            type="button"
            className={`history-filter-chip${onlyActiveFile ? " active" : ""}`}
            onClick={() => setOnlyActiveFile((prev) => !prev)}
          >
            {t.historyOnlyActiveFile}
          </button>
        </div>
      )}

      <div className="history-list scroller">
        {loading && entries.length === 0 ? (
          <div className="empty-state">
            <span>{t.historyLoading}</span>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="empty-state">
            <span>{t.historyEmpty}</span>
          </div>
        ) : (
          filteredEntries.map((entry) => {
            const isExpanded = expandedIds.has(entry.id);
            const lineLabel =
              entry.start_line === entry.end_line
                ? `L${entry.start_line}`
                : `L${entry.start_line}–${entry.end_line}`;
            return (
              <div key={entry.id} className="history-card">
                <div className="history-card-header">
                  <span
                    className={`history-author-pill ${entry.is_ai ? "is-ai" : "is-user"}`}
                  >
                    {entry.is_ai ? (
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" />
                      </svg>
                    ) : null}
                    {entry.is_ai ? entry.author : t.historyAuthorYou}
                  </span>
                  <span className="history-time">{formatTimestamp(entry.timestamp_ms)}</span>
                  <span className="history-stats">
                    {entry.added_count > 0 && (
                      <span className="history-stat-added">+{entry.added_count}</span>
                    )}
                    {entry.removed_count > 0 && (
                      <span className="history-stat-removed">−{entry.removed_count}</span>
                    )}
                  </span>
                </div>

                <div className="history-card-meta">
                  <button
                    type="button"
                    className="history-file-btn"
                    title={`${t.historyOpenFileTitle}: ${entry.file_path}`}
                    onClick={() => onSelectFile(entry.file_path)}
                  >
                    {entry.file_path} · {lineLabel}
                  </button>
                  <button
                    type="button"
                    className="history-toggle-btn"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpanded(entry.id)}
                  >
                    {isExpanded ? "▾" : "▸"}
                  </button>
                </div>

                {isExpanded && (
                  <div className="history-diff">
                    {entry.hunks.map((hunk, idx) => (
                      <div key={`${entry.id}-hunk-${idx}`} className="history-diff-hunk">
                        <div className="history-diff-hunk-header">
                          @@ L{hunk.start_line}
                          {hunk.end_line > hunk.start_line ? `–${hunk.end_line}` : ""} @@
                        </div>
                        {hunk.removed.map((line, li) => (
                          <div
                            key={`${entry.id}-r-${idx}-${li}`}
                            className="history-diff-line removed"
                          >
                            − {line || " "}
                          </div>
                        ))}
                        {hunk.added.map((line, li) => (
                          <div
                            key={`${entry.id}-a-${idx}-${li}`}
                            className="history-diff-line added"
                          >
                            + {line || " "}
                          </div>
                        ))}
                      </div>
                    ))}
                    {entry.truncated && (
                      <div className="history-truncated-note">{t.historyTruncatedHint}</div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
