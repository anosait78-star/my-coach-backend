const express = require('express');
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const {
  playerLogin,
  playerMe,
  playerFamily,
  playerSwitch,
} = require('../controllers/playerAuth.controller');
const { protectPlayer } = require('../middleware/protectPlayer');
const validate = require('../middleware/validate');

const router = express.Router();

// حد دخول اللاعب: 30 محاولة فاشلة / 15 دقيقة / IP (الناجح لا يُحسب).
const playerLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  message: { success: false, message: 'تم تجاوز الحد المسموح به من محاولات تسجيل الدخول' },
  standardHeaders: true,
  legacyHeaders: false,
});

// POST /api/v1/auth/player/login
router.post(
  '/login',
  playerLoginLimiter,
  [
    body('username').notEmpty().withMessage('اسم المستخدم مطلوب'),
    body('password').notEmpty().withMessage('كلمة المرور مطلوبة'),
  ],
  validate,
  playerLogin
);

// GET /api/v1/auth/player/me
router.get('/me', protectPlayer, playerMe);

// ── عائلة الحسابات: عرض باقي الأفراد + التبديل بينهم بلا كلمة مرور ──
router.get('/family', protectPlayer, playerFamily);
router.post(
  '/switch',
  protectPlayer,
  [body('accountId').isMongoId().withMessage('معرّف الحساب غير صحيح')],
  validate,
  playerSwitch
);

module.exports = router;
