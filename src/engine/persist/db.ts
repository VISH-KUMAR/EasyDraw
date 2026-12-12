/**
 * persist/db.ts — IndexedDB persistence (Stage 11).
 *
 * Schema (db "easydraw", v1):
 *   "docs" — keyPath "id", full serialized documents
 *   "meta" — keyPath "id", lightweight {id, name, updatedAt, shapeCount}
 *            so the doc-list UI never has to load image data URLs
 *   "kv"   — out-of-line keys, currently just "lastDocId"
 *
 * Doc ↔ record conversion is the ONLY serialization boundary:
 * Map/Set → plain arrays on the way out, back on the way in
 * (docs/LLD.md §2 — schemaVersion is the migration key).
 */
import type { Doc, Id, Shape } from "../types";
import { SCHEMA_VERSION } from "../types";
import { createDoc } from "../model/shapes";

const DB_NAME = "easydraw";
const DB_VERSION = 1;

export interface DocMeta {
  id: Id;
  name: string;
  updatedAt: number;
  shapeCount: number;
}

/** What actually lands in the "docs" store. `Shape` is already plain
 *  data (no Maps, no DOM objects — the whole point of side caches). */
interface StoredDoc {
  id: Id;
  name: string;
  schemaVersion: number;
  shapes: Shape[];
  order: Id[];
  selection: Id[];
  updatedAt: number;
}

export function serializeDoc(doc: Doc): StoredDoc {
  return {
    id: doc.id,
    name: doc.name,
    schemaVersion: doc.schemaVersion,
    shapes: [...doc.shapes.values()],
    order: [...doc.order],
    selection: [...doc.selection],
    updatedAt: Date.now(),
  };
}

export function docMeta(doc: Doc): DocMeta {
  return {
    id: doc.id,
    name: doc.name,
    updatedAt: Date.now(),
    shapeCount: doc.order.length,
  };
}

export function deserializeDoc(rec: StoredDoc): Doc {
  if (rec.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(
      `Unsupported doc schema ${rec.schemaVersion} (this build reads ${SCHEMA_VERSION})`,
    );
  }
  const doc = createDoc(rec.name);
  doc.id = rec.id;
  doc.shapes = new Map(rec.shapes.map((s) => [s.id, s]));
  doc.order = [...rec.order];
  doc.selection = new Set(rec.selection ?? []);
  return doc;
}

// -- raw IndexedDB plumbing --------------------------------------------------

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("docs"))
        db.createObjectStore("docs", { keyPath: "id" });
      if (!db.objectStoreNames.contains("meta"))
        db.createObjectStore("meta", { keyPath: "id" });
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = run(db.transaction(store, mode).objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const saveDoc = (doc: Doc) =>
  tx("docs", "readwrite", (s) => s.put(serializeDoc(doc)));

export const saveMeta = (m: DocMeta) =>
  tx("meta", "readwrite", (s) => s.put(m));

export const loadDoc = (id: Id) =>
  tx<StoredDoc | undefined>("docs", "readonly", (s) => s.get(id));

export const listDocs = () =>
  tx<DocMeta[]>("meta", "readonly", (s) => s.getAll());

export const deleteDoc = (id: Id) =>
  Promise.all([
    tx("docs", "readwrite", (s) => s.delete(id)),
    tx("meta", "readwrite", (s) => s.delete(id)),
  ]).then(() => {});

export const kvGet = <T>(key: string) =>
  tx<T | undefined>("kv", "readonly", (s) => s.get(key));

export const kvSet = (key: string, value: unknown) =>
  tx("kv", "readwrite", (s) => s.put(value, key));
