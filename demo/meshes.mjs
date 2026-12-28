/**
 * meshes.mjs -- generated meshes, the same for the same seed. One unit = one vertex = two 16-bit numbers, x and y.
 * Vertex i can be computed alone, so a test can say what must lie at any place without keeping a copy.
 * MIT (c) Zahary Shinikchiev
 */
export const PER_VERTEX = 2;

/** A whole number 0 .. 2^30 - 1 from two others. */
export function mix(a, b) {
    let h = Math.imul(a ^ 0x5BD1E995, 0x9E3779B1) ^ Math.imul(b + 0x7F4A7C15, 0x85EBCA6B);
    h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
    return (h ^ (h >>> 13)) >>> 2;
}

/** Vertex counts of n meshes: whole triangles, from 1 to about 340 of them, small ones far more often. */
export function meshSizes(seed, n) {
    const out = new Int32Array(n);
    for (let i = 0; i < n; i++) {
        const top = 4 << (mix(seed, 2 * i) % 7);
        out[i] = 3 * (1 + mix(seed, 2 * i + 1) % top);
    }
    return out;
}

/** One coordinate (k = 0: x, 1: y) of vertex i of mesh `seed`, -32767 .. 32767. */
export function vertex(seed, i, k) {
    return mix(seed, PER_VERTEX * i + k) % 0xFFFF - 32767;
}

/** Writes `count` vertices of mesh `seed` to place `at` of the range. Allocates nothing. */
export function upload(data, at, count, seed) {
    for (let i = 0; i < count; i++) {
        data[(at + i) * PER_VERTEX] = vertex(seed, i, 0);
        data[(at + i) * PER_VERTEX + 1] = vertex(seed, i, 1);
    }
}
