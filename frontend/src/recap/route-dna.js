import { createPosterRenderer } from './renderer.js';
import { random } from './shatter.js';
import { traceRoute, routePoint } from './routes.js';

function layer(width, height, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.scale(scale, scale);
    return { canvas, ctx };
}

function geometry(segments, cx, cy, size) {
    const path = new Path2D(), points = [], lengths = [];
    let total = 0;
    segments.forEach((segment) => {
        segment.forEach(([x, y], index) => {
            const point = [cx + x * size, cy + y * size];
            if (index) {
                const previous = points[points.length - 1];
                total += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
                path.lineTo(...point);
            } else path.moveTo(...point);
            points.push(point); lengths.push(total);
        });
        points.push(null); lengths.push(total);
    });
    return { path, points, lengths, total };
}

function createDnaBody({ data, template, cacheScale, locale }, options) {
    const { width, height, accent, text } = template;
    const silhouette = options.silhouette;
    const paths = layer(width, height, cacheScale), visible = layer(width, height, cacheScale);
    const portraitLayer = layer(width, height, cacheScale);
    const lineColor = options.dnaColor || accent;
    const density = Math.max(1, Math.min(5, options.dnaDensity || 2));
    const lineWidth = Math.max(0.7, Math.min(5, options.dnaLineWidth || 2));
    const glow = Math.max(0, Math.min(1, options.dnaGlow ?? 0.35));
    const shape = silhouette?.canvas;
    let rect;
    if (shape) {
        const fit = Math.min(480 / shape.width, 970 / shape.height);
        rect = { x: (width - shape.width * fit) / 2, y: 430 + (970 - shape.height * fit) / 2, width: shape.width * fit, height: shape.height * fit };
        if (silhouette.portrait) portraitLayer.ctx.drawImage(silhouette.portrait, rect.x, rect.y, rect.width, rect.height);
    }
    const repeats = density;
    const rng = random(template.seed);
    const groups = data.activities.map((activity, index) => {
        if (!activity.route || !shape) return [];
        return Array.from({ length: repeats }, (_, repeat) => {
            const side = (index + repeat) % 2;
            const cx = side ? width - 150 : 150;
            const cy = 510 + rng() * 800;
            return geometry(activity.route, cx + (rng() - 0.5) * 55, cy, 90 + rng() * 90);
        });
    });
    let cached = 0;
    function style(ctx) {
        ctx.lineWidth = lineWidth; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = lineColor;
        ctx.globalAlpha = 0.76;
    }
    return {
        draw(ctx, { build, pulse, metrics }) {
            ctx.save();
            ctx.textAlign = 'center'; ctx.fillStyle = text;
            const title = data.period === 'year' ? String(data.year) : `${new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(data.year, data.month - 1, 1)).toUpperCase()} ${data.year}`;
            ctx.font = '700 70px "Barlow Condensed", "Manrope Variable", sans-serif';
            ctx.fillText(title, width / 2, 370, width - 160);
            ctx.fillStyle = accent; ctx.font = '600 23px "Manrope Variable", sans-serif';
            ctx.fillText('R O U T E   D N A', width / 2, 414);
            if (!shape) {
                ctx.fillStyle = '#7c8a96'; ctx.font = '500 29px "Manrope Variable", sans-serif';
                ctx.fillText(locale.startsWith('ru') ? 'ДОБАВЬ ФОТО СПОРТСМЕНА' : 'ADD YOUR ATHLETE PHOTO', width / 2, 940, width - 180);
                ctx.restore(); return;
            }
            // Reveal the background-free original portrait inside its natural contour.
            ctx.globalAlpha = 0.08 + build * 0.05;
            ctx.drawImage(shape, rect.x, rect.y, rect.width, rect.height);
            ctx.globalAlpha = 0.22;
            ctx.drawImage(silhouette.outline, rect.x, rect.y, rect.width, rect.height);
            // Fill from feet to head in step with the accumulated distance.
            const totalDistance = Number(data.total_distance_meters);
            const progress = Math.max(0, Math.min(1, totalDistance > 0 ? metrics.distance / totalDistance : build));
            ctx.save();
            ctx.beginPath();
            ctx.rect(rect.x, rect.y + rect.height * (1 - progress), rect.width, rect.height * progress);
            ctx.clip();
            ctx.globalAlpha = 1;
            ctx.drawImage(portraitLayer.canvas, 0, 0, width, height);
            ctx.restore();
            ctx.globalAlpha = 1;
            if (metrics.completed < cached) { paths.ctx.clearRect(0, 0, width, height); cached = 0; }
            style(paths.ctx);
            for (let i = cached; i < metrics.completed; i++) groups[i].forEach((route) => paths.ctx.stroke(route.path));
            cached = metrics.completed;
            visible.ctx.clearRect(0, 0, width, height);
            visible.ctx.globalCompositeOperation = 'source-over';
            visible.ctx.globalAlpha = 1;
            visible.ctx.drawImage(paths.canvas, 0, 0, width, height);
            style(visible.ctx);
            if (metrics.fraction > 0) groups[metrics.completed]?.forEach((route) => traceRoute(visible.ctx, route, metrics.fraction));
            if (pulse > 0) {
                visible.ctx.fillStyle = '#f1ffdd'; visible.ctx.globalAlpha = 0.9;
                const step = Math.max(1, Math.ceil(groups.length / 30));
                for (let i = 0; i < groups.length; i += step) {
                    const route = groups[i][0];
                    if (!route) continue;
                    const point = routePoint(route, pulse * 1.4 + i * 0.137);
                    if (point) { visible.ctx.beginPath(); visible.ctx.arc(point[0], point[1], 3, 0, Math.PI * 2); visible.ctx.fill(); }
                }
            }
            visible.ctx.globalAlpha = 1; visible.ctx.globalCompositeOperation = 'destination-out';
            visible.ctx.fillRect(290, 0, width - 580, height);
            visible.ctx.globalCompositeOperation = 'source-over';
            ctx.shadowColor = lineColor; ctx.shadowBlur = glow * 16 * Math.abs(ctx.getTransform().a);
            ctx.drawImage(visible.canvas, 0, 0, width, height); ctx.shadowBlur = 0;
            ctx.restore();
        },
        dispose() { [portraitLayer, paths, visible].forEach(({ canvas }) => { canvas.width = canvas.height = 1; }); },
    };
}

export function createRouteDnaRenderer(data, options = {}) {
    return createPosterRenderer(data, {
        ...options,
        createBody: (context) => createDnaBody(context, options),
    });
}
