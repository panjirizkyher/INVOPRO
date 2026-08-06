import axios from 'axios';
import { API_URL } from '../constants/theme';
const client = axios.create({ baseURL: API_URL });
client.interceptors.request.use(cfg => {
  const t = localStorage.getItem('wipms_token');
  if (t) cfg.headers.Authorization = 'Bearer ' + t;
  return cfg;
});
export const api = client;
export const setToken = (t:string) => localStorage.setItem('wipms_token', t);
export const getToken = () => localStorage.getItem('wipms_token');
export const clearToken = () => localStorage.removeItem('wipms_token');
