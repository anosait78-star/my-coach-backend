const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const Attendance = require('../src/models/attendance.model');
const Player = require('../src/models/player.model');
const Subscription = require('../src/models/subscription.model');
const Activity = require('../src/models/activity.model');
const { canEditAttendance, requireAttendanceEdit } = require('../src/middleware/auth.middleware');
const { addAttendanceDay, updateAttendance, recordAttendance } = require('../src/controllers/attendance.controller');
const attendanceRoutes = require('../src/routes/attendance.routes');
const { buildMonthly, workedMinutes } = require('../src/utils/staffMonthly');
const { createdRange } = require('../src/utils/createdRange');

const id = () => new mongoose.Types.ObjectId();
const academyId = id();
const admin = { _id: id(), role: 'academy_admin', academyId };

// قاعدة بيانات وهمية: لا اتصال فعلي في الاختبارات.
Activity.create = async () => ({});
Player.findById = () => {
  const p = { _id: id(), academyId, fullName: 'لاعب', sport: 'x' };
  return Object.assign(Promise.resolve(p), { select: async () => p });
};
let subQuery;
const latestSub = (sub) => {
  Subscription.findOne = (q) => { subQuery = q; return { sort: () => ({ select: async () => sub }) }; };
};
// اشتراك واحد يغطي كل ديسمبر 2026 حتى يوم 20.
const cover = { startDate: new Date('2026-12-01T00:00:00Z'), endDate: new Date('2026-12-20T00:00:00Z') };
Subscription.exists = async (q) =>
  (cover.startDate < q.startDate.$lt && cover.endDate >= q.endDate.$gte ? { _id: 1 } : null);

