import { configureTemplate } from './templates.js';
import { accumulation, timeline } from './timeline.js';
import { prepareRoutes, routePoint, traceRoute } from './routes.js';
import { drawShatter, voronoiFragments } from './shatter.js';

function surface(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    return canvas;
}

export function createPosterRenderer(data, options = {}) {
    const template = configureTemplate(options);
    const { width, height, accent, background, text, muted } = template;
    const cacheScale = Math.max(0.25, Math.min(1, options.cacheScale || 1));
    const locale = options.locale || 'ru';
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const period = data.period === 'year' ? String(data.year) : new Intl.DateTimeFormat(locale, { month: 'long' })
        .format(new Date(data.year, data.month - 1, 1)).toUpperCase();
    const customBody = options.createBody?.({ data, template, cacheScale, locale });
    const routes = customBody ? [] : prepareRoutes(data.activities, width, height, template.seed, options.orbitLayout);
    const fragments = voronoiFragments(width, height, template.fragments, template.seed);
    const routeLayer = surface(customBody ? 1 : Math.round(width * cacheScale), customBody ? 1 : Math.round(height * cacheScale));
    const routeCtx = routeLayer.getContext('2d', { willReadFrequently: true });
    routeCtx.scale(cacheScale, cacheScale);
    let cachedCompleted = 0;
    const initial = surface(Math.round(width * cacheScale), Math.round(height * cacheScale)), finished = surface(initial.width, initial.height);
    const isRu = locale.startsWith('ru');

    function drawBase(ctx) {
        ctx.fillStyle = background; ctx.fillRect(0, 0, width, height);
        if (options.backgroundImage) {
            ctx.drawImage(options.backgroundImage, 0, 0, width, height);
            const dim = Math.max(0, Math.min(0.9, options.backgroundDim ?? 0.55));
            ctx.fillStyle = `rgba(16, 20, 24, ${dim})`; ctx.fillRect(0, 0, width, height);
            const shade = ctx.createLinearGradient(0, 0, 0, height);
            shade.addColorStop(0, '#10141888'); shade.addColorStop(0.5, '#10141800'); shade.addColorStop(1, '#101418bb');
            ctx.fillStyle = shade; ctx.fillRect(0, 0, width, height);
        } else {
            const glow = ctx.createRadialGradient(width * 0.5, height * 0.48, 10, width * 0.5, height * 0.48, height * 0.5);
            glow.addColorStop(0, '#1d2b20'); glow.addColorStop(1, background);
            ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
        }
        ctx.strokeStyle = '#ffffff05'; ctx.lineWidth = 1;
        for (let x = 60; x < width; x += 80) { ctx.beginPath(); ctx.moveTo(x, 320); ctx.lineTo(x, 1390); ctx.stroke(); }
        for (let y = 360; y < 1400; y += 80) { ctx.beginPath(); ctx.moveTo(60, y); ctx.lineTo(width - 60, y); ctx.stroke(); }
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = accent; ctx.font = '800 48px "Barlow Condensed", sans-serif';
        ctx.fillText('RUNHUB', width / 2 - 62, 160);
        ctx.fillStyle = text; ctx.font = '500 48px "Barlow Condensed", sans-serif';
        ctx.fillText('ATLAS', width / 2 + 96, 160);
        ctx.fillStyle = muted; ctx.font = '600 23px "Manrope Variable", sans-serif';
        ctx.fillText('A T L A S   R E C A P', width / 2, 226);
        ctx.strokeStyle = '#BDF55044'; ctx.beginPath(); ctx.moveTo(86, 280); ctx.lineTo(width - 86, 280); ctx.stroke();
    }

    function cacheRoutes(completed) {
        if (completed < cachedCompleted) {
            routeCtx.clearRect(0, 0, width, height);
            cachedCompleted = 0;
        }
        routeCtx.lineWidth = 2.3; routeCtx.lineCap = 'round'; routeCtx.lineJoin = 'round';
        for (let i = cachedCompleted; i < completed; i++) {
            if (!routes[i]) continue;
            routeCtx.strokeStyle = routes[i].hue > 0.72 ? '#e8ffd36b' : '#BDF5508a';
            routeCtx.stroke(routes[i].path);
        }
        cachedCompleted = completed;
    }

    function composition(ctx, build, pulse = 0) {
        drawBase(ctx);
        const metrics = accumulation(data.activities, build);
        if (customBody) customBody.draw(ctx, { build, pulse, metrics });
        else {
            cacheRoutes(metrics.completed);
            ctx.drawImage(routeLayer, 0, 0, width, height);
            const currentRoute = routes[metrics.completed];
            if (currentRoute && metrics.fraction > 0) {
                ctx.strokeStyle = accent; ctx.lineWidth = 3;
                traceRoute(ctx, currentRoute, metrics.fraction);
            }
            if (pulse > 0) {
                ctx.fillStyle = '#e8ffc2'; ctx.shadowColor = accent; ctx.shadowBlur = 10;
                // Bounded pulse count keeps preview responsive for large years.
                const step = Math.max(1, Math.ceil(routes.length / 36));
                for (let i = 0; i < routes.length; i += step) {
                    if (!routes[i]) continue;
                    const point = routePoint(routes[i], pulse * 1.4 + i * 0.137);
                    if (point) { ctx.beginPath(); ctx.arc(point[0], point[1], 3.2, 0, Math.PI * 2); ctx.fill(); }
                }
                ctx.shadowBlur = 0;
            }
            const total = Number(data.total_distance_meters);
            const fill = total > 0 ? metrics.distance / total : build;
            const layout = options.orbitLayout || {};
            const atTop = layout.periodPosition && layout.periodPosition !== 'classic';
            const alignment = atTop ? layout.periodPosition : 'center';
            const x = alignment === 'left' ? 86 : alignment === 'right' ? width - 86 : width / 2;
            const fontSize = (data.period === 'year' ? 395 : 248) * Math.max(0.2, Math.min(1.2, (layout.periodSize ?? 100) / 100));
            ctx.textAlign = alignment;
            ctx.font = `800 ${fontSize}px "Barlow Condensed", "Manrope Variable", sans-serif`;
            ctx.lineWidth = 2; ctx.strokeStyle = '#ecf6e780';
            const baseline = atTop ? 330 + fontSize * 0.82 : 1020;
            const glyphHeight = fontSize * 0.86;
            ctx.strokeText(period, x, baseline, width - 172);
            ctx.save(); ctx.beginPath(); ctx.rect(60, baseline - glyphHeight * fill - 4, width - 120, glyphHeight * fill + 12); ctx.clip();
            ctx.fillStyle = accent; ctx.fillText(period, x, baseline, width - 172); ctx.restore();
            ctx.fillStyle = text; ctx.font = '600 23px "Manrope Variable", sans-serif';
            ctx.fillText(data.period === 'year' ? (isRu ? 'ГОД В ДВИЖЕНИИ' : 'YOUR YEAR IN MOTION') : String(data.year), x, baseline + (atTop ? 46 : 88));
        }
        ctx.textAlign = 'left'; ctx.fillStyle = text;
        ctx.font = '700 138px "Barlow Condensed", sans-serif';
        ctx.fillText(number.format(metrics.distance / 1000), 86, 1550, 570);
        ctx.font = '700 138px "Barlow Condensed", sans-serif';
        ctx.fillText(String(metrics.completed), 742, 1550, 250);
        ctx.fillStyle = muted; ctx.font = '600 25px "Manrope Variable", sans-serif';
        ctx.fillText(isRu ? 'КИЛОМЕТРОВ' : 'KILOMETRES', 90, 1602);
        ctx.fillText(isRu ? 'ПРОБЕЖЕК' : 'RUNS', 746, 1602);
        ctx.strokeStyle = '#ffffff22'; ctx.beginPath(); ctx.moveTo(86, 1660); ctx.lineTo(width - 86, 1660); ctx.stroke();
        ctx.textAlign = 'center'; ctx.fillStyle = muted; ctx.font = '500 23px "Manrope Variable", sans-serif';
        ctx.fillText(isRu ? 'ТВОИ МАРШРУТЫ. ТВОЯ ИСТОРИЯ.' : 'YOUR ROUTES. YOUR STORY.', width / 2, 1755);
        ctx.fillStyle = accent; ctx.font = '600 21px "Manrope Variable", sans-serif';
        ctx.fillText('atlas.runhub.fun', width / 2, 1824);
    }

    const initialCtx = initial.getContext('2d', { willReadFrequently: true });
    const finishedCtx = finished.getContext('2d', { willReadFrequently: true });
    initialCtx.scale(cacheScale, cacheScale); finishedCtx.scale(cacheScale, cacheScale);
    composition(initialCtx, 0);
    composition(finishedCtx, 1, 0.001);

    return {
        template,
        renderFinal(canvas) {
            const ctx = canvas.getContext('2d');
            ctx.save();
            ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
            ctx.drawImage(finished, 0, 0, width, height);
            ctx.restore();
        },
        isInitial(time) {
            const state = timeline(time, template.duration);
            return state.settled || (!state.shatter && state.build === 0);
        },
        render(canvas, time) {
            const ctx = canvas.getContext('2d');
            ctx.save();
            ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
            const state = timeline(time, template.duration);
            if (state.settled || (!state.shatter && state.build === 0)) ctx.drawImage(initial, 0, 0, width, height);
            else if (state.shatter) drawShatter(ctx, { fragments, finished, initial, state, width, height, accent });
            else composition(ctx, state.build, state.hold ? state.phase - 0.59 + 0.001 : 0);
            ctx.restore();
        },
        dispose() {
            customBody?.dispose();
            [routeLayer, initial, finished].forEach((canvas) => { canvas.width = 1; canvas.height = 1; });
        },
    };
}


export function createOrbitRenderer(data, options = {}) {
    return createPosterRenderer(data, options);
}


export async function loadRecapFonts() {
    await Promise.all([
        document.fonts.load('500 48px "Barlow Condensed"'),
        document.fonts.load('700 138px "Barlow Condensed"'),
        document.fonts.load('800 160px "Barlow Condensed"'),
        document.fonts.load('600 24px "Manrope Variable"'),
    ]);
    await document.fonts.ready;
}
