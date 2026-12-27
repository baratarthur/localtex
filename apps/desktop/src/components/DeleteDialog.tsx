import { useEffect } from "react";

interface DeleteDialogProps {
  target: { path: string; isDir: boolean } | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteDialog({ target, onCancel, onConfirm }: DeleteDialogProps) {
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, onCancel]);

  if (!target) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-dialog-title"
      onClick={onCancel}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="conflict-dialog-content">
          <h3 id="delete-dialog-title">Excluir {target.isDir ? "pasta" : "arquivo"}</h3>
          <p>
            Tem certeza que deseja excluir <code>{target.path}</code>?
            {target.isDir ? " Todo o conteúdo dentro desta pasta será removido." : ""}
          </p>

          <div className="conflict-actions">
            <button type="button" className="btn" onClick={onCancel}>
              Cancelar
            </button>
            <button type="button" className="btn btn-danger" autoFocus onClick={onConfirm}>
              Excluir
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
