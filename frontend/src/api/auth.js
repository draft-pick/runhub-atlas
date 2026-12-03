
import api from '@/api/client';

export const authApi = {
    async getCsrfToken() {
        const { data } = await api.get('accounts/csrf/');
        return data;
    },

    async login(credentials) {
        await this.getCsrfToken();

        const { data } = await api.post(
            'accounts/login/',
            credentials,
        );

        return data;
    },

    async logout() {
        await api.post('accounts/logout/');
    },

    async getCurrentUser() {
        const { data } = await api.get('accounts/me/');
        return data;
    },

    async updateCurrentUser(payload) {
        const { data } = await api.patch(
            'accounts/me/',
            payload,
        );

        return data;
    },

    async completeOnboarding() {
        const { data } = await api.post(
            'accounts/onboarding/complete/',
        );

        return data;
    },

    async changePassword(payload) {
        const { data } = await api.post(
            'accounts/password/change/',
            payload,
        );

        return data;
    },
};

export default authApi;
