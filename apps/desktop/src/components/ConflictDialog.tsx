import { useEffect, useRef, useState } from "react";
import type { ConflictStrategy } from "../types";

interface ConflictDialogProps {
  filePath: string | null;
  onResolve: (strategy: ConflictStrategy, applyToAll: boolean) => void;
}

export function ConflictDialog({ filePath, onResolve }: ConflictDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [applyToAll, setApplyToAll] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (filePath) {
      setApplyToAll(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [filePath]);

  function handleChoose(strategy: ConflictStrategy) {
    onResolve(strategy, applyToAll);
  }

  return (
    <dialog
      ref={dialogRef}
      className="conflict-dialog"
      onCancel={(e) => {
        e.preventDefault();
        handleChoose("skip");
      }}
    >
      <div className="conflict-dialog-content">
        <h3>Arquivo já existe</h3>
        <p>
          O arquivo <code>{filePath}</code> já existe no projeto. O que deseja fazer?
        </p>

        <label className="conflict-checkbox">
          <input
            type="checkbox"
            checked={applyToAll}
            onChange={(e) => setApplyToAll(e.target.checked)}
          />
          <span>Aplicar a todos os arquivos desta importação</span>
        </label>

        <div className="conflict-actions">
          <button className="btn" onClick={() => handleChoose("skip")}>
            Pular
          </button>
          <button className="btn" onClick={() => handleChoose("rename")}>
            Renomear
          </button>
          <button className="btn btn-primary" onClick={() => handleChoose("overwrite")}>
            Substituir
          </button>
        </div>
      </div>
    </dialog>
  );
}
