export async function supportsMp4(width = 1080, height = 1920) {
    if (typeof VideoEncoder === 'undefined') return false;
    const { canEncodeVideo } = await import('mediabunny');
    return canEncodeVideo('avc', { width, height });
}

export async function exportMp4(renderer, { signal, onProgress } = {}) {
    const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, Quality } = await import('mediabunny');
    const { width, height, fps, duration } = renderer.template;
    if (!await supportsMp4(width, height)) throw new Error('H264_UNSUPPORTED');
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat(), target });
    const source = new CanvasSource(canvas, { codec: 'avc', quality: new Quality({ bitrate: 4_000_000 }), keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: fps });
    try {
        await output.start();
        const count = Math.round(duration * fps);
        for (let frame = 0; frame < count; frame++) {
            signal?.throwIfAborted(); renderer.render(canvas, frame / fps);
            await source.add(frame / fps, 1 / fps);
            onProgress?.((frame + 1) / count);
            if (frame % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        signal?.throwIfAborted(); source.close(); await output.finalize();
        return new Blob([target.buffer], { type: 'video/mp4' });
    } catch (error) {
        await output.cancel(); throw error;
    } finally { canvas.width = canvas.height = 1; }
}
