import authService from '../services/auth.service.js';
import { ok, asyncHandler } from '../utils/response.js';

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login({
    email: req.body.email,
    password: req.body.password,
    ip: req.ip,
  });
  return ok(res, result);
});

export const logout = asyncHandler(async (req, res) =>
  ok(res, await authService.logout(req.user, req.ip))
);

export const me = asyncHandler(async (req, res) => ok(res, await authService.me(req.user)));

export default { login, logout, me };
