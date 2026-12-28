// RIFF/ANIM/ANMF per https://developers.google.com/speed/webp/docs/riff_container
const ascii = (value) => new TextEncoder().encode(value);
function uint24(bytes, offset, value) {
    bytes[offset] = value & 255; bytes[offset + 1] = (value >>> 8) & 255; bytes[offset + 2] = (value >>> 16) & 255;
}
function chunk(type, data) {
    const result = new Uint8Array(8 + data.length + (data.length % 2));
    result.set(ascii(type)); new DataView(result.buffer).setUint32(4, data.length, true); result.set(data, 8);
    return result;
}

export function webpFrameChunks(buffer) {
    const bytes = new Uint8Array(buffer);
    if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'RIFF' || new TextDecoder().decode(bytes.subarray(8, 12)) !== 'WEBP') {
        throw new Error('Invalid WebP frame');
    }
    const parts = [];
    for (let offset = 12; offset + 8 <= bytes.length;) {
        const size = new DataView(buffer).getUint32(offset + 4, true);
        const end = offset + 8 + size + (size % 2);
        if (end > bytes.length) throw new Error('Truncated WebP chunk');
        const type = new TextDecoder().decode(bytes.subarray(offset, offset + 4));
        if (['ALPH', 'VP8 ', 'VP8L'].includes(type)) parts.push(bytes.slice(offset, end));
        offset = end;
    }
    if (!parts.length) throw new Error('Missing WebP image data');
    return parts;
}

export function animatedWebp(width, height, frames) {
    const extended = new Uint8Array(10);
    extended[0] = 0x12; // Animation + alpha.
    uint24(extended, 4, width - 1); uint24(extended, 7, height - 1);
    const animation = new Uint8Array(6); // Transparent background, infinite loop (0).
    const parts = [ascii('WEBP'), chunk('VP8X', extended), chunk('ANIM', animation)];
    for (const frame of frames) {
        const imageParts = webpFrameChunks(frame.buffer);
        const header = new Uint8Array(16);
        uint24(header, 0, frame.x / 2); uint24(header, 3, frame.y / 2);
        uint24(header, 6, frame.width - 1); uint24(header, 9, frame.height - 1);
        uint24(header, 12, frame.duration);
        header[15] = 0; // Blend sparse deltas; keep previous canvas.
        const size = 16 + imageParts.reduce((total, part) => total + part.length, 0);
        const payload = new Uint8Array(size); payload.set(header);
        let offset = 16;
        for (const part of imageParts) { payload.set(part, offset); offset += part.length; }
        parts.push(chunk('ANMF', payload));
    }
    const riff = new Uint8Array(8); riff.set(ascii('RIFF'));
    new DataView(riff.buffer).setUint32(4, parts.reduce((total, part) => total + part.length, 0), true);
    return new Blob([riff, ...parts], { type: 'image/webp' });
}
