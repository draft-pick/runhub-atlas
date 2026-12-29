export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const smooth = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };

export function timeline(time, duration = 8) {
    const phase = ((time % duration) + duration) % duration / duration;
    return {
        phase,
        build: clamp((phase - 0.0025) / 0.5875),
        hold: phase >= 0.59 && phase < 0.735,
        crack: smooth((phase - 0.71) / 0.055) * (1 - smooth((phase - 0.84) / 0.12)),
        explode: smooth((phase - 0.755) / 0.105),
        rebuild: smooth((phase - 0.85) / 0.14),
        shatter: phase >= 0.71 && phase < 0.99,
        reset: phase >= 0.85,
        settled: phase >= 0.99,
    };
}

export function accumulation(activities, progress) {
    const position = clamp(progress) * activities.length;
    const completed = Math.min(activities.length, Math.floor(position + 1e-8));
    const fraction = completed < activities.length ? position - completed : 0;
    let distance = 0;
    for (let i = 0; i < completed; i++) distance += Number(activities[i].distance_meters);
    distance += Number(activities[completed]?.distance_meters ?? 0) * fraction;
    return { completed, fraction, distance, position };
}
