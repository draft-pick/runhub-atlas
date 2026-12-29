const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif']);
const MAX_FILE_BYTES = 20 * 1024 * 1024;

// Keep one poster-sized raster, not the original camera image or an animated source.
export async function loadBackgroundImage(file) {
    if (!IMAGE_TYPES.has(file.type)) throw new Error('BACKGROUND_TYPE');
    if (file.size > MAX_FILE_BYTES) throw new Error('BACKGROUND_SIZE');
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
        image.src = url;
        await image.decode();
        if (!image.naturalWidth || !image.naturalHeight) throw new Error('BACKGROUND_DECODE');
        if (image.naturalWidth * image.naturalHeight > 40_000_000) throw new Error('BACKGROUND_SIZE');
        const canvas = document.createElement('canvas');
        canvas.width = 1080; canvas.height = 1920;
        const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
        const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
        canvas.getContext('2d').drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        return canvas;
    } catch (error) {
        if (error.message.startsWith('BACKGROUND_')) throw error;
        throw new Error('BACKGROUND_DECODE', { cause: error });
    } finally {
        image.src = ''; URL.revokeObjectURL(url);
    }
}
