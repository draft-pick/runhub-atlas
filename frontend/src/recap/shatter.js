import { clamp, smooth } from './timeline.js';

export function random(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

function clipHalfPlane(polygon, nx, ny, c) {
    const result = [];
    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length];
        const da = a[0] * nx + a[1] * ny - c;
        const db = b[0] * nx + b[1] * ny - c;
        if (da <= 1e-7) result.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
            const t = da / (da - db);
            result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
    }
    return result;
}

export function voronoiFragments(width, height, count = 13, seed = 7189) {
    const rng = random(seed);
    const sites = Array.from({ length: count }, (_, index) => [
        ((index % 3) + 0.2 + rng() * 0.6) / 3 * width,
        (Math.floor(index / 3) + 0.2 + rng() * 0.6) / Math.ceil(count / 3) * height,
    ]);
    return sites.map((site, index) => {
        let polygon = [[0, 0], [width, 0], [width, height], [0, height]];
        for (let i = 0; i < sites.length; i++) {
            if (i === index) continue;
            const other = sites[i];
            polygon = clipHalfPlane(polygon, other[0] - site[0], other[1] - site[1],
                (other[0] ** 2 + other[1] ** 2 - site[0] ** 2 - site[1] ** 2) / 2);
        }
        return {
            polygon, center: site, delay: rng() * 0.12,
            dx: (site[0] - width / 2) * 3 + (rng() - 0.5) * width,
            dy: (site[1] - height / 2) * 2.8 + (rng() - 0.5) * height,
            rotation: (rng() - 0.5) * 2.8, perspective: (rng() - 0.5) * 1.8,
        };
    });
}

function polygonPath(ctx, polygon) {
    ctx.beginPath();
    polygon.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
}

// Independent of Recap's content: accepts two arbitrary canvas snapshots.
export function drawShatter(ctx, { fragments, finished, initial, state, width, height, accent }) {
    const moving = state.reset ? 1 - state.rebuild : state.explode;
    const snapshot = state.reset ? initial : finished;
    ctx.fillStyle = '#0b0f12';
    ctx.fillRect(0, 0, width, height);
    fragments.forEach((fragment) => {
        const t = state.reset ? moving : smooth(clamp((moving - fragment.delay) / (1 - fragment.delay)));
        const alpha = 1 - smooth((t - 0.58) / 0.36);
        if (alpha <= 0) return;
        const [cx, cy] = fragment.center;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(cx + fragment.dx * t, cy + fragment.dy * t);
        ctx.rotate(fragment.rotation * t);
        ctx.transform(1 - t * 0.3, Math.sin(t * fragment.perspective) * 0.15,
            Math.sin(t * fragment.perspective) * 0.3, Math.cos(t * 1.1) * (1 - t * 0.25), 0, 0);
        ctx.translate(-cx, -cy);
        polygonPath(ctx, fragment.polygon);
        ctx.save();
        ctx.clip();
        ctx.drawImage(snapshot, 0, 0, width, height);
        // Two small trailing samples suggest motion blur without a costly blur filter.
        if (t > 0.08 && t < 0.8) {
            ctx.globalAlpha = alpha * 0.14;
            ctx.drawImage(snapshot, -fragment.dx * 0.006, -fragment.dy * 0.006, width, height);
        }
        ctx.restore();
        if (state.crack > 0 && !state.reset) {
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 14;
            ctx.globalAlpha = state.crack * alpha * (0.45 + fragment.delay * 3);
            ctx.stroke();
        }
        ctx.restore();
    });
    if (!state.reset && state.explode > 0.01 && state.explode < 0.95) {
        const rng = random(9931);
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 60; i++) {
            const x = rng() * width, y = rng() * height;
            const dx = (x - width / 2) * state.explode * 2;
            const dy = (y - height / 2) * state.explode * 2;
            ctx.globalAlpha = (1 - state.explode) * 0.65;
            ctx.beginPath(); ctx.moveTo(x + dx, y + dy);
            ctx.lineTo(x + dx * 0.96, y + dy * 0.96); ctx.stroke();
        }
        ctx.restore();
    }
}
