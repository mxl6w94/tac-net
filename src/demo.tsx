// Try Tac-Net without Owlbear: the real menu, panel and token overlay on fake tokens.
import OBR, { Curve, isCurve, isShape, isText, Item } from "@owlbear-rodeo/sdk";
import { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { buildOverlay } from "./background/overlay";
import { blankUnit, Unit } from "./lancer/unit";
import {
  addToRoster,
  allSheets,
  benchEntry,
  benchOf,
  isBench,
  updateRosterUnit,
  useRoster,
} from "./roster";
import { newId } from "./lancer/effects";
import { forOthers, LogEntry } from "./lancer/log";
import { SheetData } from "./lancer/sheetTypes";
import { Combat, isOpen, makeClock, Store, StoreContext, Token } from "./store";
import "./ui/app.css";
import { Panel } from "./ui/Panel";
import { Sheet } from "./ui/Sheet";
import { UnitMenu } from "./ui/UnitMenu";

// Item builders need a player ID, which only exists inside Owlbear.
Object.defineProperty(OBR.player, "id", { value: "demo" });

const DPI = 150;
const pilot: Unit = {
  ...blankUnit(),
  kind: "pc",
  name: "Kestrel",
  detail: "Long Goodbye / Everest",
  hp: 11,
  hpMax: 14,
  heat: 4,
  heatMax: 6,
  structure: 4,
  structureMax: 4,
  stress: 4,
  stressMax: 4,
};
const start: Token[] = [
  { id: "a", visible: true, name: "A", unit: pilot },
  {
    id: "b",
    visible: true,
    name: "B",
    unit: {
      ...pilot,
      name: "Lodestar",
      hp: 6,
      structure: 2,
      stress: 3,
      overshield: 3,
      heat: 1,
      effects: [
        { id: "e1", name: "Impaired", turns: 2 },
        { id: "e2", name: "Hidden", turns: 3, mode: "round", base: 1 },
        { id: "e3", name: "Tethered", note: "Stay within 3 of the Witch" },
        { id: "e4", name: "Prone" },
      ],
      acted: 1,
    },
  },
  {
    id: "c",
    visible: true,
    name: "C",
    unit: {
      ...blankUnit(),
      name: "Raider 1",
      detail: "T1 custom NPC",
      hp: 15,
      hpMax: 15,
      heatMax: 8,
      armor: 1,
    },
  },
  { id: "d", visible: true, name: "D" },
];

function Shape({ item }: { item: Item }) {
  const { x, y } = item.position;
  if (isCurve(item)) {
    const c = item as Curve;
    return (
      <polygon
        transform={`translate(${x} ${y})`}
        points={c.points.map((p) => `${p.x},${p.y}`).join(" ")}
        fill={c.style.fillColor}
        fillOpacity={c.style.fillOpacity}
      />
    );
  }
  if (isShape(item)) {
    const style = {
      fill: item.style.fillColor,
      fillOpacity: item.style.fillOpacity,
      stroke: item.style.strokeColor,
      strokeWidth: item.style.strokeWidth,
    };
    return item.shapeType === "CIRCLE" ? (
      <circle cx={x} cy={y} r={item.width / 2} {...style} />
    ) : (
      <rect x={x} y={y} width={item.width} height={item.height} {...style} />
    );
  }
  if (isText(item))
    return (
      <text
        x={x + Number(item.text.width) / 2}
        y={y + Number(item.text.height) / 2}
        fill="#fff"
        fontSize={item.text.style.fontSize}
        fontWeight={700}
        fontFamily="Roboto, Arial"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {item.text.plainText}
      </text>
    );
  return null;
}

function Demo() {
  const [tokens, setTokens] = useState(start);
  const latest = useRef(tokens);
  const [selection, setSelection] = useState(["a"]);
  const [combat, setCombat] = useState<Combat>({ round: 1 });
  const [role, setRole] = useState<Store["role"]>("GM");
  const [dark, setDark] = useState(true);
  const [sheet, setSheet] = useState<string>();
  const [log, setLog] = useState<LogEntry[]>([]);
  const roster = useRoster();
  const [saved, setSaved] = useState<Record<string, SheetData>>({});
  const store = useMemo<Store>(
    () => ({
      scene: true,
      bench: benchOf(roster, tokens, {}),
      sheets: allSheets(roster, saved),
      role,
      dark,
      tokens,
      selection,
      combat,
      // The player view shows what players would have been sent.
      log:
        role === "GM"
          ? log
          : log.flatMap(
              (e) =>
                forOthers(
                  e,
                  tokens.find((t) => t.unit?.name === e.unit)?.unit,
                ) ?? [],
            ),
      roll({ unitId, ...r }) {
        const unit = tokens.find((t) => t.id === unitId)?.unit?.name;
        setLog((all) => [
          ...all,
          { ...r, id: newId(), t: Date.now(), who: "You", unit },
        ]);
      },
      async update(ids, fn) {
        for (const id of ids.filter(isBench)) {
          const entry = benchEntry(id);
          const next = entry && fn(entry.unit, ids.indexOf(id));
          if (next) updateRosterUnit(entry.id, next);
        }
        latest.current = latest.current.map((t) =>
          ids.includes(t.id)
            ? { ...t, unit: fn(t.unit, ids.indexOf(t.id)) }
            : t,
        );
        setTokens(latest.current);
      },
      async place(ids, { unit, sheet }) {
        if (sheet && unit.sheet)
          setSaved((s) => ({ ...s, [unit.sheet!]: sheet }));
        await this.update(ids, (_, i) =>
          ids.length > 1 ? { ...unit, name: `${unit.name} ${i + 1}` } : unit,
        );
      },
      saveToRoster: (unit) =>
        addToRoster([
          { unit, sheet: unit.sheet ? saved[unit.sheet] : undefined },
        ]),
      async setCombat(c) {
        setCombat(c);
      },
      async select(id) {
        setSelection([id]);
      },
      openSheet: (id) => setSheet(id ?? "a"),
    }),
    [role, dark, tokens, selection, combat, roster, saved, log],
  );
  const frame = { width: 320, height: 640, borderRadius: 12 };
  const bg = { background: dark ? "#2b2e3b" : "#f1f3f9" };
  return (
    <StoreContext.Provider value={store}>
      <div
        style={{
          display: "flex",
          gap: 16,
          padding: 16,
          flexWrap: "wrap",
          minHeight: "100vh",
          background: "#59606f",
        }}
      >
        <div>
          <svg
            width={420}
            height={420}
            style={{ background: "#7d8796", borderRadius: 12 }}
          >
            {tokens.map((t, i) => {
              const center = {
                x: 110 + (i % 2) * 200,
                y: 110 + Math.floor(i / 2) * 200,
              };
              const shown = !!t.unit;
              return (
                <g
                  key={t.id}
                  onClick={(e) =>
                    setSelection(e.shiftKey ? [...selection, t.id] : [t.id])
                  }
                  style={{ cursor: "pointer" }}
                >
                  <circle
                    cx={center.x}
                    cy={center.y}
                    r={DPI / 2}
                    fill="#3c4657"
                    stroke={selection.includes(t.id) ? "#fff" : "#262d3a"}
                    strokeWidth={4}
                  />
                  {shown &&
                    buildOverlay(
                      {
                        id: t.id,
                        visible: true,
                        center,
                        width: DPI,
                        height: DPI,
                      },
                      t.unit!,
                      DPI,
                      makeClock(tokens, combat.round),
                      role === "PLAYER" && !isOpen(t.unit!, "vitals"),
                    ).map((o) => <Shape key={o.id} item={o} />)}
                </g>
              );
            })}
          </svg>
          <div
            className={dark ? "app dark" : "app"}
            style={{ height: "auto", display: "flex", gap: 6 }}
          >
            <button onClick={() => setRole(role === "GM" ? "PLAYER" : "GM")}>
              View: {role}
            </button>
            <button onClick={() => setDark(!dark)}>
              Theme: {dark ? "dark" : "light"}
            </button>
          </div>
        </div>
        {[<UnitMenu key="m" />, <Panel key="p" />].map((node, i) => (
          <div
            key={i}
            className={dark ? "app dark" : "app"}
            style={{ ...frame, ...bg }}
          >
            {node}
          </div>
        ))}
        {sheet && (
          <div
            className={dark ? "app dark" : "app"}
            style={{ ...frame, ...bg, width: 760 }}
          >
            <Sheet unitId={sheet} onPick={setSheet} />
          </div>
        )}
      </div>
    </StoreContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<Demo />);
