import { useEffect } from "react";
import type { AppLanguage, ThemeMode, Translations } from "../i18n/translations";
import type { UserPreferences } from "../types";

interface PreferencesDialogProps {
  open: boolean;
  preferences: UserPreferences;
  t: Translations;
  onChange: (next: UserPreferences) => void;
  onClose: () => void;
}

export function PreferencesDialog({
  open,
  preferences,
  t,
  onChange,
  onClose,
}: PreferencesDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prefs-dialog-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="conflict-dialog-content">
          <h3 id="prefs-dialog-title">{t.preferencesTitle}</h3>

          <label className="dialog-field">
            <span>{t.themeLabel}</span>
            <select
              className="select"
              value={preferences.theme}
              onChange={(e) =>
                onChange({ ...preferences, theme: e.target.value as ThemeMode })
              }
            >
              <option value="system">{t.themeSystem}</option>
              <option value="light">{t.themeLight}</option>
              <option value="dark">{t.themeDark}</option>
              <option value="eye-fatigue">{t.themeEyeFatigue}</option>
            </select>
          </label>

          <label className="dialog-field">
            <span>{t.languageLabel}</span>
            <select
              className="select"
              value={preferences.language}
              onChange={(e) =>
                onChange({ ...preferences, language: e.target.value as AppLanguage })
              }
            >
              <option value="pt-BR">Português (BR)</option>
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </label>

          <label className="dialog-checkbox-row">
            <input
              type="checkbox"
              checked={preferences.spellcheck}
              onChange={(e) =>
                onChange({ ...preferences, spellcheck: e.target.checked })
              }
            />
            <span>{t.spellcheckLabel}</span>
          </label>

          <div className="conflict-actions">
            <button type="button" className="btn btn-primary" onClick={onClose}>
              {t.close}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
