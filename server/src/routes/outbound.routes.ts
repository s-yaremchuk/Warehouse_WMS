import { Router } from 'express';
import { OutboundController } from '../controllers/outbound.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { OutboundOrderCreateSchema, OutboundPickLineSchema, OutboundCancelSchema, OutboundReturnSchema } from '../schemas/index.js';
import { Role } from '@prisma/client';

const router = Router();

router.use(authenticate);

router.get('/', OutboundController.getAllOrders);
router.get('/:id', OutboundController.getOrderById);
router.post('/', authorize([Role.ADMIN, Role.MANAGER]), validateBody(OutboundOrderCreateSchema), OutboundController.createOrder);
router.post('/:id/allocate', authorize([Role.ADMIN, Role.MANAGER]), OutboundController.allocateOrder);
router.post('/:id/pick', authorize([Role.ADMIN, Role.MANAGER, Role.OPERATOR]), validateBody(OutboundPickLineSchema), OutboundController.pickLine);
router.patch('/:id/dispatch', authorize([Role.ADMIN, Role.MANAGER]), OutboundController.dispatchOrder);
router.patch('/:id/cancel', authorize([Role.ADMIN, Role.MANAGER]), validateBody(OutboundCancelSchema), OutboundController.cancelOrder);
router.post('/:id/returns', authorize([Role.ADMIN, Role.MANAGER, Role.OPERATOR]), validateBody(OutboundReturnSchema), OutboundController.returnStock);

export default router;
