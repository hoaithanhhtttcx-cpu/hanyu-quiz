'use strict';
/* In một bài (js/data/lessonN.js) ra JSON, để scripts/make-template.py dựng file Excel. Dùng: node scripts/dump-lesson.js 16 */
const vm = require('vm'), fs = require('fs'), path = require('path');
const n = parseInt(process.argv[2], 10), root = path.join(__dirname, '..');
const c = { LESSONS: {} }; c.window = c; vm.createContext(c);
for (const f of ['js/data/helpers.js', 'js/data/lesson' + n + '.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), c);
const L = c.LESSONS[n];
if (!L) { console.error('Không có bài ' + n); process.exit(1); }
process.stdout.write(JSON.stringify({ n, title: L.title, tips: L.tips || [], forms: L.forms || {}, qs: L.qs }));
