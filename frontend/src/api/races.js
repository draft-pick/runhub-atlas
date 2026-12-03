
import api from '@/api/client';

export const racesApi = {
    // Race catalog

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


    // Race editions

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

    // Personal participations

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

    // Map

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

    // Upcoming races

    async getUpcomingRaces(params = {}) {
        const { data } = await api.get(
            'races/upcoming/',
            { params },
        );

        return data;
    },

    // Statistics

    async getStatistics(params = {}) {
        const { data } = await api.get(
            'races/statistics/',
            { params },
        );

        return data;
    },

    // Reference data

    async getStatuses() {
        const { data } = await api.get('races/statuses/');

        return data;
    },

    // Geocoding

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
