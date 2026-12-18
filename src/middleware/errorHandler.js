const logger = require('../utils/logger');
const { sendError } = require('../utils/apiResponse');
const ErrorLog = require('../models/errorLog.model');

const errorHandler = async (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'حدث خطأ غير متوقع';

  if (err.name === 'ValidationError') {
    statusCode = 422;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  }

  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue)[0];
    message = `القيمة في حقل "${field}" موجودة مسبقاً`;
  }

  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'رمز التحقق غير صحيح';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'انتهت صلاحية رمز التحقق';
  }

  if (err.name === 'CastError') {
    statusCode = 400;
    message = 'معرّف البيانات غير صحيح';
  }

  if (err.code === 'LIMIT_FILE_SIZE') {
    statusCode = 400;
    message = 'حجم الصورة يجب ألا يزيد عن 2 ميجابايت.';
  }

  if (statusCode >= 500) {
    // تسجيل مؤقت مفصّل لتشخيص خطأ رفع الصور (Cloudinary) — نلتقط كل خصائص
    // الخطأ (JSON.stringify العادي يتجاهل message/stack لأنها غير قابلة للعدّ).
    let detail = '';
    try {
      detail = ' | full: ' + JSON.stringify(err, Object.getOwnPropertyNames(err));
    } catch (_) {
      detail = '';
    }
    logger.error(`${statusCode} - ${message}${detail} - ${req.originalUrl}`);
    // سجل الأخطاء (لوحة الحساب الرئيسي) — بلا جسم الطلب لتجنّب البيانات الشخصية.
    await ErrorLog.record({
      source: 'server',
      kind: err.name || 'Error',
      message,
      stack: err.stack,
      method: req.method,
      url: req.originalUrl,
      statusCode,
      userId: req.user?._id || req.player?._id || null,
      userRole: req.user?.role || (req.player ? 'player' : ''),
      academyId: req.user?.academyId || req.player?.academyId || null,
    });
    // لا نُسرّب تفاصيل الأخطاء الداخلية للعميل — رسالة عامة فقط.
    message = 'حدث خطأ غير متوقع في الخادم';
  }

  return sendError(res, { message, statusCode });
};

module.exports = errorHandler;
