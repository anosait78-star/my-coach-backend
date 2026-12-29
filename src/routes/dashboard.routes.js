const express = require('express');
const router = express.Router();

const { protect, restrictTo, requireReportsAccess } = require('../middleware/auth.middleware');
const {
  getOverview,
  getDashboardStats,
  getRevenueByMonth,
  getRevenueByBranch,
  getSubscriptionsByType,
  getPlayersByBirthYear,
  getEvaluationDistribution,
  getRecentActivities,
  getSportStats,
} = require('../controllers/dashboard.controller');

router.use(protect);
router.use(restrictTo('super_admin', 'academy_admin'));
router.use(requireReportsAccess);

// كل أقسام لوحة المعلومات في طلب واحد (المسارات المنفردة باقية للنسخ القديمة).
router.get('/overview', getOverview);
router.get('/stats', getDashboardStats);
router.get('/revenue-by-month', getRevenueByMonth);
router.get('/revenue-by-branch', getRevenueByBranch);
router.get('/subscriptions-by-type', getSubscriptionsByType);
router.get('/players-by-birth-year', getPlayersByBirthYear);
router.get('/evaluation-distribution', getEvaluationDistribution);
router.get('/recent-activities', getRecentActivities);
router.get('/sport-stats', getSportStats);

module.exports = router;
