import { useCallback, useEffect, useRef, useState } from "react";

interface UsePaneResizeResult {
  sidebarWidth: number;
  editorRatio: number;
  isResizing: boolean;
  startSidebarResize: (e: React.MouseEvent) => void;
  startEditorResize: (
    e: React.MouseEvent,
    container: HTMLElement | null,
    sidebarOpen: boolean
  ) => void;
}

const MIN_SIDEBAR = 160;
const MAX_SIDEBAR = 480;
const MIN_RATIO = 0.22;
const MAX_RATIO = 0.78;

export function usePaneResize(): UsePaneResizeResult {
  const [sidebarWidth, setSidebarWidth] = useState(240);
  const [editorRatio, setEditorRatio] = useState(0.54);
  const [isResizing, setIsResizing] = useState(false);

  const activeDragRef = useRef<
    | { kind: "sidebar"; startX: number; startWidth: number }
    | { kind: "editor"; left: number; availableWidth: number }
    | null
  >(null);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const drag = activeDragRef.current;
      if (!drag) return;

      if (drag.kind === "sidebar") {
        const next = Math.min(
          MAX_SIDEBAR,
          Math.max(MIN_SIDEBAR, drag.startWidth + (e.clientX - drag.startX))
        );
        setSidebarWidth(Math.round(next));
      } else {
        const relX = e.clientX - drag.left;
        const ratio = Math.min(
          MAX_RATIO,
          Math.max(MIN_RATIO, relX / Math.max(1, drag.availableWidth))
        );
        setEditorRatio(ratio);
      }
    };

    const onMouseUp = () => {
      if (!activeDragRef.current) return;
      activeDragRef.current = null;
      setIsResizing(false);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  const startSidebarResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      activeDragRef.current = {
        kind: "sidebar",
        startX: e.clientX,
        startWidth: sidebarWidth,
      };
      setIsResizing(true);
    },
    [sidebarWidth]
  );

  const startEditorResize = useCallback(
    (e: React.MouseEvent, container: HTMLElement | null, sidebarOpen: boolean) => {
      e.preventDefault();
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const sidebarOffset = sidebarOpen ? sidebarWidth + 6 : 36;
      const left = rect.left + sidebarOffset;
      const availableWidth = rect.width - sidebarOffset - 6;
      activeDragRef.current = {
        kind: "editor",
        left,
        availableWidth,
      };
      setIsResizing(true);
    },
    [sidebarWidth]
  );

  return {
    sidebarWidth,
    editorRatio,
    isResizing,
    startSidebarResize,
    startEditorResize,
  };
}
