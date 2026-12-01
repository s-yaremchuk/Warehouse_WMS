import { Router } from 'express';
import { ProductController } from '../controllers/product.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { ProductCreateSchema, ProductUpdateSchema } from '../schemas/index.js';
import { Role } from '@prisma/client';

const router = Router();

router.use(authenticate);

router.get('/', ProductController.getAll);
router.get('/:id', ProductController.getById);
router.post('/', authorize([Role.ADMIN, Role.MANAGER]), validateBody(ProductCreateSchema), ProductController.create);
router.patch('/:id', authorize([Role.ADMIN, Role.MANAGER]), validateBody(ProductUpdateSchema), ProductController.update);

export default router;
