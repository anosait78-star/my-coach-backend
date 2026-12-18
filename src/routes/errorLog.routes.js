const express = require('express');
const rateLimit = require('express-rate-limit');
const ErrorLog = require('../models/errorLog.model');
const AppError = require('../utils/AppError');
const { sendSuccess } = require('../utils/apiResponse');
const { protect, restrictTo } = require('../middleware/auth.middleware');
const { verifyToken } = require('../utils/jwt');

const router = express.Router();

// الرمز يُفحص على الخادم (لا داخل التطبيق) حتى لا يُستخرج من ملفات الويب.
const PIN = process.env.ERROR_LOGS_PIN || '2012';
const requirePin = (req, res, next) => {
  if (String(req.headers['x-logs-pin'] || '') !== PIN) {
    return next(new AppError('رمز سجل الأخطاء غير صحيح', 403));
  }
  next();
};

// POST /error-logs/client — التطبيق يبلّغ عن خطأ. مفتوح (قد يقع الخطأ قبل
// تسجيل الدخول) مع حد للطلبات؛ إن وُجد توكن صالح نربط الخطأ بصاحبه.
router.post(
  '/client',
  rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    const b = req.body || {};
    let userId = null;
    let userRole = '';
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      try {
        const d = verifyToken(auth.slice(7));
        userId = d.id || null;
        userRole = d.type === 'player' ? 'player' : 'admin';
      } catch (_) { /* توكن منتهٍ — نسجّل بلا مستخدم */ }
    }
    await ErrorLog.record({
      source: 'client',
      kind: String(b.kind || 'error').slice(0, 60),
      message: b.message,
      stack: b.stack,
      method: String(b.method || '').slice(0, 10),
      url: b.url,
      statusCode: Number.isFinite(Number(b.statusCode)) ? Number(b.statusCode) : null,
      platform: String(b.platform || '').slice(0, 40),
      appVersion: String(b.appVersion || '').slice(0, 40),
      route: b.route,
      userId,
      userRole,
    });
    return res.status(204).end();
  }
);

router.use(protect, restrictTo('super_admin'), requirePin);

// GET /error-logs?page=1&source=server|client
router.get('/', async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 50;
  const filter = {};
  if (['server', 'client'].includes(req.query.source)) filter.source = req.query.source;
  const [items, total] = await Promise.all([
    ErrorLog.find(filter).sort({ created_at: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ErrorLog.countDocuments(filter),
  ]);
  return sendSuccess(res, {
    data: items.map((i) => ({ ...i, _id: String(i._id) })),
    meta: { total, page, limit, hasNext: page * limit < total },
    message: 'تم جلب سجل الأخطاء',
  });
});

// DELETE /error-logs — مسح السجل بالكامل.
router.delete('/', async (req, res) => {
  const { deletedCount } = await ErrorLog.deleteMany({});
  return sendSuccess(res, { data: { deleted: deletedCount }, message: 'تم مسح سجل الأخطاء' });
});

module.exports = router;
