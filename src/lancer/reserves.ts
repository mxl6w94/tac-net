import data from "@massif/lancer-data/lib/reserves.json";
import { plain } from "./effects";

interface RawReserve {
  id: string;
  name: string;
  type?: string;
  description?: string;
}
/** Room storage is small, so notes are kept short. */
export const MAX_NOTE = 220;
export const shorten = (s: string) =>
  s.length > MAX_NOTE ? `${s.slice(0, MAX_NOTE - 3)}...` : s;

export const RESERVES = (data as RawReserve[]).map((r) => ({
  id: r.id,
  name: r.name,
  note: shorten(plain(r.description ?? "")),
}));
