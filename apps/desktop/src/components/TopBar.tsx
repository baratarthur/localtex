import { useState } from "react";
import type { Translations } from "../i18n/translations";
import type { CompilerKind } from "../types";

interface TopBarProps {
  activeProjectName: string | null;
  hasProject: boolean;
  compiler: CompilerKind;
  dirty: boolean;
  fileLocked: boolean;
  compiling: boolean;
  focusMode: boolean;
  autoCompileEnabled: boolean;
  mcpUrl: string;
  t: Translations;
  onChangeCompiler: (compiler: CompilerKind) => void;
  onDiscard: () => void;
  onSave: () => void;
  onCompile: () => void;
  onToggleFocusMode: () => void;
  onToggleAutoCompile: () => void;
}

export function TopBar({
  activeProjectName,
  hasProject,
  compiler,
  dirty,
  fileLocked,
  compiling,
  focusMode,
  autoCompileEnabled,
  mcpUrl,
  t,
  onChangeCompiler,
  onDiscard,
  onSave,
  onCompile,
  onToggleFocusMode,
  onToggleAutoCompile,
}: TopBarProps) {
  const [copiedMcp, setCopiedMcp] = useState(false);

  async function handleCopyMcp() {
    try {
      await navigator.clipboard.writeText(mcpUrl);
      setCopiedMcp(true);
      window.setTimeout(() => setCopiedMcp(false), 1800);
    } catch {
      // ignora se clipboard não estiver disponível
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-group">
        <div className="brand">
          <span className="brand-dot" />
          LocalTeX
        </div>

        {activeProjectName && (
          <span className="project-name-label" title={activeProjectName}>
            {activeProjectName}
          </span>
        )}
      </div>

      <div className="topbar-group">
        <select
          className="select"
          aria-label="Compiler"
          value={compiler}
          onChange={(e) => onChangeCompiler(e.target.value as CompilerKind)}
        >
          <option value="tectonic">Tectonic (Rust)</option>
          <option value="latexmk">latexmk (TeX Live / MiKTeX)</option>
        </select>

        <button
          className="btn"
          disabled={!dirty}
          title={t.discardTitle}
          onClick={onDiscard}
        >
          {t.discard}
        </button>

        <button
          className="btn btn-icon"
          disabled={!dirty || fileLocked}
          title={t.saveTitle}
          aria-label={t.saveTitle}
          onClick={onSave}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
            <polyline points="17 21 17 13 7 13 7 21" />
            <polyline points="7 3 7 8 15 8" />
          </svg>
        </button>

        <button
          className="btn btn-primary"
          disabled={!hasProject || compiling}
          onClick={onCompile}
        >
          {compiling ? t.compiling : t.compile}
        </button>

        {focusMode && (
          <button
            type="button"
            className={`btn btn-sm ${autoCompileEnabled ? "btn-primary" : ""}`}
            aria-pressed={autoCompileEnabled}
            title={t.autoCompileBtn}
            onClick={onToggleAutoCompile}
          >
            ⚡ {t.autoCompileBtn}
          </button>
        )}

        <button
          type="button"
          className={`btn btn-icon ${focusMode ? "btn-primary" : ""}`}
          aria-pressed={focusMode}
          title={focusMode ? t.exitFocusModeBtn : t.focusModeBtn}
          aria-label={focusMode ? t.exitFocusModeBtn : t.focusModeBtn}
          onClick={onToggleFocusMode}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {focusMode ? (
              <>
                <polyline points="4 14 10 14 10 20" />
                <polyline points="20 10 14 10 14 4" />
                <line x1="14" y1="10" x2="21" y2="3" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </>
            ) : (
              <>
                <polyline points="15 3 21 3 21 9" />
                <polyline points="9 21 3 21 3 15" />
                <line x1="21" y1="3" x2="14" y2="10" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </>
            )}
          </svg>
        </button>

        {!focusMode && (
          <button
            className="mcp-pill"
            title={t.mcpTitle}
            onClick={() => void handleCopyMcp()}
          >
            <span className="mcp-pill-dot" />
            {copiedMcp ? t.mcpCopied : mcpUrl}
          </button>
        )}
      </div>
    </header>
  );
}
