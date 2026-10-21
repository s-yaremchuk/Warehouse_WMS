import { Router } from 'express';
import { StockController } from '../controllers/stock.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { StockTransferSchema } from '../schemas/index.js';
import { Role } from '@prisma/client';

const router = Router();

router.use(authenticate);

router.get('/', StockController.getCurrentStock);
router.post('/transfer', authorize([Role.ADMIN, Role.MANAGER, Role.OPERATOR]), validateBody(StockTransferSchema), StockController.transfer);
router.post('/allocate-fefo', authorize([Role.ADMIN, Role.MANAGER]), StockController.allocateFefo);
router.post('/adjust', authorize([Role.ADMIN, Role.MANAGER]), StockController.adjust);

export default router;
