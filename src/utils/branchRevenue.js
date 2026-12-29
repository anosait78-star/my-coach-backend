// تجميع صفوف {academyId, month, revenue, count} إلى فروع، كل فرع بشهوره.
// الفروع النشطة تظهر حتى بلا إيراد، والفرع المحذوف/الموقوف يظهر لو له إيراد
// حتى يبقى مجموع الفروع مساوياً لإجمالي لوحة المعلومات.
const buildBranchRevenue = (rows, academies) => {
  const branches = new Map();
  for (const a of academies) {
    branches.set(String(a._id), {
      academyId: String(a._id),
      name: a.name,
      currency: a.currency || 'EGP',
      isActive: a.isActive !== false,
      months: [],
    });
  }
  for (const r of rows) {
    const id = String(r._id.academyId);
    if (!branches.has(id)) {
      branches.set(id, {
        academyId: id, name: 'فرع محذوف', currency: 'EGP', isActive: false, months: [],
      });
    }
    branches.get(id).months.push({
      month: r._id.month, revenue: r.revenue || 0, count: r.count,
    });
  }
  const list = [...branches.values()].filter((b) => b.isActive || b.months.length);
  for (const b of list) b.months.sort((x, y) => y.month.localeCompare(x.month));
  return list;
};

module.exports = { buildBranchRevenue };
