import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useUser, useAuth as useClerkAuth, useClerk } from '@clerk/react';
import api from '../services/api';

const AuthContext = createContext(null);

const normalizePhone = (p) => {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : String(p).trim();
};

export function AuthProvider({ children }) {
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const { getToken } = useClerkAuth();
  const { signOut } = useClerk();

  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      if (saved && saved !== 'undefined' && saved !== 'null') {
        return JSON.parse(saved);
      }
    } catch (e) {
      // ignore storage errors
    }
    return null;
  });

  const syncWithBackend = useCallback(async () => {
    if (!isLoaded) return;

    if (!isSignedIn || !clerkUser) {
      setUser(null);
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      return;
    }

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
      isPhoneVerified: clerkUser.primaryPhoneNumber?.verification?.status === 'verified' || Boolean(cleanPhone),
      isEmailVerified: clerkUser.primaryEmailAddress?.verification?.status === 'verified',
    };

    setUser((prev) => ({ ...prev, ...optimisticUser }));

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
        localStorage.setItem('user', JSON.stringify(data));
        setUser(data);
      }
    } catch (err) {
      console.warn('Backend Clerk user sync warning:', err.message);
    }
  }, [isLoaded, isSignedIn, clerkUser, getToken]);

  useEffect(() => {
    syncWithBackend();
  }, [syncWithBackend]);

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
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    try {
      await signOut({ redirectUrl: '/' });
    } catch (e) {
      console.warn('Clerk signOut warning:', e.message);
    }
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, syncWithBackend, isAuthLoaded: isLoaded }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
