
import api from '@/api/client';

export const recordsApi = {
    async getRecords() {
        const { data } = await api.get('records/');

        return data;
    },

    async getRecap(params, signal) {
        const { data } = await api.get('records/recap/', { params, signal });
        return data;
    },

    async getActivities({ limit = 50, offset = 0 } = {}) {
        const { data } = await api.get('records/activities/', {
            params: { limit, offset },
        });

        return data;
    },

    async getActivityTrack(activityId) {
        const { data } = await api.get(
            `records/activities/${encodeURIComponent(activityId)}/track/`,
        );

        return data;
    },

    async getStatistics() {
        const { data } = await api.get('records/statistics/');

        return data;
    },

    async getDistances() {
        const { data } = await api.get('records/distances/');

        return data;
    },

    async getPublicRecords(username) {
        const { data } = await api.get(
            `records/public/${encodeURIComponent(username)}/`,
        );

        return data;
    },
};

export default recordsApi;
