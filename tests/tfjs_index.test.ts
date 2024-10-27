import { describe, it, expect } from 'vitest';
import { VectorIndex, dot, l2Normalize } from '../src/vector/tfjs_index';

function vec(...xs: number[]): Float32Array {
  return l2Normalize(new Float32Array(xs));
}

describe('l2Normalize', () => {
  it('produces unit norm', () => {
    const v = l2Normalize(new Float32Array([3, 4]));
    expect(dot(v, v)).toBeCloseTo(1, 5);
  });

  it('handles all-zero vector without NaN', () => {
    const v = l2Normalize(new Float32Array([0, 0]));
    expect(v[0]).toBe(0);
    expect(v[1]).toBe(0);
  });
});

describe('VectorIndex', () => {
  it('starts empty', () => {
    const idx = new VectorIndex<{ tag: string }>();
    expect(idx.size()).toBe(0);
    expect(idx.dimension()).toBeNull();
    expect(idx.search(vec(1, 0), 5)).toEqual([]);
  });

  it('inserts, tracks dim, returns top-k by cosine', () => {
    const idx = new VectorIndex<{ tag: string }>();
    idx.add('a', vec(1, 0), { tag: 'east' });
    idx.add('b', vec(0, 1), { tag: 'north' });
    idx.add('c', vec(1, 1), { tag: 'ne' });
    expect(idx.size()).toBe(3);
    expect(idx.dimension()).toBe(2);
    const hits = idx.search(vec(1, 0.1), 2);
    expect(hits[0].id).toBe('a');
    // second best is 'ne' not 'north'
    expect(hits[1].id).toBe('c');
    expect(hits[0].meta.tag).toBe('east');
  });

  it('rejects dim mismatch', () => {
    const idx = new VectorIndex<null>();
    idx.add('a', vec(1, 0), null);
    expect(() => idx.add('b', vec(1, 0, 0), null)).toThrow(/dim mismatch/);
    expect(() => idx.search(vec(1, 0, 0), 1)).toThrow();
  });

  it('addBatch keeps insertion order', () => {
    const idx = new VectorIndex<number>();
    idx.addBatch(['x', 'y'], [vec(1, 0), vec(0, 1)], [1, 2]);
    expect(idx.size()).toBe(2);
    const hits = idx.search(vec(1, 0), 2);
    expect(hits[0].meta).toBe(1);
  });

  it('removeByPrefix drops matching entries and reports the count', () => {
    const idx = new VectorIndex<null>();
    idx.add('a.pdf::1::0', vec(1, 0), null);
    idx.add('a.pdf::2::0', vec(0, 1), null);
    idx.add('b.pdf::1::0', vec(1, 1), null);
    const dropped = idx.removeByPrefix('a.pdf::');
    expect(dropped).toBe(2);
    expect(idx.size()).toBe(1);
  });

  it('renormalizes obviously-non-unit inputs', () => {
    const idx = new VectorIndex<null>();
    // deliberately not normalized
    idx.add('a', new Float32Array([2, 0]), null);
    const hits = idx.search(new Float32Array([3, 0]), 1);
    expect(hits[0].score).toBeCloseTo(1, 5);
  });
});
