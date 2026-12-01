import { Router } from 'express';
import authRoutes from './auth.routes.js';
import productRoutes from './product.routes.js';
import batchRoutes from './batch.routes.js';
import locationRoutes from './location.routes.js';
import stockRoutes from './stock.routes.js';
import inboundRoutes from './inbound.routes.js';
import outboundRoutes from './outbound.routes.js';
import movementRoutes from './movement.routes.js';
import qualityRoutes from './quality.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/products', productRoutes);
router.use('/batches', batchRoutes);
router.use('/locations', locationRoutes);
router.use('/stock', stockRoutes);
router.use('/inbound', inboundRoutes);
router.use('/outbound', outboundRoutes);
router.use('/movements', movementRoutes);
router.use('/quality', qualityRoutes);

export default router;
