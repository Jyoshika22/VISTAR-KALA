const express = require('express');
const { body } = require('express-validator');
const orderController = require('../controllers/orderController');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/role');
const validate = require('../middleware/validate');
const { validateUuidParam } = require('../middleware/validateUuid');

const router = express.Router();

router.param('id', validateUuidParam);

router.post(
  '/orders',
  authenticate,
  requireRole('buyer'),
  [
    body('productId').isString().notEmpty().withMessage('productId is required'),
    body('shippingAddress').isString().notEmpty().withMessage('shippingAddress is required'),
    body('quantity').optional().isInt({ min: 1 }).withMessage('quantity must be an integer greater than or equal to 1'),
  ],
  validate,
  orderController.createOrder,
);

router.get('/orders', authenticate, orderController.listOrders);
router.get('/orders/:id', authenticate, orderController.getOrder);
router.put('/orders/:id/status', authenticate, orderController.updateOrderStatus);

module.exports = router;
