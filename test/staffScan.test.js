const test = require('node:test');
const assert = require('node:assert');
const Staff = require('../src/models/staff.model');
const StaffAttendance = require('../src/models/staff_attendance.model');
const Activity = require('../src/models/activity.model');
const { scanAttendance } = require('../src/controllers/staffAttendance.controller');

// قاعدة بيانات وهمية: لا اتصال فعلي.
const STAFF = 'a'.repeat(24);
Activity.create = async () => ({});
Staff.findById = () => ({
  select: async () => ({ _id: STAFF, fullName: 'مدرب', academyId: 'x', isActive: true }),
});

const checkOutAt = async (time) => {
  const record = { _id: 'r', status: 'present', checkIn: '16:00', checkOut: null, saved: false };
  record.save = async () => { record.saved = true; };
  StaffAttendance.findOne = async () => record;
  const out = { record };
  const res = { status() { return this; }, json(b) { out.body = b; return this; } };
  await scanAttendance(
    {
      user: { _id: 'u', role: 'super_admin' }, headers: {}, query: {},
      body: { code: `STAFF:${STAFF}`, localDate: '2026-12-29', localTime: time },
    },
    res,
    (e) => { out.error = e; }
  );
  return out;
};

test('مسح ثانٍ قبل 15 دقيقة لا يُسجَّل انصرافاً', async () => {
  for (const time of ['16:00', '16:14', '15:50']) {
    const out = await checkOutAt(time);
    assert.equal(out.error?.statusCode, 409, time);
    assert.equal(out.record.checkOut, null);
    assert.equal(out.record.saved, false);
  }
});

test('الانصراف يُسجَّل بعد 15 دقيقة', async () => {
  const out = await checkOutAt('16:15');
  assert.equal(out.error, undefined);
  assert.equal(out.body.data.action, 'check_out');
  assert.equal(out.record.checkOut, '16:15');
  assert.equal(out.record.saved, true);
});
