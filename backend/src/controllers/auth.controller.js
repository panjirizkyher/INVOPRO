import authService from '../services/auth.service.js';
import { ok, asyncHandler } from '../utils/response.js';

export const login = asyncHandler((req, res) => {
  const result = authService.login({
    email: req.body.email,
    password: req.body.password,
    ip: req.ip,
  });
  return ok(res, result);
});

export const logout = asyncHandler((req, res) =>
  ok(res, authService.logout(req.user, req.ip))
);

export const me = asyncHandler((req, res) => ok(res, authService.me(req.user)));

export default { login, logout, me };
