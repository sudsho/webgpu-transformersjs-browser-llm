// A tiny in-memory vector index. Cosine similarity over pre-normalized
// vectors reduces to a dot product, which is what we do here. Fine up to
// tens of thousands of chunks; beyond that we would need a real ANN
// structure. The name refers to the historical plan to use tfjs kernels
// for the dot product; the current version stays in plain JS to avoid a
// heavy dependency.

export interface IndexEntry<M> {
  id: string;
  vector: Float32Array;
  meta: M;
}

export interface SearchHit<M> {
  id: string;
  score: number;
  meta: M;
}

export class VectorIndex<M> {
  private entries: IndexEntry<M>[] = [];
  private dim: number | null = null;

  size(): number {
    return this.entries.length;
  }

  dimension(): number | null {
    return this.dim;
  }

  add(id: string, vector: Float32Array, meta: M): void {
    if (this.dim === null) this.dim = vector.length;
    if (vector.length !== this.dim) {
      throw new Error(`dim mismatch: got ${vector.length}, expected ${this.dim}`);
    }
    this.entries.push({ id, vector: assertNormalized(vector), meta });
  }

  addBatch(ids: string[], vectors: Float32Array[], metas: M[]): void {
    if (ids.length !== vectors.length || ids.length !== metas.length) {
      throw new Error('addBatch: length mismatch');
    }
    for (let i = 0; i < ids.length; i++) this.add(ids[i], vectors[i], metas[i]);
  }

  search(query: Float32Array, k: number): SearchHit<M>[] {
    if (this.dim === null || this.entries.length === 0) return [];
    if (query.length !== this.dim) {
      throw new Error(`query dim ${query.length} != index dim ${this.dim}`);
    }
    const q = assertNormalized(query);
    const scored: SearchHit<M>[] = new Array(this.entries.length);
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      scored[i] = { id: e.id, score: dot(q, e.vector), meta: e.meta };
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, Math.max(0, k));
  }

  clear(): void {
    this.entries = [];
    this.dim = null;
  }

  // remove entries whose id starts with the given prefix. Used to drop
  // every chunk belonging to a file when the user removes that file from
  // the loaded set.
  removeByPrefix(prefix: string): number {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => !e.id.startsWith(prefix));
    if (this.entries.length === 0) this.dim = null;
    return before - this.entries.length;
  }
}

export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function l2Normalize(v: Float32Array): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n);
  if (n === 0) return v;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

// Sanity check: caller should feed normalized vectors, but if the norm is
// off by more than a small epsilon we renormalize rather than misbehave.
function assertNormalized(v: Float32Array): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  if (Math.abs(n - 1) > 1e-3) return l2Normalize(v);
  return v;
}
