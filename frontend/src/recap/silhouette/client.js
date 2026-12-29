const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif']);

async function photoBitmap(file, signal) {
    if (!IMAGE_TYPES.has(file.type)) throw new Error('DNA_IMAGE_TYPE');
    if (file.size > 20 * 1024 * 1024) throw new Error('DNA_IMAGE_SIZE');
    signal?.throwIfAborted();
    const url = URL.createObjectURL(file), image = new Image();
    try {
        image.src = url; await image.decode();
        signal?.throwIfAborted();
        if (!image.naturalWidth || !image.naturalHeight) throw new Error('DNA_IMAGE_DECODE');
        if (image.naturalWidth * image.naturalHeight > 40_000_000) throw new Error('DNA_IMAGE_SIZE');
        const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const bitmap = await createImageBitmap(canvas);
        return { bitmap, source: canvas };
    } catch (error) {
        if (error.name === 'AbortError' || error.message.startsWith('DNA_')) throw error;
        throw new Error('DNA_IMAGE_DECODE', { cause: error });
    } finally { image.src = ''; URL.revokeObjectURL(url); }
}

export async function segmentAthlete(file, { signal, onStage } = {}) {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') throw new Error('DNA_UNSUPPORTED');
    const { bitmap: image, source } = await photoBitmap(file, signal);
    if (signal?.aborted) { source.width = source.height = 1; image.close(); signal.throwIfAborted(); }
    let worker;
    try { worker = new Worker(new URL('./segment.worker.js', import.meta.url), { type: 'module' }); }
    catch (error) { source.width = source.height = 1; image.close(); throw new Error('DNA_PROCESSING_FAILED', { cause: error }); }
    return new Promise((resolve, reject) => {
        const finish = (keepSource = false) => { if (!keepSource) source.width = source.height = 1; signal?.removeEventListener('abort', abort); worker.terminate(); };
        const abort = () => { finish(); reject(new DOMException('Cancelled', 'AbortError')); };
        signal?.addEventListener('abort', abort);
        worker.onmessage = ({ data }) => {
            if (data.stage) { onStage?.(data.stage); return; }
            finish(!data.error);
            if (data.error) reject(new Error(data.error));
            else resolve({ confidence: new Float32Array(data.confidence), width: data.width, height: data.height, source });
        };
        worker.onerror = () => { finish(); reject(new Error('DNA_PROCESSING_FAILED')); };
        worker.postMessage({ image }, [image]);
    });
}
