import axios from 'axios';
import { useAuthStore } from '../stores/authStore';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err: unknown) => {
    // 401 no próprio login é credencial inválida: deixa a tela tratar o erro
    const isLoginRequest = axios.isAxiosError(err) && err.config?.url === '/auth/login';
    if (axios.isAxiosError(err) && err.response?.status === 401 && !isLoginRequest) {
      useAuthStore.getState().clearSession();
      window.location.href = '/login';
    }
    return Promise.reject(err);
  },
);

export default api;
