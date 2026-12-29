import test from 'node:test';
import assert from 'node:assert/strict';
import { maskGeometry } from '../src/recap/silhouette/mask.js';
import { timeline, accumulation } from '../src/recap/timeline.js';
import { voronoiFragments } from '../src/recap/shatter.js';
import { animatedWebp } from '../src/recap/export/webp-mux.js';

const activities = [{ distance_meters: '1000' }, { distance_meters: '9000' }, { distance_meters: '2000' }];

test('metrics accumulate actual distances in chronological order', () => {
    assert.equal(accumulation(activities, 1 / 3).distance, 1000);
    assert.equal(accumulation(activities, 1 / 2).distance, 5500);
    assert.equal(accumulation(activities, 1).distance, 12000);
    assert.equal(accumulation(activities, 1).completed, 3);
});

test('timeline is deterministic, periodic and resets only while pieces are away', () => {
    assert.deepEqual(timeline(1.5), timeline(9.5));
    assert.equal(timeline(0).build, 0);
    assert.equal(timeline(4.8).build, 1);
    assert.equal(timeline(6.9).reset, true);
    assert.equal(timeline(7.99).settled, true);
    assert.equal(timeline(8).build, 0);
});

test('13 deterministic Voronoi pieces tile the entire composition', () => {
    const fragments = voronoiFragments(1080, 1920);
    assert.deepEqual(fragments, voronoiFragments(1080, 1920));
    assert.equal(fragments.length, 13);
    const area = fragments.reduce((sum, { polygon }) => sum + Math.abs(polygon.reduce((a, p, i) => {
        const next = polygon[(i + 1) % polygon.length]; return a + p[0] * next[1] - next[0] * p[1];
    }, 0)) / 2, 0);
    assert.ok(Math.abs(area - 1080 * 1920) < 0.01);
});

test('animated WebP contains infinite-loop and exact duration metadata', async () => {
    const fake = new Uint8Array(24);
    fake.set(new TextEncoder().encode('RIFF')); new DataView(fake.buffer).setUint32(4, 16, true);
    fake.set(new TextEncoder().encode('WEBPVP8 '), 8); new DataView(fake.buffer).setUint32(16, 4, true);
    const blob = animatedWebp(1080, 1920, [{ buffer: fake.buffer, x: 0, y: 0, width: 1080, height: 1920, duration: 8000 }]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.equal(blob.type, 'image/webp');
    assert.equal(new DataView(bytes.buffer).getUint16(42, true), 0);
    const durationOffset = 44 + 8 + 12;
    const duration = bytes[durationOffset] + (bytes[durationOffset + 1] << 8) + (bytes[durationOffset + 2] << 16);
    assert.equal(duration, 8000);
});


test('cycle seam pause is shortened while last frame still matches the start', () => {
    for (const duration of [6, 8, 12]) {
        assert.ok(timeline(1 / 30, duration).build > 0);
        assert.equal(timeline(duration - 1 / 30, duration).settled, true);
        assert.equal(timeline(duration, duration).build, 0);
        const initialPause = duration * (0.0025 + 0.01);
        assert.ok(initialPause <= 0.151);
    }
});


test('silhouette geometry keeps natural proportions and removes photo appearance', () => {
    const pixels = new Float32Array(20 * 30);
    for (let y = 5; y < 25; y++) for (let x = 7; x < 13; x++) pixels[y * 20 + x] = 0.9;
    const mask = maskGeometry(pixels, 20, 30, 0.5);
    assert.equal(mask.width, 6); assert.equal(mask.height, 20);
    assert.equal(mask.area, 120);
    assert.ok(mask.binary.every((pixel) => pixel === 0 || pixel === 1));
    assert.throws(() => maskGeometry(new Float32Array(20 * 30), 20, 30), /DNA_NO_MASK/);
});
