import { Router } from 'express';
import { InboundController } from '../controllers/inbound.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { InboundOrderCreateSchema, InboundReceiveLineSchema } from '../schemas/index.js';
import { Role } from '@prisma/client';

const router = Router();

router.use(authenticate);

router.get('/', InboundController.getAllOrders);
router.get('/:id', InboundController.getOrderById);
router.post('/', authorize([Role.ADMIN, Role.MANAGER]), validateBody(InboundOrderCreateSchema), InboundController.createOrder);
router.post('/receive', authorize([Role.ADMIN, Role.MANAGER, Role.OPERATOR]), validateBody(InboundReceiveLineSchema), InboundController.receiveLine);

export default router;
