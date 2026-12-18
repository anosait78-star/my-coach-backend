require('dotenv').config();
require('express-async-errors');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const connectDB = require('./config/database');
const logger = require('./utils/logger');
const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');

const authRoutes = require('./routes/auth.routes');
const academyRegistrationRoutes = require('./routes/academyRegistration.routes');
const academyRoutes = require('./routes/academy.routes');
const userRoutes = require('./routes/user.routes');
const playerRoutes = require('./routes/player.routes');
const playerJoinRequestRoutes = require('./routes/playerJoinRequest.routes');
const groupRoutes = require('./routes/group.routes');
const subscriptionRoutes = require('./routes/subscription.routes');
const evaluationRoutes = require('./routes/evaluation.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const attendanceRoutes = require('./routes/attendance.routes');
const staffRoutes = require('./routes/staff.routes');
const staffAttendanceRoutes = require('./routes/staffAttendance.routes');
const payrollRoutes = require('./routes/payroll.routes');
const expenseRoutes = require('./routes/expense.routes');
const playerAuthRoutes = require('./routes/playerAuth.routes');
const playerPortalRoutes = require('./routes/playerPortal.routes');
const chatRoutes = require('./routes/chat.routes');
const notificationRoutes = require('./routes/notification.routes');
const academyAlbumRoutes = require('./routes/academyAlbum.routes');
const playerVideoRoutes = require('./routes/playerVideo.routes');
const storeRoutes = require('./routes/store.routes');
const teamKitRoutes = require('./routes/teamKit.routes');
const matchRoutes = require('./routes/match.routes');
const renewalRequestRoutes = require('./routes/renewalRequest.routes');
const publicProfileRoutes = require('./routes/publicProfile.routes');
const familyRoutes = require('./routes/family.routes');
const offerRoutes = require('./routes/offer.routes');
const tournamentRoutes = require('./routes/tournament.routes');
const accountDeletionRoutes = require('./routes/accountDeletion.routes');
const errorLogRoutes = require('./routes/errorLog.routes');

const app = express();

// التطبيق يعمل خلف Nginx reverse proxy واحد. نثق بأول وكيل (hop) فقط حتى يقرأ
// Express و express-rate-limit عنوان العميل الحقيقي من رأس X-Forwarded-For،
// ويُحدّد المعدّل لكل IP حقيقي بدل IP الـ Proxy. القيمة 1 (وليست true) أكثر
// أماناً لأنها تثق بوكيل واحد معروف فقط وتمنع تحذير ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
app.set('trust proxy', 1);

// نتأكد أن اتصال MongoDB جاهز قبل تنفيذ أي مسار — ضروري في بيئة serverless
// حيث لا يوجد ضمان إن استدعاء connectDB() عند إقلاع الوحدة قد اكتمل قبل
// وصول أول طلب لحاوية باردة (cold start).
// نسجّل الطلبات البطيئة (> 3 ثوانٍ) مع زمن انتظار اتصال القاعدة، لتشخيص
// حالات "التعليق عند الدخول" من سجلات Vercel.
app.use((req, res, next) => {
  const started = Date.now();
  let dbMs = 0;
  res.on('finish', () => {
    const total = Date.now() - started;
    if (total > 3000) {
      logger.warn(`[SLOW] ${req.method} ${req.originalUrl} ${res.statusCode} total=${total}ms db=${dbMs}ms`);
    }
  });
  connectDB()
    .then(() => {
      dbMs = Date.now() - started;
      next();
    })
    .catch(next);
});

app.use(helmet());

// عند ضبط FRONTEND_URL نُقيّد الأصل ونسمح بالـ credentials؛ وإلا (تطبيق موبايل
// بلا أصل محدّد) نسمح بأي أصل لكن دون credentials — لأن المتصفحات ترفض الجمع بين
// origin:'*' و credentials:true، وهذا يمنع تسريب الجلسات عبر أصول غير موثوقة.
const allowedOrigin = process.env.FRONTEND_URL;
app.use(cors({
  origin: allowedOrigin || '*',
  credentials: Boolean(allowedOrigin),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Logs-Pin'],
}));

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX) || 2000,
  message: { success: false, message: 'تم تجاوز الحد المسموح به من الطلبات' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// حد الدخول: 30 محاولة فاشلة / 15 دقيقة / IP. الدخول الناجح لا يُحسب
// (skipSuccessfulRequests)، لأن موظفي الأكاديمية غالباً على نفس الواي فاي.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  message: { success: false, message: 'تم تجاوز الحد المسموح به من محاولات تسجيل الدخول' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined', {
    stream: { write: (msg) => logger.info(msg.trim()) },
  }));
}

