import { useEffect, useState } from "react";
import { KINDS, Pack } from "./lancer/library";

/** Reads the JSON files out of a zip. An .lcp file is one. */
export async function readZip(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const text = new TextDecoder();
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a content pack.");
  const files: Record<string, unknown> = {};
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at +=
      46 +
      nameLength +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
    if (!name.endsWith(".json")) continue;
    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    const raw = bytes.slice(start, start + size);
    const plain =
      method === 0
        ? raw
        : await new Response(
            new Blob([raw])
              .stream()
              .pipeThrough(new DecompressionStream("deflate-raw")),
          ).arrayBuffer();
    const json = text.decode(plain).replace(/^\uFEFF/, "");
    files[name.split("/").at(-1)!.replace(".json", "")] = JSON.parse(json);
  }
  return files;
}

export async function readPack(buffer: ArrayBuffer): Promise<Pack> {
  const files = await readZip(buffer);
  const about = files.lcp_manifest as
    { name?: string; version?: string } | undefined;
  if (!about?.name) throw new Error("not a content pack.");
  const data: Pack["data"] = {};
  for (const kind of KINDS)
    if (Array.isArray(files[kind])) data[kind] = files[kind] as unknown[];
  // NPC packs may have a file for each class, with its features inside.
  const features = Object.values(files)
    .flatMap((f) => (Array.isArray(f) ? (f as { id?: string }[]) : []))
    .filter((x) => /^npcf_/.test(String(x?.id)));
  if (features.length > 0) data.npc_features = features;
  return {
    id: about.name,
    name: about.name,
    version: about.version ?? "",
    data,
  };
}

/** Packs are paid content and can be large, so they stay in this browser. */
const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("tac-net", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("packs", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
async function run<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = fn(db.transaction("packs", mode).objectStore("packs"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
const changed = () => window.dispatchEvent(new Event("tac-net-packs"));

export const loadPacks = () =>
  run<Pack[]>("readonly", (s) => s.getAll()).catch(() => []);
export async function savePack(pack: Pack) {
  await run("readwrite", (s) => s.put(pack));
  changed();
}
export async function removePack(id: string) {
  await run("readwrite", (s) => s.delete(id));
  changed();
}

export function usePacks() {
  const [packs, setPacks] = useState<Pack[]>([]);
  useEffect(() => {
    const read = () => void loadPacks().then(setPacks);
    read();
    window.addEventListener("tac-net-packs", read);
    return () => window.removeEventListener("tac-net-packs", read);
  }, []);
  return packs;
}
