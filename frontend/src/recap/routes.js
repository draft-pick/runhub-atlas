import { random } from './shatter.js';
import { clamp } from './timeline.js';
import { orbitRouteArea } from './orbit-layout.js';

export function prepareRoutes(activities, width, height, seed, options) {
    const rng = random(seed);
    const count = activities.filter((a) => a.route).length;
    const area = options ? orbitRouteArea(width, height, options) : null;
    let routeIndex = 0;
    return activities.map((activity) => {
        if (!activity.route) return null;
        const angle = routeIndex++ * 2.3999632297;
        const ring = 0.72 + (routeIndex % 4) * 0.075;
        let cx = width / 2 + Math.cos(angle) * width * 0.38 * ring;
        let cy = height * 0.49 + Math.sin(angle) * height * 0.265 * ring;
        let size = Math.max(66, Math.min(156, 1000 / Math.sqrt(Math.max(1, count)))) * (0.9 + rng() * 0.5);
        if (area) {
            size = Math.min(size, area.height * 0.45, area.width * 0.2);
            const padding = size * 0.65;
            if (options.routeShape === 'sides') {
                const index = routeIndex - 1;
                const side = index % 2;
                const sideCount = Math.ceil((count - side) / 2);
                const laneWidth = area.width * 0.22;
                size = Math.min(size, laneWidth * 0.85);
                const inset = size * 0.65;
                cx = side ? area.left + area.width - laneWidth / 2 : area.left + laneWidth / 2;
                cy = area.top + inset + (area.height - inset * 2) * (sideCount <= 1 ? 0.5 : Math.floor(index / 2) / (sideCount - 1));
            } else if (options.routeShape === 'rectangle') {
                const columns = Math.max(1, Math.ceil(Math.sqrt(count * area.width / area.height)));
                const rows = Math.max(1, Math.ceil(count / columns));
                const index = routeIndex - 1;
                cx = area.left + padding + (area.width - padding * 2) * (columns === 1 ? 0.5 : index % columns / (columns - 1));
                cy = area.top + padding + (area.height - padding * 2) * (rows === 1 ? 0.5 : Math.floor(index / columns) / (rows - 1));
            } else {
                cx = area.left + area.width / 2 + Math.cos(angle) * (area.width / 2 - padding) * ring;
                cy = area.top + area.height / 2 + Math.sin(angle) * (area.height / 2 - padding) * ring;
            }
        }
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
