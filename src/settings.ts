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

/** The character sheet window. */
export interface WindowSettings {
  dock: "left" | "center" | "right";
  scale: number;
  width: number;
  height: number;
  unitId?: string;
}
const WINDOW_KEY = "tac-net/window";
const WINDOW_DEFAULTS: WindowSettings = {
  dock: "left",
  scale: 1.25,
  width: 480,
  height: 680,
};

export function loadWindow(): WindowSettings {
  try {
    return {
      ...WINDOW_DEFAULTS,
      ...JSON.parse(localStorage.getItem(WINDOW_KEY) ?? "{}"),
    };
  } catch {
    return WINDOW_DEFAULTS;
  }
}

export function saveWindow(patch: Partial<WindowSettings>) {
  localStorage.setItem(
    WINDOW_KEY,
    JSON.stringify({ ...loadWindow(), ...patch }),
  );
  window.dispatchEvent(new Event("tac-net-settings"));
}

export function useWindow() {
  const [settings, setSettings] = useState(loadWindow);
  useEffect(() => onSettingsChange(() => setSettings(loadWindow())), []);
  return settings;
}
