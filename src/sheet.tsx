import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ObrProvider } from "./obr/ObrProvider";
import { PopoutProvider } from "./obr/PopoutProvider";
import {
  answerWhenAsked,
  closeSheet,
  moveSheet,
  popOut,
  resizeSheet,
} from "./obr/sheetWindow";
import { saveWindow, useWindow, WindowSettings } from "./settings";
import "./ui/app.css";
import { Sheet } from "./ui/Sheet";

const popped = location.hash.match(/^#popout=(.*)$/);

function TextSize() {
  const { scale } = useWindow();
  return (
    <select
      aria-label="Text size"
      value={scale}
      onChange={(e) => saveWindow({ scale: Number(e.target.value) })}
    >
      {[1, 1.25, 1.5, 1.75, 2].map((s) => (
        <option key={s} value={s}>
          Text {s * 100}%
        </option>
      ))}
    </select>
  );
}

/** The sheet inside Owlbear, which can snap, resize and pop out. */
function Docked() {
  const { unitId, scale, dock } = useWindow();
  const leaving = useRef(false);
  useEffect(answerWhenAsked, []);
  useEffect(() => {
    // The new window finds Owlbear through this one, so stay until it says hello.
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.tacnet !== "hello") return;
      if (leaving.current) setTimeout(closeSheet, 500);
      leaving.current = false;
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return (
    <>
      <div style={{ zoom: scale }}>
        <Sheet
          unitId={unitId}
          onPick={(id) => saveWindow({ unitId: id })}
          controls={
            <div className="controls">
              <TextSize />
              <select
                aria-label="Window position"
                value={dock}
                onChange={(e) =>
                  moveSheet(e.target.value as WindowSettings["dock"])
                }
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
              <button
                title="Open in a separate window you can drag anywhere"
                onClick={() => {
                  leaving.current = !!popOut(unitId);
                }}
              >
                Pop out
              </button>
              <button aria-label="Close sheet" onClick={closeSheet}>
                ×
              </button>
            </div>
          }
        />
      </div>
      <ResizeCorner dock={dock} />
    </>
  );
}

function ResizeCorner({ dock }: { dock: WindowSettings["dock"] }) {
  const start = useRef({ x: 0, y: 0, w: 0, h: 0 });
  return (
    <div
      className="corner"
      title="Drag to resize"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = {
          x: e.screenX,
          y: e.screenY,
          w: window.innerWidth,
          h: window.innerHeight,
        };
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const s = start.current;
        resizeSheet(
          Math.max(320, s.w + e.screenX - s.x),
          Math.max(280, s.h + e.screenY - s.y),
        );
      }}
      onPointerUp={() => {
        saveWindow({ width: window.innerWidth, height: window.innerHeight });
        // Keep the right edge or the middle where it was.
        if (dock !== "left") moveSheet(dock);
      }}
    />
  );
}

function PoppedOut() {
  const { scale } = useWindow();
  const [unitId, setUnitId] = useState(popped?.[1]);
  return (
    <div style={{ zoom: scale }}>
      <Sheet
        unitId={unitId}
        onPick={(id) => {
          setUnitId(id);
          // So that a refresh comes back to the same character.
          history.replaceState(null, "", `#popout=${id}`);
        }}
        controls={
          <div className="controls">
            <TextSize />
            <button
              title="Refresh this window"
              onClick={() => location.reload()}
            >
              Reload
            </button>
          </div>
        }
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  popped ? (
    <PopoutProvider>
      <PoppedOut />
    </PopoutProvider>
  ) : (
    <ObrProvider>
      <Docked />
    </ObrProvider>
  ),
);
