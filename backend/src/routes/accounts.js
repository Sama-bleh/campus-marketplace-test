// SERVICE A routes (owner: Sama). Routes only map METHOD + PATH -> middleware -> controller.
const express = require('express');
const c = require('../controllers/accountsController');
const { requireAuth, requireRole } = require('../middleware/auth');
const verifyTurnstile = require('../middleware/turnstile');
const { rateLimit } = require('../middleware/rateLimit');

const loginLimiter = rateLimit({ name: 'login', max: 10, windowMs: 60_000 });          // 10 tries / minute / IP
const registerLimiter = rateLimit({ name: 'register', max: 5, windowMs: 10 * 60_000 }); // 5 sign-ups / 10 min / IP

const auth = express.Router();
auth.post('/register', registerLimiter, verifyTurnstile, c.register);
auth.post('/login', loginLimiter, c.login);

const users = express.Router();
users.use(requireAuth);
users.get('/me', c.getMe);
users.patch('/me', c.updateMe);
users.patch('/me/password', c.changePassword);

const admin = express.Router();
admin.use(requireAuth, requireRole('admin')); // every /api/admin route: logged in AND admin
admin.get('/stats', c.getStats);
admin.get('/reports', c.listReports);
admin.patch('/reports/:id', c.reviewReport);
admin.get('/users', c.listUsers);
admin.patch('/users/:id/status', c.setUserStatus);

module.exports = { auth, users, admin };
