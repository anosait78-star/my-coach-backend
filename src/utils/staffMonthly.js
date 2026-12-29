// تجميع سجلات حضور/انصراف الموظفين حسب الشهر (دالة نقية قابلة للاختبار).
const toMinutes = (t) => {
  const m = /^(\d{2}):(\d{2})$/.exec(t || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// مدة العمل بالدقائق، أو null لو ينقص الحضور أو الانصراف (أو الانصراف قبل الحضور).
const workedMinutes = (record) => {
  const a = toMinutes(record.checkIn);
  const b = toMinutes(record.checkOut);
  return a === null || b === null || b < a ? null : b - a;
};

const emptyTotals = () => ({ present: 0, absent: 0, minutes: 0, missingCheckOut: 0, noTimes: 0 });

const addDay = (totals, record, minutes) => {
  if (record.status === 'absent') {
    totals.absent += 1;
    return;
  }
  totals.present += 1;
  if (minutes !== null) totals.minutes += minutes;
  else if (record.checkIn) totals.missingCheckOut += 1;
  else totals.noTimes += 1;
};

// staffList: [{_id, fullName, position, isActive}]، records: سجلات السنة.
// الموظف غير النشط يظهر فقط لو له سجلات في الفترة.
const buildMonthly = (staffList, records) => {
  const byStaff = new Map();
  for (const r of records) {
    const key = String(r.staffId);
    if (!byStaff.has(key)) byStaff.set(key, []);
    byStaff.get(key).push(r);
  }

  return staffList
    .filter((s) => s.isActive !== false || byStaff.has(String(s._id)))
    .map((s) => {
      const totals = emptyTotals();
      const months = new Map();
      const own = (byStaff.get(String(s._id)) || [])
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date));
      for (const r of own) {
        const month = r.date.slice(0, 7);
        if (!months.has(month)) months.set(month, { month, ...emptyTotals(), days: [] });
        const m = months.get(month);
        const minutes = r.status === 'absent' ? null : workedMinutes(r);
        addDay(m, r, minutes);
        addDay(totals, r, minutes);
        m.days.push({
          date: r.date,
          status: r.status,
          checkIn: r.checkIn || null,
          checkOut: r.checkOut || null,
          minutes,
          notes: r.notes || null,
        });
      }
      return {
        staffId: String(s._id),
        fullName: s.fullName,
        position: s.position,
        isActive: s.isActive !== false,
        totals,
        months: [...months.values()],
      };
    });
};

module.exports = { buildMonthly, workedMinutes };
