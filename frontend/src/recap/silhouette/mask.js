export function maskGeometry(confidence, width, height, threshold = 0.5) {
    let minX = width, minY = height, maxX = -1, maxY = -1, area = 0;
    const binary = new Uint8Array(width * height);
    for (let i = 0; i < binary.length; i++) {
        if (!(confidence[i] >= threshold)) continue;
        binary[i] = 1; area++;
        const x = i % width, y = Math.floor(i / width);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    if (area < Math.max(16, width * height * 0.003) || maxX <= minX || maxY <= minY) throw new Error('DNA_NO_MASK');
    return { binary, minX, minY, width: maxX - minX + 1, height: maxY - minY + 1, area };
}

export function createSilhouette(photo, threshold = 0.5) {
    if (!photo) return null;
    const geometry = maskGeometry(photo.confidence, photo.width, photo.height, threshold);
    const canvas = document.createElement('canvas'), outline = document.createElement('canvas');
    canvas.width = outline.width = geometry.width + 4;
    canvas.height = outline.height = geometry.height + 4;
    const ctx = canvas.getContext('2d'), edgeCtx = outline.getContext('2d');
    const pixels = ctx.createImageData(canvas.width, canvas.height), edges = edgeCtx.createImageData(canvas.width, canvas.height);
    const { binary, minX, minY } = geometry;
    for (let y = 0; y < geometry.height; y++) {
        for (let x = 0; x < geometry.width; x++) {
            const source = (y + minY) * photo.width + x + minX;
            if (!binary[source]) continue;
            const target = ((y + 2) * canvas.width + x + 2) * 4;
            pixels.data.set([255, 255, 255, 255], target);
            if (x + minX === 0 || x + minX === photo.width - 1 || y + minY === 0 || y + minY === photo.height - 1
                || !binary[source - 1] || !binary[source + 1] || !binary[source - photo.width] || !binary[source + photo.width]) {
                edges.data.set([255, 255, 255, 255], target);
            }
        }
    }
    ctx.putImageData(pixels, 0, 0); edgeCtx.putImageData(edges, 0, 0);
    const portrait = document.createElement('canvas');
    portrait.width = canvas.width; portrait.height = canvas.height;
    if (photo.source) {
        const portraitCtx = portrait.getContext('2d');
        portraitCtx.drawImage(photo.source, minX, minY, geometry.width, geometry.height, 2, 2, geometry.width, geometry.height);
        portraitCtx.globalCompositeOperation = 'destination-in';
        portraitCtx.drawImage(canvas, 0, 0);
    }
    return { canvas, outline, portrait, aspect: canvas.width / canvas.height };
}
