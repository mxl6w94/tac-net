// Token overlay. Drawing approach adapted from Owl Trackers (GPL-3.0)
// by Seamus Finlayson, https://github.com/SeamusFinlayson/owl-trackers
import {
  AttachmentBehavior,
  buildCurve,
  buildShape,
  buildText,
  Item,
} from "@owlbear-rodeo/sdk";
import {
  hasActed,
  inDangerZone,
  isActive,
  isDestroyed,
  isMeltingDown,
} from "../lancer/rules";
import { byUrgency, findEffect } from "../lancer/effects";
import { Clock, timeLeft, timerLabel } from "../lancer/timers";
import { Unit } from "../lancer/unit";
import { createRoundedRectangle, getFillPortion } from "./mathHelpers";

export interface TokenBox {
  id: string;
  visible: boolean;
  center: { x: number; y: number };
  width: number;
  height: number;
}

const COLORS = {
  hp: "#c8323c",
  shield: "#4aa3df",
  heat: "#d9822b",
  danger: "#ff5a1f",
  structure: "#e0e4ee",
  stress: "#f2b134",
  empty: "#20232e",
  alert: "#d61f3a",
  acted: "#4b5163",
  harmful: "#8c2f4b",
  helpful: "#2f6690",
  custom: "#4b5163",
  hidden: "#1d1f28",
  going: "#1f8a57",
  turnChip: "#1d1f28",
  roundChip: "#a8740a",
};
const MAX_NAMES = 2;
const LOCKED: AttachmentBehavior[] = ["ROTATION", "VISIBLE", "COPY", "SCALE"];

