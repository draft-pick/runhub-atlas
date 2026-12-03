
import api from '@/api/client';

export const recordsApi = {
    async getRecords() {
        const { data } = await api.get('records/');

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
