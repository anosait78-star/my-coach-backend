const AppError = require('./AppError');

// نطاق تاريخ التسجيل (created_at) للتقارير. القيم لحظات ISO يحسبها جهاز المستخدم
// (بداية أول يوم / نهاية آخر يوم بتوقيته)، فلا ينزاح اليوم بسبب أن السيرفر UTC.
// يرجع null لو لم يُطلب نطاق.
const createdRange = (fromRaw, toRaw) => {
  const parse = (raw) => {
    if (!raw) return null;
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) throw new AppError('صيغة التاريخ غير صحيحة', 400);
    return d;
  };
  const from = parse(fromRaw);
  const to = parse(toRaw);
  if (from && to && from > to) throw new AppError('نطاق التاريخ غير صحيح', 400);
  if (!from && !to) return null;
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
};

module.exports = { createdRange };
