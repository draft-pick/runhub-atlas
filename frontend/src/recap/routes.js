import { random } from './shatter.js';
import { clamp } from './timeline.js';

export function prepareRoutes(activities, width, height, seed) {
    const rng = random(seed);
    const count = activities.filter((a) => a.route).length;
    let routeIndex = 0;
    return activities.map((activity) => {
        if (!activity.route) return null;
        const angle = routeIndex++ * 2.3999632297;
        const ring = 0.72 + (routeIndex % 4) * 0.075;
        const cx = width / 2 + Math.cos(angle) * width * 0.38 * ring;
        const cy = height * 0.49 + Math.sin(angle) * height * 0.265 * ring;
        const size = Math.max(66, Math.min(156, 1000 / Math.sqrt(Math.max(1, count)))) * (0.9 + rng() * 0.5);
        const points = [], lengths = [];
        let total = 0;
        const path = new Path2D();
        activity.route.forEach((segment) => {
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
        return { path, points, lengths, total, hue: rng(), cx, cy };
    });
}

export function traceRoute(ctx, route, progress) {
    if (progress >= 1) { ctx.stroke(route.path); return; }
    const target = route.total * clamp(progress);
    ctx.beginPath();
    for (let i = 0; i < route.points.length; i++) {
        const point = route.points[i], previous = route.points[i - 1];
        if (!point) continue;
        if (!previous) ctx.moveTo(...point);
        else if (route.lengths[i] <= target) ctx.lineTo(...point);
        else {
            const start = route.lengths[i - 1];
            const ratio = clamp((target - start) / (route.lengths[i] - start || 1));
            ctx.lineTo(previous[0] + (point[0] - previous[0]) * ratio, previous[1] + (point[1] - previous[1]) * ratio);
            break;
        }
    }
    ctx.stroke();
}

export function routePoint(route, progress) {
    const target = route.total * ((progress % 1 + 1) % 1);
    for (let i = 1; i < route.points.length; i++) {
        const point = route.points[i], previous = route.points[i - 1];
        if (!point || !previous || route.lengths[i] < target) continue;
        const ratio = clamp((target - route.lengths[i - 1]) / (route.lengths[i] - route.lengths[i - 1] || 1));
        return [previous[0] + (point[0] - previous[0]) * ratio, previous[1] + (point[1] - previous[1]) * ratio];
    }
    return route.points.find(Boolean);
}
