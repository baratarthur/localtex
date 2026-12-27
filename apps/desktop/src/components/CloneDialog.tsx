import { useEffect, useRef, useState } from "react";
import { pickProjectFolder } from "../api";

interface CloneDialogProps {
  open: boolean;
  cloning: boolean;
  error: string | null;
  onClose: () => void;
  onClone: (url: string, destParent: string) => Promise<void>;
}

export function CloneDialog({
  open,
  cloning,
  error,
  onClose,
  onClone,
}: CloneDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [url, setUrl] = useState("");
  const [destParent, setDestParent] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      setUrl("");
    }
  }, [open]);

  async function handleChooseFolder() {
    const folder = await pickProjectFolder();
    if (folder) setDestParent(folder);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim() || !destParent.trim() || cloning) return;
    await onClone(url.trim(), destParent.trim());
  }

  return (
    <dialog
      ref={dialogRef}
      className="conflict-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!cloning) onClose();
      }}
    >
      <form className="conflict-dialog-content" onSubmit={(e) => void handleSubmit(e)}>
        <h3>Clonar repositório do GitHub</h3>
        <p>
          Cole o link HTTPS ou SSH do repositório e escolha a pasta onde ele será baixado.
        </p>

        <label className="dialog-field">
          <span>URL do repositório</span>
          <input
            className="create-input"
            type="text"
            autoFocus
            placeholder="https://github.com/usuario/meu-artigo.git"
            value={url}
            disabled={cloning}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>

        <label className="dialog-field">
          <span>Pasta de destino</span>
          <div className="dialog-folder-row">
            <input
              className="create-input"
              type="text"
              placeholder="Selecione uma pasta no computador..."
              value={destParent}
              disabled={cloning}
              onChange={(e) => setDestParent(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm"
              disabled={cloning}
              onClick={() => void handleChooseFolder()}
            >
              Escolher
            </button>
          </div>
        </label>

        {error && <div className="git-inline-error">{error}</div>}

        <div className="conflict-actions">
          <button type="button" className="btn" disabled={cloning} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!url.trim() || !destParent.trim() || cloning}
          >
            {cloning ? "Clonando..." : "Clonar e Abrir"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
