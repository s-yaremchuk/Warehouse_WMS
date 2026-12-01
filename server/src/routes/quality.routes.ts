import { Router } from 'express';
import { Role } from '@prisma/client';
import { QualityController } from '../controllers/quality.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { ReturnQualityInspectionSchema, ReturnWriteOffSchema } from '../schemas/index.js';

const router = Router();
router.use(authenticate);
router.get('/returns', QualityController.getReturns);
router.post('/returns/:id/inspect', authorize([Role.ADMIN, Role.MANAGER]), validateBody(ReturnQualityInspectionSchema), QualityController.inspect);
router.post('/returns/:id/write-off', authorize([Role.ADMIN, Role.MANAGER]), validateBody(ReturnWriteOffSchema), QualityController.writeOff);
export default router;
