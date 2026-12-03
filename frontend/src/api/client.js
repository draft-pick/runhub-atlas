import axios from 'axios';

export const api = axios.create({
    baseURL: '/api/',
    timeout: 30000,

    withCredentials: true,
    withXSRFToken: true,

    xsrfCookieName: 'csrftoken',
    xsrfHeaderName: 'X-CSRFToken',

    headers: {
        Accept: 'application/json',
    },
});

export default api;
