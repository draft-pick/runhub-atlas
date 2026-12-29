export const templates = {
    orbit: {
        id: 'orbit', width: 1080, height: 1920, fps: 30, duration: 8,
        background: '#101418', accent: '#BDF550', text: '#F4F6F8', muted: '#7c8a96',
        fragments: 13, seed: 7189,
    },
    'route-dna': {
        id: 'route-dna', width: 1080, height: 1920, fps: 30, duration: 8,
        background: '#101418', accent: '#BDF550', text: '#F4F6F8', muted: '#7c8a96',
        fragments: 13, seed: 8213,
    },
};

export function configureTemplate(overrides = {}) {
    return { ...templates.orbit, ...overrides };
}
