import { useEffect, useState } from "react";

/** A player's own choice, kept in their browser. */
const KEY = "tac-net/show-npcs";

export function loadShowNpcs(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function saveShowNpcs(show: boolean) {
  localStorage.setItem(KEY, show ? "1" : "0");
  // "storage" only fires in other frames, so tell this one too.
  window.dispatchEvent(new Event("tac-net-settings"));
}

export function onSettingsChange(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener("tac-net-settings", fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener("tac-net-settings", fn);
  };
}

export function useShowNpcs() {
  const [show, setShow] = useState(loadShowNpcs);
  useEffect(() => onSettingsChange(() => setShow(loadShowNpcs())), []);
  return show;
}
