const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/auth');
const { validateUuidParam } = require('../middleware/validateUuid');

const router = express.Router();

router.param('id', validateUuidParam);

router.get('/notifications', authenticate, notificationController.listNotifications);
router.put('/notifications/:id/read', authenticate, notificationController.markRead);
router.put('/notifications/read-all', authenticate, notificationController.markAllRead);

module.exports = router;
