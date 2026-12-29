export async function exportPoster(renderer, { signal, onProgress } = {}) {
    signal?.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = renderer.template.width; canvas.height = renderer.template.height;
    try {
        renderer.renderFinal(canvas);
        const blob = await new Promise((resolve, reject) => canvas.toBlob(
            (value) => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png',
        ));
        signal?.throwIfAborted(); onProgress?.(1);
        return blob;
    } finally { canvas.width = canvas.height = 1; }
}
