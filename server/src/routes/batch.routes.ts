import { Router } from 'express';
import { BatchController } from '../controllers/batch.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { BatchCreateSchema, BatchStatusUpdateSchema } from '../schemas/index.js';
import { Role } from '@prisma/client';

const router = Router();

router.use(authenticate);

router.get('/', BatchController.getAll);
router.get('/:id', BatchController.getById);
router.post('/', authorize([Role.ADMIN, Role.MANAGER]), validateBody(BatchCreateSchema), BatchController.create);
router.patch('/:id/status', authorize([Role.ADMIN, Role.MANAGER]), validateBody(BatchStatusUpdateSchema), BatchController.updateStatus);

export default router;
