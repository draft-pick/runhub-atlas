import { animatedWebp } from './webp-mux.js';

const toBlob = (canvas, quality) => new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('WebP encoding failed')), 'image/webp', quality,
));
// Ignore sub-visual colour noise, but retain the last transmitted pixel as reference:
// small changes accumulate and are eventually transmitted rather than drifting forever.
function changed(a, b) {
    return a !== b && (Math.abs((a & 255) - (b & 255)) > 3
        || Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)) > 3
        || Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)) > 3);
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function exportWebp(renderer, { signal, onProgress, quality = 0.64, forceWasm = false } = {}) {
    const { width, height, fps, duration } = renderer.template;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const delta = document.createElement('canvas');
    const probe = document.createElement('canvas'); probe.width = probe.height = 1;
    const native = !forceWasm && (await toBlob(probe, quality)).type === 'image/webp';
    let worker;
    if (!native) worker = new Worker(new URL('./webp.worker.js', import.meta.url), { type: 'module' });
    let rejectPending;
    const abort = () => { worker?.terminate(); rejectPending?.(new DOMException('Cancelled', 'AbortError')); };
    signal?.addEventListener('abort', abort);
    const frames = [];
    let previous, emptyBuffer;
    async function encodeFrame(sparse) {
        if (native) return (await toBlob(delta, quality)).arrayBuffer();
        return new Promise((resolve, reject) => {
            rejectPending = reject;
            worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.buffer);
            worker.onerror = () => reject(new Error('WebP encoder failed'));
            worker.postMessage({ width: sparse.width, height: sparse.height, buffer: sparse.data.buffer, quality }, [sparse.data.buffer]);
        });
    }
    const frameCount = Math.round(duration * fps);
    try {
        for (let frame = 0; frame < frameCount; frame++) {
            signal?.throwIfAborted();
            renderer.render(canvas, frame / fps);
            const image = ctx.getImageData(0, 0, width, height);
            const current = new Uint32Array(image.data.buffer);
            let minX = width, minY = height, maxX = -1, maxY = -1;
            if (previous) {
                for (let index = 0; index < current.length; index++) {
                    if (!changed(current[index], previous[index])) continue;
                    const x = index % width, y = Math.floor(index / width);
                    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
                    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
                }
            } else { minX = minY = 0; maxX = width - 1; maxY = height - 1; }
            const frameDuration = Math.round((frame + 1) * 1000 / fps) - Math.round(frame * 1000 / fps);
            if (frames.length && renderer.isInitial?.(frame / fps)) {
                // Exact same encoded initial image at the seam, without a second lossy encode.
                frames.push({ ...frames[0], duration: frameDuration });
                previous = current;
            } else if (maxX < 0 && frames.length) {
                if (!emptyBuffer) {
                    delta.width = delta.height = 1;
                    const sparse = delta.getContext('2d').createImageData(1, 1);
                    emptyBuffer = await encodeFrame(sparse);
                }
                frames.push({ buffer: emptyBuffer, width: 1, height: 1, x: 0, y: 0, duration: frameDuration });
            } else {
                minX -= minX % 2; minY -= minY % 2;
                const w = maxX - minX + 1, h = maxY - minY + 1;
                delta.width = w; delta.height = h;
                const deltaCtx = delta.getContext('2d');
                const sparse = deltaCtx.createImageData(w, h);
                const target = new Uint32Array(sparse.data.buffer);
                for (let y = 0; y < h; y++) {
                    for (let x = 0; x < w; x++) {
                        const source = (minY + y) * width + minX + x;
                        if (!previous || changed(current[source], previous[source])) {
                            target[y * w + x] = current[source];
                            if (previous) previous[source] = current[source];
                        }
                    }
                }
                deltaCtx.putImageData(sparse, 0, 0);
                const buffer = await encodeFrame(sparse);
                frames.push({ buffer, width: w, height: h, x: minX, y: minY, duration: frameDuration });
            }
            previous ??= current;
            onProgress?.((frame + 1) / frameCount);
            await pause();
        }
        signal?.throwIfAborted();
        return animatedWebp(width, height, frames);
    } finally {
        signal?.removeEventListener('abort', abort); worker?.terminate();
        canvas.width = canvas.height = delta.width = delta.height = 1;
    }
}