app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'الخادم يعمل بشكل طبيعي',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
  });
});

app.use('/api/v1/auth/login', loginLimiter);
app.use('/api/v1/auth', authRoutes);
// تسجيل ذاتي لأكاديمية جديدة (عام) — منصة Nosait SaaS.
app.use('/api/v1/register-academy', academyRegistrationRoutes);
app.use('/api/v1/academies', academyRoutes);
app.use('/api/v1/users', userRoutes);
// عام (بلا protect) — يجب أن يُركَّب قبل playerRoutes المحمي بالكامل حتى
// يلتقط POST /players/join-request قبل أن يصل لحارس protect.
app.use('/api/v1/players', playerJoinRequestRoutes);
app.use('/api/v1/players', playerRoutes);
app.use('/api/v1/groups', groupRoutes);
app.use('/api/v1/subscriptions', subscriptionRoutes);
app.use('/api/v1/evaluations', evaluationRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/attendance', attendanceRoutes);
app.use('/api/v1/staff', staffRoutes);
app.use('/api/v1/staff-attendance', staffAttendanceRoutes);
app.use('/api/v1/payroll', payrollRoutes);
app.use('/api/v1/expenses', expenseRoutes);
app.use('/api/v1/auth/player', playerAuthRoutes);
app.use('/api/v1/player', playerPortalRoutes);
app.use('/api/v1/chat', chatRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/academy-album', academyAlbumRoutes);
app.use('/api/v1/player-videos', playerVideoRoutes);
app.use('/api/v1/store', storeRoutes);
app.use('/api/v1/team-kit', teamKitRoutes);
app.use('/api/v1/matches', matchRoutes);
app.use('/api/v1/renewal-requests', renewalRequestRoutes);
// عام (بلا protect) — صفحة مشاركة بروفايل اللاعب برمز عشوائي.
app.use('/api/v1/public', publicProfileRoutes);
app.use('/api/v1/families', familyRoutes);
app.use('/api/v1/offers', offerRoutes);
app.use('/api/v1/tournaments', tournamentRoutes);
// عام (بلا protect) — صفحة طلب حذف الحساب المطلوبة من Google Play.
app.use('/delete-account', accountDeletionRoutes.publicRouter);
app.use('/api/v1/account-deletion-requests', accountDeletionRoutes.adminRouter);

// سجل الأخطاء — الحساب الرئيسي فقط خلف رمز PIN.
app.use('/api/v1/error-logs', errorLogRoutes);

app.use(notFound);
app.use(errorHandler);

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.message}`);
  process.exit(1);
});

// على Vercel يُستدعى الـ app مباشرة كدالة طلب لكل استدعاء serverless
// (راجع api/index.js)، فلا داعي لـ app.listen() ولا مفيد أصلاً في تلك البيئة.
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 3000;
  const server = app.listen(PORT, () => {
    logger.info(`🚀 الخادم يعمل على المنفذ ${PORT} في بيئة ${process.env.NODE_ENV}`);
  });

  process.on('unhandledRejection', (err) => {
    logger.error(`Unhandled Rejection: ${err.message}`);
    server.close(() => process.exit(1));
  });
}

module.exports = app;