/** Everything drawn on top of one token, in scene coordinates. */
export function buildOverlay(
  box: TokenBox,
  unit: Unit,
  dpi: number,
  clock: Clock,
  /** What players see on a token whose stats are hidden. */
  effectsOnly = false,
): Item[] {
  const s = dpi / 150;
  const items: Item[] = [];
  const left = box.center.x - box.width / 2 + 2 * s;
  const width = box.width - 4 * s;
  const id = () => `${box.id}/tac-net/${items.length}`;

  const strip = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    fill = 1,
    opacity = 0.85,
  ) =>
    items.push(
      buildCurve()
        .points(createRoundedRectangle(w, h, 4 * s, fill))
        .closed(true)
        .tension(0)
        .fillColor(color)
        .fillOpacity(opacity)
        .strokeWidth(0)
        .strokeOpacity(0)
        .position({ x, y })
        .attachedTo(box.id)
        .layer("ATTACHMENT")
        .locked(true)
        .disableHit(true)
        .disableAttachmentBehavior(LOCKED)
        .visible(box.visible)
        .id(id())
        .build(),
    );
  const text = (
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
  ) =>
    items.push(
      buildText()
        .textType("PLAIN")
        .plainText(value)
        .position({ x, y })
        .width(w)
        .height(h)
        .fontSize(size)
        .fontWeight(700)
        .fontFamily("Roboto, sans-serif")
        .fillColor("#ffffff")
        .textAlign("CENTER")
        .textAlignVertical("MIDDLE")
        .attachedTo(box.id)
        .layer("TEXT")
        .locked(true)
        .disableHit(true)
        .disableAttachmentBehavior(LOCKED)
        .visible(box.visible)
        .id(id())
        .build(),
    );

  // Effect names, below the token so they do not cover the art or the bars.
  const drawEffects = () => {
    const names = [
      ...byUrgency(unit.effects).map((e) => ({
        label: e.name,
        effect: e,
        color: !findEffect(e.name)
          ? COLORS.custom
          : findEffect(e.name)!.helpful
            ? COLORS.helpful
            : COLORS.harmful,
      })),
      ...(unit.burn > 0 && !effectsOnly
        ? [
            {
              label: `Burn ${unit.burn}`,
              color: COLORS.harmful,
              effect: undefined,
            },
          ]
        : []),
    ];
    const h = 17 * s;
    let below = box.center.y + box.height / 2 + 2 * s;
    names.slice(0, MAX_NAMES).forEach(({ label, color, effect }, i) => {
      const time = effect && timeLeft(effect, unit, clock);
      // Turns get a dark chip and rounds a gold one.
      const chip = time === undefined ? 0 : 30 * s;
      const extra = i === MAX_NAMES - 1 ? names.length - MAX_NAMES : 0;
      const fits = chip ? 14 : 18;
      const shown =
        label.length > fits ? `${label.slice(0, fits - 1)}…` : label;
      strip(left, below, width, h, color, 1, 0.9);
      text(
        extra > 0 ? `${shown}  +${extra}` : shown,
        left,
        below,
        width - chip,
        h,
        12 * s,
      );
      if (effect && time !== undefined) {
        const x = left + width - chip;
        strip(
          x,
          below,
          chip,
          h,
          effect.mode === "round" ? COLORS.roundChip : COLORS.turnChip,
        );
        text(timerLabel(effect, time), x, below, chip, h, 12 * s);
      }
      below += h + 2 * s;
    });
  };
  // Tags, from the top down. Most urgent first.
  const tagH = 18 * s;
  // Art for bigger mechs often leaves the top of a tall image empty, so start
  // no higher than the token is wide.
  let top =
    box.center.y + box.height / 2 - Math.min(box.height, box.width) + 2 * s;
  const tag = (label: string, color: string) => {
    strip(left, top, width, tagH, color, 1, 0.9);
    text(label, left, top, width, tagH, 13 * s);
    top += tagH + 2 * s;
  };
  if (effectsOnly) {
    if (isDestroyed(unit)) tag("DESTROYED", COLORS.alert);
    if (isActive(unit)) tag("TURN", COLORS.going);
    drawEffects();
    return items;
  }

  // Bars, from the bottom up.
  const barH = 20 * s;
  let y = box.center.y + box.height / 2 - 2 * s;
  const bar = (label: string, value: number, max: number, color: string) => {
    y -= barH;
    strip(left, y, width, barH, "#000000", 1, 0.7);
    if (value > 0)
      strip(left, y, width, barH, color, getFillPortion(value, max));
    text(label, left, y, width, barH, 16 * s);
    y -= 2 * s;
  };
  if (unit.heatMax > 0)
    bar(
      `${unit.heat}/${unit.heatMax}`,
      unit.heat,
      unit.heatMax,
      inDangerZone(unit) ? COLORS.danger : COLORS.heat,
    );
  bar(
    `${unit.hp}${unit.overshield > 0 ? `+${unit.overshield}` : ""}/${unit.hpMax}`,
    unit.hp,
    unit.hpMax,
    unit.overshield > 0 ? COLORS.shield : COLORS.hp,
  );

  // Pips: structure on the left, stress on the right.
  const pip = 12 * s;
  const pips = (value: number, max: number, color: string, right: boolean) => {
    if (max <= 1) return;
    for (let i = 0; i < Math.min(max, 6); i++) {
      const offset = pip / 2 + i * (pip + 2 * s);
      items.push(
        buildShape()
          .shapeType(right ? "CIRCLE" : "RECTANGLE")
          .width(pip)
          .height(pip)
          .fillColor(i < value ? color : COLORS.empty)
          .fillOpacity(i < value ? 1 : 0.7)
          .strokeColor("#000000")
          .strokeOpacity(0.8)
          .strokeWidth(1.5 * s)
          .position(
            right
              ? { x: left + width - offset, y: y - pip / 2 }
              : { x: left + offset - pip / 2, y: y - pip },
          )
          .attachedTo(box.id)
          .layer("ATTACHMENT")
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(LOCKED)
          .visible(box.visible)
          .id(id())
          .build(),
      );
    }
  };
  pips(unit.structure, unit.structureMax, COLORS.structure, false);
  pips(unit.stress, unit.stressMax, COLORS.stress, true);

  if (isActive(unit)) tag("TURN", COLORS.going);
  if (unit.hidden) tag("STATS HIDDEN", COLORS.hidden);
  if (isDestroyed(unit)) tag("DESTROYED", COLORS.alert);
  else if (isMeltingDown(unit)) tag("MELTDOWN", COLORS.alert);
  if (!isDestroyed(unit) && unit.checks.length > 0)
    tag(
      unit.checks[0].type === "structure" ? "STRUCTURE!" : "OVERHEAT!",
      COLORS.alert,
    );
  if (!isDestroyed(unit) && !isActive(unit) && hasActed(unit))
    tag("ACTED", COLORS.acted);
  drawEffects();
  return items;
}
