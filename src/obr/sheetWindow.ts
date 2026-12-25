import OBR, { Popover } from "@owlbear-rodeo/sdk";
import { loadWindow, saveWindow, WindowSettings } from "../settings";

const ID = "com.tac-net/sheet";
const PAGE = `${import.meta.env.BASE_URL}sheet.html`;
const MARGIN = 16;
const TOOLBAR = 80;

async function layout(): Promise<Popover> {
  const s = loadWindow();
  const [screenW, screenH] = await Promise.all([
    OBR.viewport.getWidth(),
    OBR.viewport.getHeight(),
  ]);
  const width = Math.min(s.width, screenW - MARGIN * 2);
  const height = Math.min(s.height, screenH - 100);
  const left = {
    left: MARGIN,
    center: (screenW - width) / 2,
    right: screenW - width - TOOLBAR,
  }[s.dock];
  return {
    id: ID,
    url: PAGE,
    width,
    height,
    anchorReference: "POSITION",
    anchorPosition: { left: Math.max(MARGIN, left), top: 80 },
    disableClickAway: true,
  };
}

export const closeSheet = () => OBR.popover.close(ID);

const CHANNEL = "tac-net-sheet";

/** Run in the sheet: answer when another Tac-Net frame asks if it is open. */
export function answerWhenAsked() {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (e) => {
    if (e.data === "open?") channel.postMessage("yes");
  };
  return () => channel.close();
}

/** Owlbear reports an error for a window that is not open, so ask the sheet itself. */
const isOpen = () =>
  new Promise<boolean>((resolve) => {
    const channel = new BroadcastChannel(CHANNEL);
    const done = (open: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(open);
    };
    const timer = setTimeout(() => done(false), 200);
    channel.onmessage = (e) => {
      if (e.data === "yes") done(true);
    };
    channel.postMessage("open?");
  });

/** Show a unit's sheet, opening the window if it is not open yet. */
export async function openSheet(unitId?: string) {
  if (unitId) saveWindow({ unitId });
  if (!(await isOpen())) await OBR.popover.open(await layout());
}

/** Owlbear cannot move a window, so close it and open it in the new place. */
export async function moveSheet(dock: WindowSettings["dock"]) {
  saveWindow({ dock });
  // Work everything out first: closing the window stops the code running in it.
  const next = await layout();
  await closeSheet();
  await OBR.popover.open(next);
}

export function resizeSheet(width: number, height: number) {
  OBR.popover.setWidth(ID, width);
  OBR.popover.setHeight(ID, height);
}

export const popOut = (unitId?: string) =>
  window.open(
    `${PAGE}#popout=${unitId ?? ""}`,
    "tac-net-sheet",
    "width=720,height=820",
  );
