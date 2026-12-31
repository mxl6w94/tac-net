import OBR from "@owlbear-rodeo/sdk";
import { newId } from "../lancer/effects";
import { forOthers, LogEntry, readEntry, Rolled } from "../lancer/log";
import { addToLog, loadPopups } from "../logStore";
import { Token } from "../store";

const CHANNEL = "com.tac-net/roll";

/** Log a roll here and send it to everyone else. */
export async function postRoll({ unitId, ...roll }: Rolled, tokens: Token[]) {
  const token = tokens.find((t) => t.id === unitId);
  const unit = token?.unit;
  const entry: LogEntry = {
    ...roll,
    id: newId() + newId(),
    t: Date.now(),
    who: await OBR.player.getName(),
    ...(unit && { unit: unit.name }),
  };
  addToLog(OBR.room.id, entry);
  const shared = forOthers(
    entry,
    unit && { ...unit, hidden: unit.hidden || !token!.visible },
  );
  if (shared)
    await OBR.broadcast.sendMessage(
      CHANNEL,
      JSON.parse(JSON.stringify(shared)),
      {
        destination: "REMOTE",
      },
    );
}

/** Run in the background page, which is always open. */
export function receiveRolls() {
  OBR.broadcast.onMessage(CHANNEL, ({ data }) => {
    const entry = readEntry(data);
    if (!entry) return;
    addToLog(OBR.room.id, entry);
    if (!loadPopups()) return;
    // Everyday actions such as Boost only go in the log.
    if (entry.kind === "use" && !entry.text) return;
    const name = entry.unit ?? entry.who;
    const total = entry.kind === "use" ? "" : `, ${entry.total}`;
    OBR.notification
      .show(
        `${name}: ${entry.title}${total}${entry.result ? `. ${entry.result}` : ""}`,
        entry.kind === "structure" || entry.kind === "overheat"
          ? "WARNING"
          : "INFO",
      )
      .catch(console.error);
  });
}
