import { mergeConfig } from 'vite';
import base from '../vite.config.js';

// Verification build only; the harness is absent from the production build.
export default mergeConfig(base, {
    build: {
        outDir: 'dist-recap-test',
        rolldownOptions: { input: { app: 'index.html', prototype: 'tests/recap-prototype.html' } },
    },
});
