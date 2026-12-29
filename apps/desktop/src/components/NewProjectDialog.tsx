import { useEffect, useState } from "react";
import { pickProjectFolder, pickTemplateFile } from "../api";
import type { Translations } from "../i18n/translations";
import type { ProjectTemplate } from "../types";

interface NewProjectDialogProps {
  open: boolean;
  creating: boolean;
  error: string | null;
  t: Translations;
  onClose: () => void;
  onCreate: (params: {
    parentDir: string;
    projectName: string;
    template: ProjectTemplate;
    sourceFile: string | null;
  }) => Promise<void>;
}

export function NewProjectDialog({
  open,
  creating,
  error,
  t,
  onClose,
  onCreate,
}: NewProjectDialogProps) {
  const [projectName, setProjectName] = useState("");
  const [parentDir, setParentDir] = useState("");
  const [template, setTemplate] = useState<ProjectTemplate>("blank");
  const [sourceFile, setSourceFile] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !creating) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, creating, onClose]);

  if (!open) return null;

  const canSubmit =
    !creating &&
    projectName.trim().length > 0 &&
    parentDir.trim().length > 0 &&
    (template !== "from-file" || sourceFile.trim().length > 0);

  async function handleChooseFolder() {
    const folder = await pickProjectFolder();
    if (folder) setParentDir(folder);
  }

  async function handleChooseTemplateFile() {
    const file = await pickTemplateFile();
    if (file) setSourceFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    await onCreate({
      parentDir: parentDir.trim(),
      projectName: projectName.trim(),
      template,
      sourceFile: template === "from-file" ? sourceFile.trim() : null,
    });
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !creating) onClose();
      }}
    >
      <form
        className="modal-card conflict-dialog-content"
        onSubmit={(e) => void handleSubmit(e)}
      >
        <h3 id="new-project-title">{t.newProjectTitle}</h3>

        <div className="dialog-field">
          <label htmlFor="np-name">{t.projectNameLabel}</label>
          <input
            id="np-name"
            className="create-input"
            type="text"
            autoFocus
            placeholder={t.projectNamePlaceholder}
            value={projectName}
            disabled={creating}
            onChange={(e) => setProjectName(e.target.value)}
          />
        </div>

        <div className="dialog-field">
          <label htmlFor="np-parent">{t.parentFolderLabel}</label>
          <div className="dialog-folder-row">
            <input
              id="np-parent"
              className="create-input"
              type="text"
              placeholder="..."
              value={parentDir}
              disabled={creating}
              onChange={(e) => setParentDir(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm"
              disabled={creating}
              onClick={() => void handleChooseFolder()}
            >
              {t.chooseFolderBtn}
            </button>
          </div>
        </div>

        <div className="dialog-field">
          <label htmlFor="np-template">{t.templateLabel}</label>
          <select
            id="np-template"
            className="select"
            value={template}
            disabled={creating}
            onChange={(e) => setTemplate(e.target.value as ProjectTemplate)}
          >
            <option value="blank">{t.templateBlank}</option>
            <option value="ieee">{t.templateIeee}</option>
            <option value="acm">{t.templateAcm}</option>
            <option value="sbc">{t.templateSbc}</option>
            <option value="from-file">{t.templateFromFile}</option>
          </select>
        </div>

        {template === "from-file" && (
          <div className="dialog-field">
            <label htmlFor="np-source">{t.templateFileLabel}</label>
            <div className="dialog-folder-row">
              <input
                id="np-source"
                className="create-input"
                type="text"
                placeholder=".tex / .zip"
                value={sourceFile}
                disabled={creating}
                onChange={(e) => setSourceFile(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={creating}
                onClick={() => void handleChooseTemplateFile()}
              >
                {t.chooseTemplateFileBtn}
              </button>
            </div>
          </div>
        )}

        {error && <div className="dialog-error">{error}</div>}

        <div className="conflict-actions">
          <button
            type="button"
            className="btn"
            disabled={creating}
            onClick={onClose}
          >
            {t.cancelBtn}
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!canSubmit}
          >
            {creating ? t.creatingProjectBtn : t.createProjectBtn}
          </button>
        </div>
      </form>
    </div>
  );
}
