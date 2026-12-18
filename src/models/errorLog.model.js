const mongoose = require('mongoose');

// سجل الأخطاء — يظهر للحساب الرئيسي (super_admin) فقط خلف رمز PIN.
// source: 'server' = خطأ 5xx في الباك إند، 'client' = خطأ أبلغ عنه التطبيق.
// لا نخزّن كلمات مرور ولا توكنات ولا أجسام الطلبات — تفاصيل فنية فقط.
const errorLogSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ['server', 'client'], required: true },
    kind: { type: String, trim: true, maxlength: 60, default: '' },
    message: { type: String, maxlength: 2000, default: '' },
    stack: { type: String, maxlength: 8000, default: '' },
    method: { type: String, maxlength: 10, default: '' },
    url: { type: String, maxlength: 500, default: '' },
    statusCode: { type: Number, default: null },
    platform: { type: String, maxlength: 40, default: '' },
    appVersion: { type: String, maxlength: 40, default: '' },
    route: { type: String, maxlength: 300, default: '' },
    userId: { type: mongoose.Schema.Types.ObjectId, default: null },
    userRole: { type: String, maxlength: 40, default: '' },
    academyId: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

errorLogSchema.index({ created_at: -1 });
// السجلات تُحذف تلقائياً بعد 30 يوماً حتى لا تتضخم القاعدة.
errorLogSchema.index({ created_at: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

const cut = (v, n) => (v == null ? '' : String(v).slice(0, n));

// تسجيل لا يرمي أبداً — فشل السجل لا يجوز أن يكسر الطلب الأصلي.
errorLogSchema.statics.record = async function (entry) {
  try {
    await this.create({
      ...entry,
      message: cut(entry.message, 2000),
      stack: cut(entry.stack, 8000),
      url: cut(entry.url, 500),
      route: cut(entry.route, 300),
    });
  } catch (_) {
    /* ignore */
  }
};

module.exports = mongoose.model('ErrorLog', errorLogSchema);
