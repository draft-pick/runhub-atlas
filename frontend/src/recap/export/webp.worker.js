import encode, { init } from '@jsquash/webp/encode.js';
import wasm from '@jsquash/webp/codec/enc/webp_enc.wasm?url';
import simd from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url';

let ready;
self.onmessage = async ({ data }) => {
    try {
        ready ??= init({ locateFile: (path) => path.includes('simd') ? simd : wasm });
        await ready;
        const pixels = new ImageData(new Uint8ClampedArray(data.buffer), data.width, data.height);
        const buffer = await encode(pixels, { quality: data.quality * 100, method: 3 });
        self.postMessage({ buffer }, [buffer]);
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
