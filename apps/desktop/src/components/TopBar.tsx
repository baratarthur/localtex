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
  mcpUrl: string;
  t: Translations;
  onChangeCompiler: (compiler: CompilerKind) => void;
  onDiscard: () => void;
  onSave: () => void;
  onCompile: () => void;
}

export function TopBar({
  activeProjectName,
  hasProject,
  compiler,
  dirty,
  fileLocked,
  compiling,
  mcpUrl,
  t,
  onChangeCompiler,
  onDiscard,
  onSave,
  onCompile,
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

        <button
          className="mcp-pill"
          title={t.mcpTitle}
          onClick={() => void handleCopyMcp()}
        >
          <span className="mcp-pill-dot" />
          {copiedMcp ? t.mcpCopied : mcpUrl}
        </button>
      </div>
    </header>
  );
}
