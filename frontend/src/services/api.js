import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

api.interceptors.request.use(async (config) => {
  try {
    // Prefer active Clerk session JWT token
    const clerkToken = await window.Clerk?.session?.getToken?.();
    if (clerkToken) {
      config.headers.Authorization = `Bearer ${clerkToken}`;
      return config;
    }
  } catch (e) {
    // Fall back to stored token if Clerk isn't ready
  }

  const token = localStorage.getItem('token');
  if (token && token !== 'undefined' && token !== 'null') {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      if (localStorage.getItem('token') === 'undefined' || localStorage.getItem('token') === 'null') {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
      }
    }
    return Promise.reject(error);
  }
);

export default api;
