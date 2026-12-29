import { clamp } from './timeline.js';

export function orbitRouteArea(width, height, options = {}) {
    const areaHeight = 1070 * height / 1920 * clamp((options.routeHeight ?? 100) / 100, 0.25, 1);
    const top = 330 * height / 1920 + (1070 * height / 1920 - areaHeight) * clamp((options.routePosition ?? 50) / 100);
    return { left: 80 * width / 1080, top, width: width - 160 * width / 1080, height: areaHeight };
}
