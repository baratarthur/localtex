interface DropOverlayProps {
  visible: boolean;
  targetFolder: string;
}

export function DropOverlay({ visible, targetFolder }: DropOverlayProps) {
  if (!visible) return null;

  return (
    <div className="drop-overlay" aria-live="polite">
      <div className="drop-overlay-card">
        <strong>Solte para importar no projeto</strong>
        <span>
          Destino: <code>{targetFolder ? `${targetFolder}/` : "raiz do projeto"}</code>
        </span>
        <span className="drop-overlay-hint">
          Aceita arquivos LaTeX (.tex, .bib, .sty, .cls, .bst), imagens e pastas (recursivo).
        </span>
      </div>
    </div>
  );
}