const run = async (handler, req) => {
  const out = {};
  const res = { status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  try {
    await handler({ query: {}, body: {}, params: {}, headers: {}, ...req }, res, (e) => { out.error = e; });
  } catch (e) { out.error = e; }
  return out;
};

const recordOf = (over = {}, save = async () => {}) => {
  const doc = new Attendance({
    playerId: id(), academyId, date: '2026-12-10', time: '17:00',
    timestamp: new Date('2026-12-10T15:00:00Z'), ...over,
  });
  doc.save = save;
  Attendance.findById = async () => doc;
  return doc;
};

test('صلاحية تعديل الحضور: الإدارة دائماً، والمشرف بصلاحية فقط', () => {
  assert.equal(canEditAttendance({ role: 'super_admin' }), true);
  assert.equal(canEditAttendance({ role: 'academy_admin' }), true);
  assert.equal(canEditAttendance({ role: 'admin' }), false);
  assert.equal(canEditAttendance({ role: 'admin', canEditAttendance: true }), true);
  assert.equal(canEditAttendance(undefined), false);
});

test('التعديل والحذف وتسجيل يوم سابق كلها خلف الصلاحية', () => {
  const guarded = attendanceRoutes.stack
    .filter((l) => l.route)
    .filter((l) => l.route.stack.some((s) => s.handle === requireAttendanceEdit))
    .map((l) => `${Object.keys(l.route.methods)[0]} ${l.route.path}`);
  assert.deepEqual(guarded.sort(), ['delete /:id', 'patch /:id', 'post /day']);
});

test('تعديل التاريخ والوقت يحرّك الطابع الزمني بنفس الفرق', async () => {
  const doc = recordOf();
  const out = await run(updateAttendance, {
    user: admin, params: { id: 'x' }, body: { date: '2026-12-09', time: '18:30', localDate: '2026-12-29' },
  });
  assert.equal(out.error, undefined);
  assert.equal(doc.date, '2026-12-09');
  assert.equal(doc.time, '18:30');
  assert.equal(doc.timestamp.toISOString(), '2026-12-09T16:30:00.000Z');
});

test('يوم فيه حضور بالفعل ⇒ 409', async () => {
  recordOf({}, async () => { throw Object.assign(new Error('dup'), { code: 11000 }); });
  const out = await run(updateAttendance, {
    user: admin, params: { id: 'x' }, body: { date: '2026-12-09', localDate: '2026-12-29' },
  });
  assert.equal(out.error.statusCode, 409);
});

test('يوم مستقبلي أو تاريخ غير حقيقي ⇒ 400', async () => {
  for (const date of ['2026-12-30', '2026-02-31']) {
    recordOf();
    const out = await run(updateAttendance, {
      user: admin, params: { id: 'x' }, body: { date, localDate: '2026-12-29' },
    });
    assert.equal(out.error.statusCode, 400, date);
  }
});

test('سجل فرع آخر ⇒ 403', async () => {
  recordOf({ academyId: id() });
  const out = await run(updateAttendance, { user: admin, params: { id: 'x' }, body: { time: '10:00' } });
  assert.equal(out.error.statusCode, 403);
});

test('التعويض يُربط باشتراك سابق، والرجوع لعادي يفك الربط', async () => {
  const sub = { _id: id() };
  latestSub(sub);
  const doc = recordOf();
  await run(updateAttendance, { user: admin, params: { id: 'x' }, body: { kind: 'makeup' } });
  assert.equal(doc.subscriptionId.toString(), sub._id.toString());
  await run(updateAttendance, { user: admin, params: { id: 'x' }, body: { kind: 'regular' } });
  assert.equal(doc.subscriptionId, null);
  assert.equal(doc.kind, 'regular');

  latestSub(null);
  const out = await run(updateAttendance, { user: admin, params: { id: 'x' }, body: { kind: 'makeup' } });
  assert.equal(out.error.statusCode, 400);
});

test('تحويل غياب إلى حضور ينشئ السجل لليوم المطلوب', async () => {
  let created;
  Attendance.create = async (d) => { created = d; return { _id: id(), ...d }; };
  const out = await run(addAttendanceDay, {
    user: admin, body: { playerId: 'p', date: '2026-12-01', time: '16:00', localDate: '2026-12-29' },
  });
  assert.equal(out.status, 201);
  assert.equal(created.date, '2026-12-01');
  assert.equal(created.kind, 'regular');
});

test('حضور عادي خارج أي اشتراك ⇒ 400، وأول وآخر يوم مقبولان', async () => {
  Attendance.create = async (d) => ({ _id: id(), ...d });
  const add = (date, kind) => run(addAttendanceDay, {
    user: admin, body: { playerId: 'p', date, time: '16:00', kind, localDate: '2026-12-29' },
  });
  assert.equal((await add('2026-12-01')).status, 201);
  assert.equal((await add('2026-12-20')).status, 201);
  assert.equal((await add('2026-12-21')).error.statusCode, 400);
  assert.equal((await add('2026-12-21', 'pay_later')).status, 201);

  recordOf();
  const moved = await run(updateAttendance, {
    user: admin, params: { id: 'x' }, body: { date: '2026-11-30', localDate: '2026-12-29' },
  });
  assert.equal(moved.error.statusCode, 400);
});

test('نقل تعويض ليوم آخر يعيد ربطه، ويشمل آخر يوم في الاشتراك', async () => {
  const sub = { _id: id() };
  latestSub(sub);
  const doc = recordOf({ kind: 'makeup', subscriptionId: id() });
  await run(updateAttendance, {
    user: admin, params: { id: 'x' }, body: { date: '2026-12-20', localDate: '2026-12-29' },
  });
  assert.equal(doc.subscriptionId.toString(), sub._id.toString());
  assert.equal(subQuery.endDate.$lte.toISOString(), '2026-12-20T00:00:00.000Z');
});

test('localDate مزوّر لا يسمح بيوم مستقبلي', async () => {
  const out = await run(addAttendanceDay, {
    user: admin, body: { playerId: 'p', date: '2099-01-01', time: '16:00', localDate: '2099-01-01' },
  });
  assert.equal(out.error.statusCode, 400);
});

test('تسجيل يوم لفرع آخر ⇒ 403', async () => {
  const out = await run(addAttendanceDay, {
    user: { ...admin, academyId: id() }, body: { playerId: 'p', date: '2026-12-05', time: '16:00' },
  });
  assert.equal(out.error.statusCode, 403);
});

test('المسح بتاريخ قديم مرفوض للمشرف بلا صلاحية', async () => {
  const out = await run(recordAttendance, {
    user: { ...admin, role: 'admin' }, body: { playerId: 'p', localDate: '2026-01-05', localTime: '16:00' },
  });
  assert.equal(out.error.statusCode, 403);
});

test('ساعات المدرب: لا تُحسب بدون انصراف أو لو الانصراف قبل الحضور', () => {
  assert.equal(workedMinutes({ checkIn: '16:00', checkOut: '18:30' }), 150);
  assert.equal(workedMinutes({ checkIn: '16:00', checkOut: null }), null);
  assert.equal(workedMinutes({ checkIn: '16:00', checkOut: '15:00' }), null);
});

test('تقرير المدربين يجمع كل شهر على حدة', () => {
  const a = id(); const gone = id(); const goneNoRecords = id();
  const out = buildMonthly(
    [
      { _id: a, fullName: 'أ', position: 'مدرب', isActive: true },
      { _id: gone, fullName: 'ب', position: 'مدرب', isActive: false },
      { _id: goneNoRecords, fullName: 'ج', position: 'مدرب', isActive: false },
    ],
    [
      { staffId: a, date: '2026-12-02', status: 'present', checkIn: '16:00', checkOut: '18:00' },
      { staffId: a, date: '2026-11-03', status: 'present', checkIn: '16:00', checkOut: null },
      { staffId: a, date: '2026-12-01', status: 'absent' },
      { staffId: a, date: '2026-12-04', status: 'present' },
      { staffId: gone, date: '2026-11-05', status: 'present', checkIn: '10:00', checkOut: '11:00' },
    ]
  );
  assert.deepEqual(out.map((s) => s.fullName), ['أ', 'ب']);
  assert.deepEqual(out[0].totals, { present: 3, absent: 1, minutes: 120, missingCheckOut: 1, noTimes: 1 });
  assert.deepEqual(out[0].months.map((m) => m.month), ['2026-11', '2026-12']);
  assert.deepEqual(out[0].months[1].days.map((d) => d.date), ['2026-12-01', '2026-12-02', '2026-12-04']);
});

test('createdRange: نطاق صحيح، وغياب النطاق، والقيم الخاطئة', () => {
  assert.equal(createdRange(undefined, undefined), null);
  const r = createdRange('2026-11-30T22:00:00.000Z', '2026-12-31T21:59:59.999Z');
  assert.equal(r.$gte.toISOString(), '2026-11-30T22:00:00.000Z');
  assert.equal(r.$lte.toISOString(), '2026-12-31T21:59:59.999Z');
  assert.throws(() => createdRange('abc', null), /صيغة/);
  assert.throws(() => createdRange('2026-12-02', '2026-12-01'), /نطاق/);
});
