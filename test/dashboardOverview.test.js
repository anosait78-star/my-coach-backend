const test = require('node:test');
const assert = require('node:assert');
const { collectSections } = require('../src/controllers/dashboard.controller');

test('collectSections: يجمع بيانات كل قسم بنفس شكل الرد المنفرد', async () => {
  const out = await collectSections({}, {
    a: async (req, res) => res.status(200).json({ success: true, data: { x: 1 } }),
    b: async (req, res) => res.status(200).json({ success: true, data: [] }),
  });
  assert.deepStrictEqual(out, { a: { x: 1 }, b: [] });
});

test('collectSections: فشل قسم لا يُسقط الباقي', async () => {
  const out = await collectSections({ originalUrl: '/x' }, {
    ok: async (req, res) => res.status(200).json({ data: 5 }),
    thrown: async () => { throw new Error('boom'); },
    nexted: async (req, res, next) => next(new Error('boom')),
  });
  assert.deepStrictEqual(out, { ok: 5, thrown: null, nexted: null });
});

test('collectSections: فشل كل الأقسام يرمي الخطأ', async () => {
  await assert.rejects(
    collectSections({}, { a: async () => { throw new Error('db down'); } }),
    /db down/
  );
});
