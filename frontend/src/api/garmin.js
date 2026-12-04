import api from '@/api/client';

export const garminApi = {
    async getStatus({ signal } = {}) {
        const { data } = await api.get(
            'records/garmin/status/',
            { signal },
        );

        return data;
    },

    async requestSync() {
        const { data } = await api.post(
            'records/garmin/sync/',
        );

        return data;
    },

    async connect(payload) {
        const { data } = await api.post(
            'records/garmin/connect/',
            payload,
        );

        return data;
    },

    async verify() {
        const { data } = await api.post(
            'records/garmin/verify/',
        );

        return data;
    },

    async disconnect() {
        const { data } = await api.post(
            'records/garmin/disconnect/',
        );

        return data;
    },

    async updateSettings(payload) {
        const { data } = await api.patch(
            'records/garmin/settings/',
            payload,
        );

        return data;
    },
};

export default garminApi;