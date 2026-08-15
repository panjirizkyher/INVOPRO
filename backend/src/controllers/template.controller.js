import { ok, created, asyncHandler } from '../utils/response.js';
import * as svc from '../services/templateEngine.service.js';
import fs from 'node:fs';

export const list = asyncHandler(async (req, res) => ok(res, await svc.listTemplates()));
export const getOne = asyncHandler(async (req, res) => ok(res, await svc.getTemplateById(req.params.id)));
export const create = asyncHandler(async (req, res) =>
  created(res, await svc.createTemplate(req.body, req.user.id)));
export const update = asyncHandler(async (req, res) =>
  ok(res, await svc.updateTemplate(req.params.id, req.body, req.user.id)));
export const setActive = asyncHandler(async (req, res) =>
  ok(res, await svc.setActive(req.params.id, req.body.active !== false)));
export const setMappings = asyncHandler(async (req, res) =>
  ok(res, await svc.setMappings(req.params.id, req.body.mappings || [])));
export const setValidations = asyncHandler(async (req, res) =>
  ok(res, await svc.setValidations(req.params.id, req.body.validations || [])));

export const process = asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'File wajib diupload' });
  // upload middleware uses diskStorage -> read the saved file into a Buffer
  // (processExcel expects a Buffer for wb.xlsx.load)
  const buffer = await fs.promises.readFile(req.file.path);
  const result = await svc.processExcel(
    req.params.id, buffer, req.file.originalname, req.user.id,
    // DB MANAGEMENT: simpan nama file UUID agar file lama bisa dibersihkan
    req.file.filename,
  );
  ok(res, result);
});

export const preview = asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'File wajib diupload' });
  const buffer = await fs.promises.readFile(req.file.path);
  const result = await svc.previewExcel(req.params.id, buffer, req.user.id);
  ok(res, result);
});

export default { list, getOne, create, update, setActive, setMappings, setValidations, process, preview };
