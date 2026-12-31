import { useState } from "react";
import { die } from "../lancer/dice";
import { rollRecharge } from "../lancer/rules";
import { SheetData } from "../lancer/sheetTypes";
import { Unit } from "../lancer/unit";
import { useStore } from "../store";

/** One d6 for the whole NPC, at the start of its turn. */
export function Recharge({
  unit,
  unitId,
  sheet,
  edit,
}: {
  unit: Unit;
  unitId: string;
  sheet: SheetData;
  edit: (fn: (u: Unit) => Unit) => void;
}) {
  const store = useStore();
  const [rolled, setRolled] = useState("");
  const all = sheet.features.flatMap(({ id, name, on }) =>
    on ? [{ id, name, on }] : [],
  );
  const spent = all.filter((r) => unit.gear[r.id]?.spent);
  if (all.length === 0) return null;
  return (
    <div className="buttons">
      <button
        disabled={spent.length === 0}
        title="At the start of its turn: one d6 for everything"
        onClick={() => {
          const roll = die(6);
          const back = spent.filter((r) => roll >= r.on);
          const result =
            back.length > 0
              ? `Available again: ${back.map((r) => r.name).join(", ")}.`
              : "Nothing recharged.";
          edit((u) => rollRecharge(u, all, roll));
          setRolled(`Rolled ${roll}. ${result}`);
          store.roll({
            unitId,
            title: "Recharge",
            kind: "recharge",
            total: roll,
            result,
          });
        }}
      >
        Roll recharge
      </button>
      <span role="status">{rolled}</span>
    </div>
  );
}
