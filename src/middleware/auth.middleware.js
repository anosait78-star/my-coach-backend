const AppError = require('../utils/AppError');
const { verifyToken } = require('../utils/jwt');
const User = require('../models/user.model');

const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next(new AppError('يجب تسجيل الدخول للوصول إلى هذا المورد', 401));
  }

  try {
    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id).select('-password').lean();

    if (!user) return next(new AppError('المستخدم غير موجود', 401));
    if (!user.isActive) return next(new AppError('تم تعطيل هذا الحساب', 401));

    req.user = user;
    next();
  } catch (error) {
    return next(new AppError('رمز التحقق غير صحيح أو منتهي الصلاحية', 401));
  }
};

const restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new AppError('ليس لديك صلاحية لتنفيذ هذا الإجراء', 403));
    }
    next();
  };
};

// يمنع الحسابات الإدارية المحدودة (canViewReports = false) من الوصول
// إلى الإحصائيات والإيرادات والتقارير والبيانات المالية (الرواتب/المصروفات)،
// مهما كان دورها.
const requireReportsAccess = (req, res, next) => {
  if (req.user && req.user.canViewReports === false) {
    return next(new AppError('ليس لديك صلاحية الاطّلاع على الإحصائيات والتقارير والبيانات المالية', 403));
  }
  next();
};

// تعديل/حذف أيام الحضور: الحساب الرئيسي ومدير الفرع دائماً، والمشرف (admin)
// فقط لو مُنح الصلاحية.
const canEditAttendance = (user) =>
  ['super_admin', 'academy_admin'].includes(user?.role) ||
  (user?.role === 'admin' && user.canEditAttendance === true);

const requireAttendanceEdit = (req, res, next) => {
  if (!canEditAttendance(req.user)) {
    return next(new AppError('ليس لديك صلاحية تعديل أو حذف الحضور', 403));
  }
  next();
};

module.exports = {
  protect, restrictTo, requireReportsAccess, canEditAttendance, requireAttendanceEdit,
};
