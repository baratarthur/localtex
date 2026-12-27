import { useState } from "react";
import type { ImagePayload } from "../types";

interface ImagePreviewProps {
  image: ImagePayload;
}

export function ImagePreview({ image }: ImagePreviewProps) {
  const [copiedLatex, setCopiedLatex] = useState(false);

  async function handleCopyIncludeGraphics() {
    try {
      await navigator.clipboard.writeText(
        `\\includegraphics[width=0.8\\textwidth]{${image.path}}`
      );
      setCopiedLatex(true);
      window.setTimeout(() => setCopiedLatex(false), 1800);
    } catch {
      // ignora se clipboard não estiver disponível
    }
  }

  return (
    <div className="image-preview-pane">
      <img
        src={`data:${image.mime_type};base64,${image.data_base64}`}
        alt={image.path}
      />
      <div className="topbar-group">
        <code>{image.path}</code>
        <button className="btn" onClick={() => void handleCopyIncludeGraphics()}>
          {copiedLatex ? "Copiado!" : "Copiar \\includegraphics"}
        </button>
      </div>
    </div>
  );
}
