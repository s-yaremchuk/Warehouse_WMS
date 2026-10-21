import { Router } from 'express';
import { LocationController } from '../controllers/location.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { LocationCreateSchema } from '../schemas/index.js';
import { Role } from '@prisma/client';

const router = Router();

router.use(authenticate);

router.get('/', LocationController.getAll);
router.get('/:id', LocationController.getById);
router.get('/barcode/:barcode', LocationController.getByBarcode);
router.post('/', authorize([Role.ADMIN]), validateBody(LocationCreateSchema), LocationController.create);
router.patch('/:id/toggle-block', authorize([Role.ADMIN, Role.MANAGER]), LocationController.toggleBlock);

export default router;
