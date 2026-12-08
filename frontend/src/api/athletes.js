import api from '@/api/client';

export const athletesApi = {
    async getAthletes() {
        const { data } = await api.get('accounts/athletes/');

        return data;
    },

    async getAthlete(username) {
        const { data } = await api.get(
            `accounts/public/${encodeURIComponent(username)}/`,
        );

        return data;
    },

    async uploadAvatar(file) {
        const formData = new FormData();

        formData.append('avatar', file);

        const { data } = await api.post(
            'accounts/profile/avatar/',
            formData,
        );

        return data;
    },

    async deleteAvatar() {
        const { data } = await api.delete(
            'accounts/profile/avatar/',
        );

        return data;
    },
};