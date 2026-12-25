// Temporary experiments for the character sheet. Remove once it is built.
import OBR from "@owlbear-rodeo/sdk";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./ui/app.css";

const ID = "com.tac-net/lab";
const PAGE = `${import.meta.env.BASE_URL}lab.html`;
const TEST_KEY = "com.tac-net/storage-test";
const SIZES = [4, 8, 15, 30, 60, 120];
const isPopout = location.hash === "#popout";

/** Write bigger and bigger test values, read each back, then remove them. */
async function measure(
  write: (value: string | undefined) => Promise<void>,
  read: () => Promise<unknown>,
) {
  let best = 0;
  let stop = "no limit reached";
  try {
    for (const kb of SIZES) {
      const value = "x".repeat(kb * 1024);
      await write(value);
      await new Promise((r) => setTimeout(r, 700));
      if ((await read()) !== value) {
        stop = `${kb} KB was not kept`;
        break;
      }
      best = kb;
    }
  } catch (e) {
    stop = e instanceof Error ? e.message : JSON.stringify(e);
  } finally {
    await write(undefined).catch(() => {});
  }
  return `${best} KB worked (${stop})`;
}

function Popout() {
  const [text, setText] = useState("Connecting...");
  useEffect(() => {
    // Ask every Tac-Net frame in the Owlbear tab. The background one answers.
    const page = (window.opener as Window | null)?.parent;
    if (!page) {
      setText("NOT CONNECTED: the browser cut the link to Owlbear.");
      return;
    }
    let last = 0;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.units === undefined) return;
      last = Date.now();
      setText(`CONNECTED. Units on the map: ${e.data.units}`);
    };
    window.addEventListener("message", onMessage);
    const timer = setInterval(() => {
      for (let i = 0; i < page.length; i++)
        page[i].postMessage("tac-net-lab", location.origin);
      if (last && Date.now() - last > 4000) setText("CONNECTION LOST");
    }, 1000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", onMessage);
    };
  }, []);
  return (
    <div className="stack">
      <strong>Pop-out test</strong>
      <p>{text}</p>
      <p className="muted">
        Drag and resize this window. Then close the test panel in Owlbear and
        check that this still says CONNECTED.
      </p>
    </div>
  );
}

function Lab() {
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);
  const [results, setResults] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const start = useRef({ x: 0, y: 0, w: 0, h: 0 });
  useEffect(() => OBR.onReady(() => setReady(true)), []);

  const dock = async (where: "left" | "center" | "right") => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const screenW = await OBR.viewport.getWidth();
    await OBR.popover.close(ID);
    await OBR.popover.open({
      id: ID,
      url: PAGE,
      width: w,
      height: h,
      anchorReference: "POSITION",
      anchorPosition: {
        left:
          where === "left"
            ? 16
            : where === "right"
              ? screenW - w - 80
              : (screenW - w) / 2,
        top: 90,
      },
      disableClickAway: true,
    });
  };

  const testStorage = async () => {
    setBusy(true);
    setResults(["Testing the room..."]);
    const room = await measure(
      (v) => OBR.room.setMetadata({ [TEST_KEY]: v }),
      async () => (await OBR.room.getMetadata())[TEST_KEY],
    );
    setResults([`Room: ${room}`, "Testing the scene..."]);
    const scene = await measure(
      (v) => OBR.scene.setMetadata({ [TEST_KEY]: v }),
      async () => (await OBR.scene.getMetadata())[TEST_KEY],
    );
    setResults([`Room: ${room}`, `Scene: ${scene}`]);
    setBusy(false);
  };

  if (!ready) return <p>Waiting for Owlbear...</p>;
  return (
    <div className="stack" style={{ zoom: scale }}>
      <header>
        <div className="title">
          <strong>Window and storage test</strong>
        </div>
        <button onClick={() => OBR.popover.close(ID)}>Close</button>
      </header>
      <strong>1. Snap</strong>
      <div className="buttons">
        <button onClick={() => dock("left")}>Left</button>
        <button onClick={() => dock("center")}>Center</button>
        <button onClick={() => dock("right")}>Right</button>
      </div>
      <strong>2. Text size</strong>
      <div className="buttons">
        {[1, 1.25, 1.5, 2].map((s) => (
          <button
            key={s}
            aria-pressed={scale === s}
            onClick={() => setScale(s)}
          >
            {s * 100}%
          </button>
        ))}
      </div>
      <strong>3. Pop out</strong>
      <button
        onClick={() =>
          window.open(`${PAGE}#popout`, "tac-net-lab", "width=420,height=300")
        }
      >
        Open in its own window
      </button>
      <strong>4. Storage</strong>
      <button disabled={busy} onClick={testStorage}>
        {busy ? "Testing..." : "Test storage (about 10 seconds)"}
      </button>
      {results.map((r) => (
        <p key={r}>{r}</p>
      ))}
      <div
        title="Drag to resize"
        style={{
          position: "fixed",
          right: 0,
          bottom: 0,
          width: 28,
          height: 28,
          cursor: "nwse-resize",
          touchAction: "none",
          background: "linear-gradient(135deg, transparent 50%, #c8323c 50%)",
        }}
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
          OBR.popover.setWidth(ID, Math.max(260, s.w + e.screenX - s.x));
          OBR.popover.setHeight(ID, Math.max(240, s.h + e.screenY - s.y));
        }}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <div className="app dark" style={{ background: "#2b2e3b" }}>
    {isPopout ? <Popout /> : <Lab />}
  </div>,
);
