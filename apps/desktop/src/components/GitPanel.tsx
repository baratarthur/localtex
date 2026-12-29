import { useCallback, useEffect, useState } from "react";
import {
  gitCheckoutBranch,
  gitCommit,
  gitConnectRemote,
  gitCreateBranch,
  gitDiscard,
  gitInit,
  gitPull,
  gitPush,
  gitSetIdentity,
  gitStage,
  gitStatus,
  gitUnstage,
} from "../api";
import type { Translations } from "../i18n/translations";
import type { GitStatusSummary } from "../types";

interface GitPanelProps {
  projectId: string | null;
  editorDirty: boolean;
  t: Translations;
  onStatusMessage: (msg: string) => void;
  onRepoChanged: () => Promise<void>;
}

export function GitPanel({
  projectId,
  editorDirty,
  t,
  onStatusMessage,
  onRepoChanged,
}: GitPanelProps) {
  const [summary, setSummary] = useState<GitStatusSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [commitMsg, setCommitMsg] = useState("");
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [connectUrl, setConnectUrl] = useState("");
  const [identityOpen, setIdentityOpen] = useState(false);
  const [userNameInput, setUserNameInput] = useState("");
  const [userEmailInput, setUserEmailInput] = useState("");

  const refresh = useCallback(async () => {
    if (!projectId) {
      setSummary(null);
      return;
    }
    setLoading(true);
    try {
      const data = await gitStatus(projectId);
      setSummary(data);
      setUserNameInput(data.user_name ?? "");
      setUserEmailInput(data.user_email ?? "");
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setFeedback(null);
    void refresh();
  }, [refresh]);

  async function runAction(action: () => Promise<void>, successMsg: string, reloadFiles = false) {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      onStatusMessage(successMsg);
      await refresh();
      if (reloadFiles) {
        await onRepoChanged();
      }
    } catch (err) {
      const msg = String(err);
      setFeedback(msg);
      onStatusMessage(`Git: ${msg}`);
    } finally {
      setBusy(false);
    }
  }

  function handleCheckout(branch: string) {
    if (!projectId || !branch || branch === summary?.current_branch) return;
    if (editorDirty) {
      setFeedback(t.gitUnsavedBranchWarning);
      return;
    }
    void runAction(
      () => gitCheckoutBranch(projectId, branch),
      `Branch: ${branch}`,
      true
    );
  }

  function handleCreateBranch() {
    if (!projectId || !newBranchName.trim()) return;
    if (editorDirty) {
      setFeedback(t.gitUnsavedBranchWarning);
      return;
    }
    const name = newBranchName.trim();
    void runAction(
      async () => {
        await gitCreateBranch(projectId, name);
        setCreatingBranch(false);
        setNewBranchName("");
      },
      `Branch: ${name}`,
      true
    );
  }

  function handleCommit() {
    if (!projectId || !commitMsg.trim()) return;
    const msg = commitMsg.trim();
    void runAction(
      async () => {
        await gitCommit(projectId, msg);
        setCommitMsg("");
      },
      `Commit criado: "${msg}"`
    );
  }

  if (!projectId) {
    return (
      <div className="empty-state">
        <span>{t.gitOpenOrClone}</span>
      </div>
    );
  }

  if (loading && !summary) {
    return (
      <div className="empty-state">
        <span className="spinner" aria-label={t.gitLoading} />
        <span>{t.gitLoading}</span>
      </div>
    );
  }

  if (summary && !summary.is_repo) {
    return (
      <div className="git-panel scroller">
        <div className="empty-state">
          <strong>{t.gitNoRepoTitle}</strong>
          <span>{t.gitNoRepoHint}</span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              void runAction(() => gitInit(projectId), t.gitInitMain)
            }
          >
            {t.gitInitMain}
          </button>
        </div>

        <div className="git-section">
          <div className="git-section-header">
            <span>{t.gitConnectRemoteTitle}</span>
          </div>
          <p className="git-muted-hint">{t.gitConnectRemoteHint}</p>
          <input
            className="create-input"
            type="text"
            placeholder={t.gitRemoteUrlPlaceholder}
            value={connectUrl}
            disabled={busy}
            onChange={(e) => setConnectUrl(e.target.value)}
          />
          <input
            className="create-input"
            type="text"
            placeholder={t.gitUserNamePlaceholder}
            value={userNameInput}
            disabled={busy}
            onChange={(e) => setUserNameInput(e.target.value)}
          />
          <input
            className="create-input"
            type="email"
            placeholder={t.gitUserEmailPlaceholder}
            value={userEmailInput}
            disabled={busy}
            onChange={(e) => setUserEmailInput(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || !connectUrl.trim()}
            onClick={() =>
              void runAction(
                async () => {
                  await gitConnectRemote(
                    projectId,
                    connectUrl.trim(),
                    userNameInput,
                    userEmailInput
                  );
                  setConnectUrl("");
                },
                `Git: origin -> ${connectUrl.trim()}`
              )
            }
          >
            {t.gitConnectBtn}
          </button>
        </div>
      </div>
    );
  }

  const stagedFiles = summary?.changes.filter((c) => c.staged) ?? [];
  const unstagedFiles = summary?.changes.filter((c) => c.unstaged) ?? [];
  const ahead = summary?.ahead ?? 0;
  const behind = summary?.behind ?? 0;

  return (
    <div className="git-panel scroller">
      {/* Branch + Sync */}
      <div className="git-section">
        <div className="git-section-header">
          <span>{t.gitBranch}</span>
          <div className="topbar-group">
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              title={t.gitNewBranch}
              onClick={() => setCreatingBranch((v) => !v)}
            >
              {t.gitNewBranch}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              disabled={busy || loading}
              title={t.gitRefreshTitle}
              aria-label={t.gitRefreshTitle}
              onClick={() => void refresh()}
            >
              {loading || busy ? <span className="spinner spinner-sm" /> : "↻"}
            </button>
          </div>
        </div>

        <select
          className="select git-branch-select"
          aria-label={t.gitBranch}
          value={summary?.current_branch ?? ""}
          disabled={busy}
          onChange={(e) => handleCheckout(e.target.value)}
        >
          {(summary?.branches ?? []).map((b) => (
            <option key={b.name} value={b.name}>
              {b.name}
            </option>
          ))}
        </select>

        {creatingBranch && (
          <div className="create-bar git-branch-creator">
            <input
              className="create-input"
              autoFocus
              placeholder="feature/..."
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreateBranch();
                if (e.key === "Escape") setCreatingBranch(false);
              }}
            />
            <div className="create-bar-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCreatingBranch(false)}
              >
                {t.gitCancel}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!newBranchName.trim() || busy}
                onClick={handleCreateBranch}
              >
                {t.gitCreate}
              </button>
            </div>
          </div>
        )}

        <div className="git-sync-row">
          <button
            type="button"
            className={`btn btn-sm ${behind > 0 ? "btn-sync-pending" : ""}`}
            disabled={busy || editorDirty}
            title="git pull --ff-only (sem merge/rebase)"
            onClick={() =>
              void runAction(
                async () => {
                  await gitPull(projectId);
                },
                "Pull concluído.",
                true
              )
            }
          >
            ↓ Pull{behind > 0 ? ` (${behind})` : ""}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${ahead > 0 ? "btn-sync-pending" : ""}`}
            disabled={busy}
            title="Enviar commits locais para o GitHub"
            onClick={() =>
              void runAction(
                async () => {
                  await gitPush(projectId);
                },
                "Push concluído."
              )
            }
          >
            ↑ Push{ahead > 0 ? ` (${ahead})` : ""}
          </button>
        </div>
      </div>

      {feedback && <div className="git-inline-error">{feedback}</div>}

      {/* Commit box */}
      <div className="git-section">
        <textarea
          className="git-commit-input"
          rows={2}
          placeholder={t.gitCommitPlaceholder}
          value={commitMsg}
          disabled={busy}
          onChange={(e) => setCommitMsg(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-sm btn-primary git-commit-btn"
          disabled={busy || !commitMsg.trim() || stagedFiles.length === 0}
          onClick={handleCommit}
        >
          {t.gitCommitBtn(stagedFiles.length)}
        </button>
      </div>

      {/* Staged files */}
      <div className="git-section">
        <div className="git-section-header">
          <span>
            {t.gitStaged} ({stagedFiles.length})
          </span>
          {stagedFiles.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() =>
                void runAction(
                  () => gitUnstage(projectId, []),
                  t.gitUnstageAll
                )
              }
            >
              {t.gitUnstageAll}
            </button>
          )}
        </div>
        {stagedFiles.length === 0 ? (
          <span className="git-muted">{t.gitNoStaged}</span>
        ) : (
          <div className="git-changes-list">
            {stagedFiles.map((f) => (
              <div key={`staged:${f.path}`} className="git-change-row">
                <span className="git-change-path" title={f.path}>
                  <code className="git-code-badge staged">{f.code.trim() || "S"}</code>{" "}
                  {f.path}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => gitUnstage(projectId, [f.path]),
                      f.path
                    )
                  }
                >
                  −
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unstaged / Untracked files */}
      <div className="git-section">
        <div className="git-section-header">
          <span>
            {t.gitChanges} ({unstagedFiles.length})
          </span>
          {unstagedFiles.length > 0 && (
            <div className="topbar-group">
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => gitDiscard(projectId, []),
                    t.gitRevertAll,
                    true
                  )
                }
              >
                {t.gitRevertAll}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => gitStage(projectId, []),
                    t.gitStageAll
                  )
                }
              >
                {t.gitStageAll}
              </button>
            </div>
          )}
        </div>
        {unstagedFiles.length === 0 ? (
          <span className="git-muted">{t.gitCleanTree}</span>
        ) : (
          <div className="git-changes-list">
            {unstagedFiles.map((f) => (
              <div key={`unstaged:${f.path}`} className="git-change-row">
                <span className="git-change-path" title={f.path}>
                  <code className="git-code-badge">{f.untracked ? "U" : f.code.trim()}</code>{" "}
                  {f.path}
                </span>
                <div className="topbar-group">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => gitDiscard(projectId, [f.path]),
                        f.path,
                        true
                      )
                    }
                  >
                    ↶
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => gitStage(projectId, [f.path]),
                        f.path
                      )
                    }
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Commit tree / graph */}
      <div className="git-section">
        <div className="git-section-header">
          <span>{t.gitCommitTree}</span>
        </div>
        {!summary || summary.commits.length === 0 ? (
          <span className="git-muted">{t.gitNoCommits}</span>
        ) : (
          <div className="git-graph-list">
            {summary.commits.map((row, idx) => (
              <div key={`${row.short_hash ?? "edge"}-${idx}`} className="git-graph-row">
                <span className="git-graph-ascii">{row.graph}</span>
                {row.short_hash && (
                  <div className="git-commit-meta">
                    <div className="git-commit-top">
                      <code className="git-hash">{row.short_hash}</code>
                      {row.refs && <span className="git-ref-badge">{row.refs}</span>}
                    </div>
                    <div className="git-commit-subject" title={row.subject ?? ""}>
                      {row.subject}
                    </div>
                    <div className="git-commit-sub">
                      {row.author} • {row.relative_date}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Conectar remoto se o repo local ainda não tiver origin */}
      {summary && !summary.remote_url && (
        <div className="git-section">
          <div className="git-section-header">
            <span>{t.gitConnectRemoteTitle}</span>
          </div>
          <p className="git-muted-hint">{t.gitConnectRemoteHint}</p>
          <input
            className="create-input"
            type="text"
            placeholder={t.gitRemoteUrlPlaceholder}
            value={connectUrl}
            disabled={busy}
            onChange={(e) => setConnectUrl(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || !connectUrl.trim()}
            onClick={() =>
              void runAction(
                async () => {
                  await gitConnectRemote(projectId, connectUrl.trim());
                  setConnectUrl("");
                },
                `Git: origin -> ${connectUrl.trim()}`
              )
            }
          >
            {t.gitConnectBtn}
          </button>
        </div>
      )}

      {/* Identidade local (user.name / user.email) + remote */}
      <div className="git-section">
        <button
          type="button"
          className="git-identity-toggle"
          onClick={() => setIdentityOpen((v) => !v)}
        >
          <span>{identityOpen ? "▾" : "▸"} {t.gitIdentityTitle}</span>
        </button>
        {identityOpen && (
          <div className="git-identity-body">
            {summary?.remote_url && (
              <div className="git-remote-line" title={summary.remote_url}>
                <code>origin:</code> {summary.remote_url}
              </div>
            )}
            <input
              className="create-input"
              type="text"
              placeholder={t.gitUserNamePlaceholder}
              value={userNameInput}
              disabled={busy}
              onChange={(e) => setUserNameInput(e.target.value)}
            />
            <input
              className="create-input"
              type="email"
              placeholder={t.gitUserEmailPlaceholder}
              value={userEmailInput}
              disabled={busy}
              onChange={(e) => setUserEmailInput(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy || (!userNameInput.trim() && !userEmailInput.trim())}
              onClick={() =>
                void runAction(
                  () => gitSetIdentity(projectId, userNameInput, userEmailInput),
                  t.gitIdentitySaved
                )
              }
            >
              {t.gitSaveIdentityBtn}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
