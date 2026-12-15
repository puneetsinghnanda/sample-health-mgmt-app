import { Router } from 'express';
import { requirePermission } from '../auth/identity';
import { asyncHandler } from '../middleware/asyncHandler';
import { ctx } from './context';

export const searchRouter = Router();

// UX-6: the top bar's global search over patients, doctors and appointments.
searchRouter.get(
  '/',
  requirePermission('patients:read'),
  requirePermission('doctors:read'),
  requirePermission('appointments:read'),
  asyncHandler(async (req, res) => {
    res.json(await ctx(req).services.search.search(req.query));
  }),
);
