import { useEffect, useState } from "react";
import { LogEntry, MAX_LOG } from "./lancer/log";

/** The rolls this browser has seen, one list per room. */
const key = (room: string) => `tac-net/log/${room}`;

export function loadLog(room: string): LogEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key(room)) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}
export function addToLog(room: string, entry: LogEntry) {
  const log = loadLog(room);
  if (log.some((e) => e.id === entry.id)) return;
  localStorage.setItem(
    key(room),
    JSON.stringify([...log, entry].slice(-MAX_LOG)),
  );
  // "storage" only fires in other frames, so tell this one too.
  window.dispatchEvent(new Event("tac-net-log"));
}
export function onLogChange(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener("tac-net-log", fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener("tac-net-log", fn);
  };
}
export function useLog(room: string) {
  const [log, setLog] = useState(() => loadLog(room));
  useEffect(() => {
    const read = () => setLog(loadLog(room));
    read();
    return onLogChange(read);
  }, [room]);
  return log;
}

const POPUPS = "tac-net/popups";
export const loadPopups = () => localStorage.getItem(POPUPS) !== "0";
export function usePopups(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(loadPopups);
  return [
    on,
    (next) => {
      localStorage.setItem(POPUPS, next ? "1" : "0");
      setOn(next);
    },
  ];
}
