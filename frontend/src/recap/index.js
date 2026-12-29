import { createOrbitRenderer } from './renderer.js';
import { createRouteDnaRenderer } from './route-dna.js';
import { templates } from './templates.js';

const registry = new Map([
    ['orbit', { config: templates.orbit, createRenderer: createOrbitRenderer }],
    ['route-dna', { config: templates['route-dna'], createRenderer: createRouteDnaRenderer }],
]);

export function registerRecapTemplate(id, { config, createRenderer }) {
    if (registry.has(id) || typeof createRenderer !== 'function') throw new Error('Invalid or duplicate Recap template');
    registry.set(id, { config, createRenderer });
}

// Every template returns { template, render(canvas, time), renderFinal(canvas), dispose(), isInitial?(time) }.
// Preview and both exporters operate on this contract without knowing the template.
export function createRecapRenderer(data, options = {}) {
    const definition = registry.get(options.templateId || 'orbit');
    if (!definition) throw new Error('Unknown Recap template');
    return definition.createRenderer(data, { ...definition.config, ...options });
}
