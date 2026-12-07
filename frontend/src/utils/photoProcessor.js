// ============================================================
// CONFIGURATION
// ============================================================

export const PHOTO_CONFIG = Object.freeze({
    maxPhotos: 10,
    maxUploadSize: 10 * 1024 * 1024,
    maxSourceSize: 50 * 1024 * 1024,
    maxSourcePixels: 60_000_000,
    maxDimension: 1920,
    targetSize: 350 * 1024,
    initialQuality: 0.88,
    minQuality: 0.65,
    qualityStep: 0.05,
    outputType: 'image/webp',
    acceptedTypes: [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/heic',
        'image/heif',
    ],
});


// ============================================================
// ERRORS
// ============================================================

export class PhotoProcessingError extends Error {
    constructor(code, message) {
        super(message);

        this.name = 'PhotoProcessingError';
        this.code = code;
    }
}


// ============================================================
// VALIDATION
// ============================================================

export function validatePhoto(file) {
    if (!(file instanceof File) || file.size === 0) {
        throw new PhotoProcessingError(
            'invalid_file',
            'Invalid image file.',
        );
    }

    if (file.size > PHOTO_CONFIG.maxSourceSize) {
        throw new PhotoProcessingError(
            'file_too_large',
            'Source image is too large.',
        );
    }

    const supportedExtension =
        /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);

    if (
        !PHOTO_CONFIG.acceptedTypes.includes(file.type)
        && !supportedExtension
    ) {
        throw new PhotoProcessingError(
            'unsupported_format',
            'Unsupported image format.',
        );
    }
}


// ============================================================
// IMAGE DECODING
// ============================================================

async function loadImage(file) {
    const objectUrl = URL.createObjectURL(file);

    try {
        const image = new Image();

        image.decoding = 'async';
        image.src = objectUrl;

        await image.decode();

        if (!image.naturalWidth || !image.naturalHeight) {
            throw new Error('Invalid image dimensions.');
        }

        return {
            image,
            release: () => URL.revokeObjectURL(objectUrl),
        };
    } catch {
        URL.revokeObjectURL(objectUrl);

        throw new PhotoProcessingError(
            'decode_failed',
            'The browser could not decode this image.',
        );
    }
}


// ============================================================
// IMAGE DIMENSIONS
// ============================================================

function calculateDimensions(width, height) {
    const longestSide = Math.max(width, height);

    const scale = Math.min(
        1,
        PHOTO_CONFIG.maxDimension / longestSide,
    );

    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
    };
}


// ============================================================
// CANVAS
// ============================================================

function createCanvas(image, width, height) {
    const canvas = document.createElement('canvas');

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d', {
        alpha: false,
    });

    if (!context) {
        throw new PhotoProcessingError(
            'canvas_unavailable',
            'Canvas is unavailable.',
        );
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';

    // Flatten transparent areas onto a white background.
    context.fillStyle = '#FFFFFF';

    context.fillRect(
        0,
        0,
        width,
        height,
    );

    context.drawImage(
        image,
        0,
        0,
        width,
        height,
    );

    return canvas;
}


// ============================================================
// IMAGE ENCODING
// ============================================================

function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => {
                if (!blob) {
                    reject(
                        new PhotoProcessingError(
                            'encoding_failed',
                            'Image encoding failed.',
                        ),
                    );

                    return;
                }

                resolve(blob);
            },
            type,
            quality,
        );
    });
}


async function encodePhoto(canvas) {
    let quality = PHOTO_CONFIG.initialQuality;

    let outputType = PHOTO_CONFIG.outputType;

    let blob = await canvasToBlob(
        canvas,
        outputType,
        quality,
    );

    // Fallback for browsers without WebP encoding.
    if (blob.type !== outputType) {
        outputType = 'image/jpeg';

        blob = await canvasToBlob(
            canvas,
            outputType,
            quality,
        );
    }

    if (blob.type !== outputType) {
        throw new PhotoProcessingError(
            'encoding_failed',
            'Unsupported output format.',
        );
    }

    while (
        blob.size > PHOTO_CONFIG.targetSize
        && quality > PHOTO_CONFIG.minQuality
    ) {
        quality = Math.max(
            PHOTO_CONFIG.minQuality,
            quality - PHOTO_CONFIG.qualityStep,
        );

        blob = await canvasToBlob(
            canvas,
            outputType,
            quality,
        );
    }

    if (blob.size > PHOTO_CONFIG.maxUploadSize) {
        throw new PhotoProcessingError(
            'file_too_large',
            'Processed image is too large.',
        );
    }

    return blob;
}


// ============================================================
// OUTPUT FILE
// ============================================================

function createOutputFile(blob, originalName) {
    const baseName =
        originalName.replace(/\.[^.]+$/, '') || 'photo';

    const extension =
        blob.type === 'image/webp' ? 'webp' : 'jpg';

    return new File(
        [blob],
        `${baseName}.${extension}`,
        {
            type: blob.type,
            lastModified: Date.now(),
        },
    );
}


// ============================================================
// PUBLIC API
// ============================================================

export async function processPhoto(file) {
    validatePhoto(file);

    let imageResource = null;
    let canvas = null;

    try {
        imageResource = await loadImage(file);

        const { image } = imageResource;

        const originalWidth = image.naturalWidth;
        const originalHeight = image.naturalHeight;

        if (
            originalWidth * originalHeight
            > PHOTO_CONFIG.maxSourcePixels
        ) {
            throw new PhotoProcessingError(
                'resolution_too_large',
                'Image resolution is too large.',
            );
        }

        const { width, height } = calculateDimensions(
            originalWidth,
            originalHeight,
        );

        canvas = createCanvas(
            image,
            width,
            height,
        );

        const blob = await encodePhoto(canvas);

        const processedFile = createOutputFile(
            blob,
            file.name,
        );

        return {
            file: processedFile,

            width,
            height,

            originalWidth,
            originalHeight,

            originalSize: file.size,
            processedSize: processedFile.size,

            compressionRatio:
                processedFile.size / file.size,
        };
    } finally {
        if (imageResource) {
            imageResource.release();
        }

        if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
        }
    }
}


// ============================================================
// HELPERS
// ============================================================

export function formatPhotoSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return '0 KB';
    }

    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}


export default processPhoto;