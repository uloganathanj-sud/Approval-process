import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getFirestore, type Firestore, type Query, type Transaction } from 'firebase-admin/firestore';
import { config } from './config.ts';
import { firebaseApp } from './firebase.ts';

/**
 * A deliberately small document-store API so the app logic does not depend on
 * the database. Production uses Firestore; local development uses an in-memory
 * store persisted to data/dev-store.json.
 *
 * Queries are limited to a single equality filter, or ordering by one field with a
 * limit, so Firestore never needs composite indexes.
 */

export type Doc = Record<string, unknown>;

export interface TxContext {
  get<T extends Doc>(collection: string, id: string): Promise<T | null>;
  set(collection: string, id: string, data: Doc): void;
}

export interface ListOptions {
  where?: [field: string, value: unknown];
  orderByDesc?: string;
  limit?: number;
}

export interface DocStore {
  get<T extends Doc>(collection: string, id: string): Promise<T | null>;
  set(collection: string, id: string, data: Doc): Promise<void>;
  delete(collection: string, id: string): Promise<void>;
  list<T extends Doc>(collection: string, options?: ListOptions): Promise<T[]>;
  /** Runs fn atomically: all reads first, then writes; retried on contention (Firestore). */
  transaction<R>(fn: (tx: TxContext) => Promise<R>): Promise<R>;
}

let lastMs = 0;
let seq = 0;

/** Unique id that sorts in creation order (time + per-process sequence + random suffix). */
export function newId(): string {
  const now = Date.now();
  seq = now === lastMs ? seq + 1 : 0;
  lastMs = now;
  return now.toString(36).padStart(9, '0') + seq.toString(36).padStart(3, '0') + crypto.randomBytes(4).toString('hex');
}

// ---------------------------------------------------------------- Firestore

class FirestoreStore implements DocStore {
  private db: Firestore;

  constructor() {
    this.db = getFirestore(firebaseApp(), config.firestoreDatabaseId);
    this.db.settings({ ignoreUndefinedProperties: true });
  }

  async get<T extends Doc>(collection: string, id: string): Promise<T | null> {
    const snap = await this.db.collection(collection).doc(id).get();
    return snap.exists ? (snap.data() as T) : null;
  }

  async set(collection: string, id: string, data: Doc): Promise<void> {
    await this.db.collection(collection).doc(id).set(data);
  }

  async delete(collection: string, id: string): Promise<void> {
    await this.db.collection(collection).doc(id).delete();
  }

  async list<T extends Doc>(collection: string, options: ListOptions = {}): Promise<T[]> {
    let q: Query = this.db.collection(collection);
    if (options.where) q = q.where(options.where[0], '==', options.where[1]);
    else if (options.orderByDesc) q = q.orderBy(options.orderByDesc, 'desc');
    if (options.limit && !options.where) q = q.limit(options.limit);
    const snap = await q.get();
    let rows = snap.docs.map((d) => d.data() as T);
    if (options.where && options.orderByDesc) rows = sortDesc(rows, options.orderByDesc);
    if (options.where && options.limit) rows = rows.slice(0, options.limit);
    return rows;
  }

  async transaction<R>(fn: (tx: TxContext) => Promise<R>): Promise<R> {
    return this.db.runTransaction(async (t: Transaction) => {
      const ctx: TxContext = {
        get: async <T extends Doc>(collection: string, id: string) => {
          const snap = await t.get(this.db.collection(collection).doc(id));
          return snap.exists ? (snap.data() as T) : null;
        },
        set: (collection, id, data) => {
          t.set(this.db.collection(collection).doc(id), data);
        },
      };
      return fn(ctx);
    });
  }
}

// ---------------------------------------------------------------- In-memory (development)

class MemoryStore implements DocStore {
  private data: Record<string, Record<string, Doc>> = {};
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private file: string | null) {
    if (file && fs.existsSync(file)) {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  }

  private col(name: string): Record<string, Doc> {
    return (this.data[name] ??= {});
  }

  private persist(): void {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data));
  }

  async get<T extends Doc>(collection: string, id: string): Promise<T | null> {
    const d = this.col(collection)[id];
    return d ? (structuredClone(d) as T) : null;
  }

  async set(collection: string, id: string, data: Doc): Promise<void> {
    this.col(collection)[id] = structuredClone(data);
    this.persist();
  }

  async delete(collection: string, id: string): Promise<void> {
    delete this.col(collection)[id];
    this.persist();
  }

  async list<T extends Doc>(collection: string, options: ListOptions = {}): Promise<T[]> {
    let rows = Object.values(this.col(collection)).map((d) => structuredClone(d) as T);
    if (options.where) rows = rows.filter((r) => r[options.where![0]] === options.where![1]);
    if (options.orderByDesc) rows = sortDesc(rows, options.orderByDesc);
    if (options.limit) rows = rows.slice(0, options.limit);
    return rows;
  }

  /** Transactions run one at a time; writes are applied only if fn succeeds. */
  transaction<R>(fn: (tx: TxContext) => Promise<R>): Promise<R> {
    const run = async () => {
      const writes: Array<[string, string, Doc]> = [];
      const ctx: TxContext = {
        get: (c, id) => this.get(c, id),
        set: (c, id, d) => { writes.push([c, id, structuredClone(d)]); },
      };
      const result = await fn(ctx);
      for (const [c, id, d] of writes) this.col(c)[id] = d;
      if (writes.length) this.persist();
      return result;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }
}

function sortDesc<T extends Doc>(rows: T[], field: string): T[] {
  return rows.sort((a, b) => String(b[field] ?? '').localeCompare(String(a[field] ?? '')));
}

let store: DocStore | null = null;

export function getStore(): DocStore {
  if (!store) {
    store = config.dataBackend === 'firestore'
      ? new FirestoreStore()
      : new MemoryStore(process.env.DEV_STORE_FILE === 'none' ? null : path.resolve(process.cwd(), process.env.DEV_STORE_FILE || 'data/dev-store.json'));
  }
  return store;
}
