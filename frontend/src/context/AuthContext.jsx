import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useUser, useAuth as useClerkAuth, useClerk } from '@clerk/react';
import api from '../services/api';

const AuthContext = createContext(null);

const normalizePhone = (p) => {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : String(p).trim();
};

const readStoredUser = () => {
  try {
    const saved = localStorage.getItem('user');
    if (saved && saved !== 'undefined' && saved !== 'null') {
      return JSON.parse(saved);
    }
  } catch (e) {
    // ignore storage parse error
  }
  return null;
};

export function AuthProvider({ children }) {
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const { getToken } = useClerkAuth();
  const { signOut } = useClerk();

  const [user, setUser] = useState(() => readStoredUser());
  const [clerkTimedOut, setClerkTimedOut] = useState(false);

  // Never block UI indefinitely on slow/unavailable Clerk CDN (max 1.5s)
  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setClerkTimedOut(true), 1500);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  const syncWithBackend = useCallback(async () => {
    if (!isLoaded) return;

    // 1. If signed in via Clerk, sync Clerk profile -> MongoDB & keep persistent localStorage session
    if (isSignedIn && clerkUser) {
      const fullName =
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() ||
        clerkUser.unsafeMetadata?.fullName ||
        'SplitGo Rider';
      const rawPhone =
        clerkUser.primaryPhoneNumber?.phoneNumber ||
        clerkUser.phoneNumbers?.[0]?.phoneNumber ||
        clerkUser.unsafeMetadata?.phone ||
        '';
      const cleanPhone = normalizePhone(rawPhone);
      const email =
        clerkUser.primaryEmailAddress?.emailAddress ||
        clerkUser.emailAddresses?.[0]?.emailAddress ||
        '';
      const gender = clerkUser.unsafeMetadata?.gender === 'female' ? 'female' : 'male';

      const optimisticUser = {
        _id: clerkUser.id,
        clerkId: clerkUser.id,
        name: fullName,
        phone: cleanPhone,
        email,
        gender,
        role: 'rider',
        authProvider: 'clerk',
        isPhoneVerified: clerkUser.primaryPhoneNumber?.verification?.status === 'verified' || Boolean(cleanPhone),
        isEmailVerified: clerkUser.primaryEmailAddress?.verification?.status === 'verified',
      };

      setUser((prev) => {
        const merged = { ...prev, ...optimisticUser };
        localStorage.setItem('user', JSON.stringify(merged));
        return merged;
      });

      try {
        const token = await getToken();
        if (!token) return;

        const { data } = await api.post(
          '/auth/clerk-sync',
          {
            name: fullName,
            phone: cleanPhone,
            email,
            gender,
            isPhoneVerified: optimisticUser.isPhoneVerified,
            isEmailVerified: optimisticUser.isEmailVerified,
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );

        if (data) {
          const synced = { ...data, authProvider: 'clerk' };
          localStorage.setItem('user', JSON.stringify(synced));
          setUser(synced);
        }
      } catch (err) {
        console.warn('Backend Clerk user sync warning:', err.message);
      }
      return;
    }

    // 2. Not signed into Clerk — preserve any valid persistent JWT session in localStorage!
    // Never auto-logout a user who logged in with phone/JWT when refreshing or opening a new tab.
    const storedToken = localStorage.getItem('token');
    const storedUser = readStoredUser();
    if (storedToken && storedToken !== 'undefined' && storedToken !== 'null' && storedUser) {
      setUser(storedUser);
      try {
        const { data } = await api.get('/auth/me', {
          headers: { Authorization: `Bearer ${storedToken}` },
        });
        if (data) {
          const refreshed = { ...data, token: storedToken };
          localStorage.setItem('user', JSON.stringify(refreshed));
          setUser(refreshed);
        }
      } catch (err) {
        // Only clear session if backend explicitly rejects token as invalid/expired (401)
        if (err.response?.status === 401) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          setUser(null);
        }
      }
      return;
    }

    // Only clear if the stored session explicitly belonged to Clerk (and Clerk signed out elsewhere)
    if (storedUser?.authProvider === 'clerk') {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      setUser(null);
    }
  }, [isLoaded, isSignedIn, clerkUser, getToken]);

  useEffect(() => {
    syncWithBackend();
  }, [syncWithBackend]);

  // Keep auth state synchronized across browser tabs without logging out
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === 'user') {
        setUser(readStoredUser());
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const login = (userData) => {
    const existingToken = localStorage.getItem('token');
    const token = userData.token || (user && user.token) || (existingToken !== 'undefined' ? existingToken : null);

    if (token) {
      localStorage.setItem('token', token);
      const fullUserData = { ...userData, token };
      localStorage.setItem('user', JSON.stringify(fullUserData));
      setUser(fullUserData);
    } else {
      localStorage.setItem('user', JSON.stringify(userData));
      setUser(userData);
    }
  };

  const logout = async () => {
    const draftKey = user ? `splitgo_user_data_${user._id || user.phone || 'active'}` : null;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    if (draftKey) localStorage.removeItem(draftKey);
    setUser(null);
    try {
      if (isSignedIn) {
        await signOut({ redirectUrl: '/' });
      }
    } catch (e) {
      console.warn('Clerk signOut warning:', e.message);
    }
  };

  const isAuthenticated = Boolean(user || isSignedIn);
  const isAuthLoaded = Boolean(isLoaded || clerkTimedOut);

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        syncWithBackend,
        isAuthLoaded,
        isAuthenticated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
