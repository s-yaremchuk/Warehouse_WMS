import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { LoginSchema } from '../schemas/index.js';
import { authenticate } from '../middlewares/auth.middleware.js';

const router = Router();

router.post('/login', validateBody(LoginSchema), AuthController.login);
router.post('/refresh', AuthController.refresh);
router.get('/me', authenticate, AuthController.me);

export default router;
