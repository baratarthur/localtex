import { useEffect } from "react";
import type { Translations } from "../i18n/translations";

interface AboutDialogProps {
  open: boolean;
  t: Translations;
  onClose: () => void;
}

export function AboutDialog({ open, t, onClose }: AboutDialogProps) {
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
      aria-labelledby="about-dialog-title"
      onClick={onClose}
    >
      <div className="modal-card modal-card-wide" onClick={(e) => e.stopPropagation()}>
        <div className="conflict-dialog-content about-dialog-body scroller">
          <div>
            <h3 id="about-dialog-title">{t.aboutTitle}</h3>
            <p>{t.aboutSubtitle}</p>
          </div>

          <section className="about-section">
            <h4>{t.aboutShortcutsHeading}</h4>
            <ul className="about-list">
              {t.aboutShortcuts.map((item) => (
                <li key={item.key}>
                  <code className="about-key">{item.key}</code>
                  <span>{item.desc}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="about-section">
            <h4>{t.aboutIconsHeading}</h4>
            <ul className="about-list">
              {t.aboutIcons.map((item) => (
                <li key={item.icon}>
                  <code className="about-key">{item.icon}</code>
                  <span>{item.desc}</span>
                </li>
              ))}
            </ul>
          </section>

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
