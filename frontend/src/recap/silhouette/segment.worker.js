import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { VISION_PATH, MODEL_PATH } from './assets.js';

// This worker is intentionally same-origin only, including SDK diagnostics.
// Photos, model inputs and telemetry must never leave the Atlas origin.
const localURL = (value) => new URL(value, self.location.href).origin === self.location.origin;
const localFetch = self.fetch.bind(self);
self.fetch = (input, options) => {
    const url = typeof input === 'string' || input instanceof URL ? input : input.url;
    if (!localURL(url)) return Promise.reject(new DOMException('External requests are disabled', 'SecurityError'));
    return localFetch(input, options);
};
const open = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (method, url, ...options) {
    if (!localURL(url)) throw new DOMException('External requests are disabled', 'SecurityError');
    return open.call(this, method, url, ...options);
};

self.onmessage = async ({ data }) => {
    let landmarker, payload;
    try {
        self.postMessage({ stage: 'loading' });
        const origin = self.location.origin;
        const files = await FilesetResolver.forVisionTasks(`${origin}${VISION_PATH}`, true);
        landmarker = await PoseLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: `${origin}${MODEL_PATH}`, delegate: 'CPU' },
            canvas: new OffscreenCanvas(data.image.width, data.image.height),
            runningMode: 'IMAGE', numPoses: 2, outputSegmentationMasks: false,
            minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5,
        });
        self.postMessage({ stage: 'processing' });
        let personCount = 0;
        landmarker.detect(data.image, (result) => { personCount = result.landmarks.length; });
        if (personCount === 0) payload = { error: 'DNA_NO_PERSON' };
        else if (personCount > 1) payload = { error: 'DNA_MULTIPLE_PEOPLE' };
        else {
            // Validate the single-person contract before requesting masks. This also
            // avoids multi-mask packing differences across browser raster backends.
            await landmarker.setOptions({ numPoses: 1, outputSegmentationMasks: true });
            landmarker.detect(data.image, (result) => {
                const mask = result.segmentationMasks?.[0];
                if (!mask) { payload = { error: 'DNA_NO_MASK' }; return; }
                const confidence = new Float32Array(mask.getAsFloat32Array());
                payload = { confidence: confidence.buffer, width: mask.width, height: mask.height };
            });
        }
        payload ??= { error: 'DNA_NO_MASK' };
    } catch (error) {
        console.warn('Route DNA local processing failed:', error.message);
        payload = { error: error.message.startsWith('DNA_') ? error.message : 'DNA_PROCESSING_FAILED' };
    } finally {
        // The worker is terminated after the response. A diagnostic/cleanup error
        // must not replace a successful mask or a specific photo-validation error.
        try { landmarker?.close(); } catch { /* Worker termination releases the runtime. */ }
        data.image.close();
    }
    self.postMessage(payload, payload.confidence ? [payload.confidence] : []);
};
