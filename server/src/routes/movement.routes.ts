import { Router } from 'express';
import { MovementController } from '../controllers/movement.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';

const router = Router();

router.use(authenticate);

router.get('/', MovementController.getAll);
router.get('/page', MovementController.getPage);

export default router;
