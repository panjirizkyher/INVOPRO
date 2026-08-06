import React, { createContext, useContext, useState, useEffect } from 'react';
import type { User } from '../types';
import { api, setToken, clearToken, getToken } from '../services/api';
interface Ctx { user:User|null; login:(e:string,p:string)=>Promise<void>; logout:()=>void; can:(p:string)=>boolean; }
const AuthCtx = createContext<Ctx>(null!);
export const AuthProvider = ({children}:{children:React.ReactNode}) => {
  const [user,setUser] = useState<User|null>(null);
  useEffect(()=>{ const t=getToken(); if(t) api.get('/auth/me').then(r=>setUser(r.data.user)).catch(()=>clearToken()); },[]);
  const login = async (email:string,password:string) => {
    const r = await api.post('/auth/login',{email,password});
    setToken(r.data.token); setUser(r.data.user);
  };
  const logout = () => { clearToken(); setUser(null); };
  const can = (p:string) => !!user?.perms.includes(p);
  return <AuthCtx.Provider value={{user,login,logout,can}}>{children}</AuthCtx.Provider>;
};
export const useAuth = () => useContext(AuthCtx);
