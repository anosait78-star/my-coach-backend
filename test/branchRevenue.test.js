const test = require('node:test');
const assert = require('node:assert');
const Subscription = require('../src/models/subscription.model');
const Academy = require('../src/models/academy.model');
const { buildBranchRevenue } = require('../src/utils/branchRevenue');
const { getRevenueByBranch } = require('../src/controllers/dashboard.controller');

const row = (academyId, month, revenue, count) => ({ _id: { academyId, month }, revenue, count });

test('يجمع شهور كل فرع من الأحدث، ولا يُسقط إيراد فرع محذوف أو موقوف', () => {
  const out = buildBranchRevenue(
    [row('a', '2026-10', 100, 1), row('a', '2026-11', 50, 2), row('gone', '2026-11', 7, 1), row('off', '2026-10', 3, 1)],
    [
      { _id: 'a', name: 'أ', currency: 'EGP', isActive: true },
      { _id: 'empty', name: 'فارغ', isActive: true },
      { _id: 'off', name: 'موقوف', isActive: false },
      { _id: 'offEmpty', name: 'موقوف فارغ', isActive: false },
    ]
  );
  assert.deepStrictEqual(out.map((b) => b.academyId), ['a', 'empty', 'off', 'gone']);
  assert.deepStrictEqual(out[0].months.map((m) => m.month), ['2026-11', '2026-10']);
  assert.equal(out.flatMap((b) => b.months).reduce((s, m) => s + m.revenue, 0), 160);
});

test('مدير الفرع يرى فرعه فقط حتى لو طلب فرعاً آخر', async () => {
  const seen = {};
  Subscription.aggregate = async (p) => { seen.match = p[0].$match; return []; };
  Academy.find = (q) => { seen.find = q; return { select: () => ({ lean: async () => [] }) }; };
  const res = { status() { return this; }, json() { return this; } };
  await getRevenueByBranch(
    { user: { role: 'academy_admin', academyId: 'mine' }, query: { academyId: 'b'.repeat(24) } }, res);
  assert.deepStrictEqual(seen, { match: { academyId: 'mine' }, find: { _id: 'mine' } });
  await getRevenueByBranch({ user: { role: 'super_admin' }, query: {} }, res);
  assert.deepStrictEqual(seen, { match: {}, find: {} });
});
