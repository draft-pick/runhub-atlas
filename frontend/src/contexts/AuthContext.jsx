
import {
    createContext,
    useState,
    useEffect,
    useCallback,
    useMemo,
} from 'react';

import authApi from '@/api/auth';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const isAuthenticated = Boolean(user);

    const needsOnboarding =
        isAuthenticated &&
        user?.athlete_profile?.onboarding_completed === false;

    const refreshUser = useCallback(async () => {
        setError(null);

        try {
            const currentUser = await authApi.getCurrentUser();

            setUser(currentUser);

            return currentUser;
        } catch (err) {
            const status = err.response?.status;

            if (status === 401 || status === 403) {
                setUser(null);
                return null;
            }

            setError(err);
            throw err;
        }
    }, []);

    useEffect(() => {
        refreshUser()
            .catch(() => {})
            .finally(() => setIsLoading(false));
    }, [refreshUser]);

    const login = useCallback(async (credentials) => {
        setError(null);

        const data = await authApi.login(credentials);

        setUser(data.user);

        return data.user;
    }, []);

    const logout = useCallback(async () => {
        await authApi.logout();

        setUser(null);
        setError(null);
    }, []);

    const updateUser = useCallback(async (payload) => {
        const updatedUser =
            await authApi.updateCurrentUser(payload);

        setUser(updatedUser);

        return updatedUser;
    }, []);

    const completeOnboarding = useCallback(async () => {
        const updatedUser =
            await authApi.completeOnboarding();

        setUser(updatedUser);

        return updatedUser;
    }, []);

    const contextValue = useMemo(
        () => ({
            user,
            isLoading,
            isAuthenticated,
            needsOnboarding,
            error,
            login,
            logout,
            refreshUser,
            updateUser,
            completeOnboarding,
        }),
        [
            user,
            isLoading,
            isAuthenticated,
            needsOnboarding,
            error,
            login,
            logout,
            refreshUser,
            updateUser,
            completeOnboarding,
        ],
    );

    return (
        <AuthContext.Provider value={contextValue}>
            {children}
        </AuthContext.Provider>
    );
}
