import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { VISION_VERSION } from '../src/recap/silhouette/assets.js';

const root = new URL('../', import.meta.url);
const source = new URL('node_modules/@mediapipe/tasks-vision/', root);
const pkg = JSON.parse(await readFile(new URL('package.json', source), 'utf8'));
if (pkg.version !== VISION_VERSION) throw new Error('Update the pinned Route DNA runtime version before building');
const target = new URL(`public/recap-vision/${VISION_VERSION}/`, root);
await mkdir(target, { recursive: true });
for (const filename of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
    await copyFile(new URL(`wasm/${filename}`, source), new URL(filename, target));
}
for (const filename of ['LICENSE', 'NOTICE']) await copyFile(new URL(filename, source), new URL(filename, target));
const model = new URL('public/recap-models/pose_landmarker_lite.task', root);
const digest = createHash('sha256').update(await readFile(model)).digest('hex');
if (digest !== '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a') throw new Error('Unexpected Route DNA model bytes');
console.log(`Prepared local Route DNA runtime: ${fileURLToPath(target)}`);
