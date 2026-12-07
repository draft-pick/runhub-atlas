import api from '@/api/client';

export const racesApi = {
    // ========================================================
    // RACE CATALOG
    // ========================================================

    async getRaces(params = {}) {
        const { data } = await api.get('races/', {
            params,
        });

        return data;
    },

    async getRace(id) {
        const { data } = await api.get(`races/${id}/`);

        return data;
    },

    async createRace(payload) {
        const { data } = await api.post('races/', payload);

        return data;
    },

    async updateRace(id, payload) {
        const { data } = await api.patch(
            `races/${id}/`,
            payload,
        );

        return data;
    },

    async deleteRace(id) {
        await api.delete(`races/${id}/`);
    },

    // ========================================================
    // RACE EDITIONS
    // ========================================================

    async getEditions(params = {}) {
        const { data } = await api.get('races/editions/', {
            params,
        });

        return data;
    },

    async createEdition(payload) {
        const { data } = await api.post(
            'races/editions/',
            payload,
        );

        return data;
    },

    // ========================================================
    // PERSONAL PARTICIPATIONS
    // ========================================================

    async getParticipations(params = {}) {
        const { data } = await api.get(
            'races/participations/',
            { params },
        );

        return data;
    },

    async getParticipation(id) {
        const { data } = await api.get(
            `races/participations/${id}/`,
        );

        return data;
    },

    async createParticipation(payload) {
        const { data } = await api.post(
            'races/participations/',
            payload,
        );

        return data;
    },

    async updateParticipation(id, payload) {
        const { data } = await api.patch(
            `races/participations/${id}/`,
            payload,
        );

        return data;
    },

    async deleteParticipation(id) {
        await api.delete(
            `races/participations/${id}/`,
        );
    },

    // ========================================================
    // PHOTO GALLERY
    // ========================================================

    async getParticipationPhotos(
        participationId,
        { signal } = {},
    ) {
        const { data } = await api.get(
            `races/participations/${participationId}/photos/`,
            { signal },
        );

        return data;
    },

    async uploadParticipationPhoto(
        participationId,
        file,
        {
            onUploadProgress,
            signal,
        } = {},
    ) {
        const formData = new FormData();

        formData.append('image', file);

        const { data } = await api.post(
            `races/participations/${participationId}/photos/`,
            formData,
            {
                timeout: 120000,
                signal,
                onUploadProgress,
            },
        );

        return data;
    },

    async deleteParticipationPhoto(
        participationId,
        photoId,
    ) {
        const { data } = await api.delete(
            `races/participations/${participationId}/photos/${photoId}/`,
        );

        return data;
    },

    async setParticipationPhotoCover(
        participationId,
        photoId,
    ) {
        const { data } = await api.patch(
            `races/participations/${participationId}/photos/cover/`,
            {
                photo_id: photoId,
            },
        );

        return data;
    },

    async reorderParticipationPhotos(
        participationId,
        photoIds,
    ) {
        const { data } = await api.patch(
            `races/participations/${participationId}/photos/reorder/`,
            {
                photo_ids: photoIds,
            },
        );

        return data;
    },

    // ========================================================
    // MAP MARKER TYPE
    // ========================================================

    async updateParticipationMapMarkerType(
        participationId,
        markerType,
    ) {
        const { data } = await api.patch(
            `races/participations/${participationId}/map-marker-type/`,
            {
                map_marker_type: markerType,
            },
        );

        return data;
    },

    // ========================================================
    // MAP
    // ========================================================

    async getMapMarkers(params = {}) {
        const { data } = await api.get('races/map/', {
            params,
        });

        return data;
    },

    async getMapFilters() {
        const { data } = await api.get(
            'races/map/filters/',
        );

        return data;
    },

    // ========================================================
    // UPCOMING RACES
    // ========================================================

    async getUpcomingRaces(params = {}) {
        const { data } = await api.get(
            'races/upcoming/',
            { params },
        );

        return data;
    },

    // ========================================================
    // STATISTICS
    // ========================================================

    async getStatistics(params = {}) {
        const { data } = await api.get(
            'races/statistics/',
            { params },
        );

        return data;
    },

    // ========================================================
    // REFERENCE DATA
    // ========================================================

    async getStatuses() {
        const { data } = await api.get('races/statuses/');

        return data;
    },

    // ========================================================
    // GEOCODING
    // ========================================================

    async geocodeCity(country, city) {
        const { data } = await api.get('races/geocoding/', {
            params: {
                country,
                city,
            },
        });

        return data;
    },
};

export default racesApi;