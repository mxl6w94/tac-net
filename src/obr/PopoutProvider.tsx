import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { diffUnit, UnitPatch } from "../lancer/patch";
import { Store, StoreContext, Token } from "../store";
import { FromHub, HELLO_MS, SharedState, ToHub } from "./popout";

/** The store for a pop-out window. Everything goes through the Owlbear tab. */
export function PopoutProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SharedState>();
  const [lost, setLost] = useState(false);
  const latest = useRef<SharedState | undefined>(undefined);
  const hub = useRef<Window | null>(null);

  useEffect(() => {
    // Refreshing this window loses the opener. Then the background page, which
    // remembers this window, sends the state unasked and shows the way back.
    let page: Window | undefined;
    try {
      page = (window.opener as Window | null)?.parent;
    } catch {
      page = undefined;
    }
    const start = Date.now();
    let heard = start;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin) return;
      const m = e.data as FromHub;
      if (m?.tacnet !== "state") return;
      heard = Date.now();
      hub.current = e.source as Window;
      page = hub.current.parent;
      latest.current = m.state;
      setState(m.state);
      setLost(false);
    };
    const hello = () => {
      // Tac-Net's background page is one of the frames in the Owlbear tab.
      // Asking all of them also finds it again after Owlbear is refreshed.
      for (let i = 0; page && i < page.length; i++)
        page[i].postMessage(
          { tacnet: "hello" } satisfies ToHub,
          location.origin,
        );
      if (Date.now() - heard > HELLO_MS * 5) setLost(true);
    };
    window.addEventListener("message", onMessage);
    hello();
    const timer = setInterval(hello, HELLO_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  const store = useMemo<Store | null>(() => {
    if (!state) return null;
    const post = (m: ToHub) => hub.current?.postMessage(m, location.origin);
    return {
      ...state,
      async update(ids, fn) {
        const now = latest.current!;
        const units: [string, UnitPatch | null][] = [];
        const apply = (t: Token) => {
          if (!ids.includes(t.id)) return t;
          const unit = fn(t.unit, ids.indexOf(t.id));
          units.push([t.id, unit && t.unit ? diffUnit(t.unit, unit) : null]);
          return { ...t, unit };
        };
        // Show it at once. The saved version follows from Owlbear.
        latest.current = {
          ...now,
          tokens: now.tokens.map(apply),
          bench: now.bench.map(apply),
        };
        setState(latest.current);
        post({ tacnet: "units", units });
      },
      // The roster panel is never shown in this window.
      async place() {},
      saveToRoster(unit) {
        post({ tacnet: "roster", unit });
      },
      roll(roll) {
        post({ tacnet: "roll", roll });
      },
      async setCombat(combat) {
        post({ tacnet: "combat", combat });
      },
      async select(id) {
        post({ tacnet: "select", id });
      },
    };
  }, [state]);

  const dark = state?.dark ?? true;
  return (
    <div className={dark ? "app dark solid" : "app solid"}>
      {lost && (
        <p className="lost" role="alert">
          Not connected. Keep Owlbear open in the browser. If this does not
          clear, press Reload, or close this window and pop it out again.{" "}
          <button onClick={() => location.reload()}>Reload</button>
        </p>
      )}
      {!store && !lost && <p className="muted">Connecting to Owlbear...</p>}
      {store && (
        <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
      )}
    </div>
  );
}
