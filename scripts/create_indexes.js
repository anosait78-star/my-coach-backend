// ينشئ الفهارس المعرّفة في الموديلات وغير الموجودة في القاعدة (لا يحذف شيئاً).
// على Vercel أُوقف autoIndex (راجع src/config/database.js)، فبعد إضافة فهرس
// جديد لأي موديل شغّل:  npm run indexes
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const connectDB = require('../src/config/database');

mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);

const modelsDir = path.join(__dirname, '../src/models');
for (const f of fs.readdirSync(modelsDir)) require(path.join(modelsDir, f));

(async () => {
  await connectDB();
  for (const name of mongoose.modelNames()) {
    const { toCreate } = await mongoose.model(name).diffIndexes();
    if (!toCreate.length) continue;
    console.log(`${name}: ينشئ`, JSON.stringify(toCreate));
    await mongoose.model(name).createIndexes();
  }
  console.log('✅ كل الفهارس موجودة');
  await mongoose.disconnect();
})().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
