// 遲到、請假、連續出席與缺席關懷名單
const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('../src/store.js');
const Auth = require('../src/auth.js');

const STAFF = { id: 'U-1', name: '壇務甲', role: 'staff' };

function setup() {
  let n = 0;
  let state = Store.emptyState();
  const ctx = { now: () => '2026-09-01T09:00:00', newId: (p) => p + String(++n).padStart(3, '0') };
  const run = (op) => { const r = Store.apply(state, op, ctx); state = r.state; return r.result; };
  const classId = run({ type: 'class.create', name: '兒童班', idPrefix: 'K', addRules: [{ label: '準時報到', points: 10, isCheckin: true }] }).id;
  const [a, b] = ['範例甲', '範例乙'].map((name) => run({ type: 'student.create', classId, name }).id);
  const checkin = (studentId, date, late) => run({ type: 'points.checkin', studentId, date, late });
  const leave = (studentId, date, on) => run({ type: 'session.leave', studentId, date, on });
  return { get state() { return state; }, run, classId, a, b, checkin, leave };
}
const failsWith = (fn, code) => assert.throws(fn, (e) => e.code === code);

test('遲到：算出席，沒有準時報到的加分；撤銷後可以重新報到', () => {
  const t = setup();
  const r = t.checkin(t.a, '2026-09-05', true);
  assert.equal(r.points, 0);
  assert.equal(Store.studentTotals(t.state, t.a).honor, 0);
  assert.equal(Store.studentTotals(t.state, t.a).sessionIds.length, 1);
  assert.deepEqual(Store.computeSessionAttendance(t.state)[r.sessionId].lateStudents, [t.a]);
  failsWith(() => t.checkin(t.a, '2026-09-05'), 'ALREADY_CHECKED_IN');
  t.run({ type: 'log.reverse', logId: r.logId });
  assert.deepEqual(Store.computeSessionAttendance(t.state)[r.sessionId].lateStudents, []);
  assert.equal(t.checkin(t.a, '2026-09-05').points, 10);
});

test('請假：不算缺席但算應到；可以取消；已報到不能請假；請假後又來報到會自動取消請假', () => {
  const t = setup();
  const { sessionId } = t.leave(t.a, '2026-09-05');
  t.leave(t.a, '2026-09-05'); // 重複標記不會變兩筆
  const att = () => Store.computeSessionAttendance(t.state)[sessionId];
  assert.deepEqual([att().leaveStudents, att().absentStudents, att().studentTotal], [[t.a], [t.b], 2]);
  t.leave(t.a, '2026-09-05', false);
  assert.deepEqual(att().leaveStudents, []);
  t.leave(t.a, '2026-09-05');
  t.checkin(t.a, '2026-09-05');
  assert.deepEqual([att().leaveStudents, att().students, att().studentTotal], [[], [t.a], 2]);
  failsWith(() => t.leave(t.a, '2026-09-05'), 'ALREADY_CHECKED_IN');
});

test('請假標記：編輯課次不會遺失；壇務可以操作、訪客不行', () => {
  const t = setup();
  const { sessionId } = t.leave(t.a, '2026-09-05');
  t.run({ type: 'session.save', id: sessionId, date: '2026-09-06', topic: '改期' });
  assert.equal(Store.isOnLeave(t.state.sessions[0], t.a), true);
  const op = { type: 'session.leave', studentId: t.a, date: '2026-09-05' };
  assert.equal(Auth.can(t.state, op, STAFF, '2026-09-05'), true);
  assert.equal(Auth.can(t.state, op, null, '2026-09-05'), false);
});

test('連續出席：遲到算出席、請假不中斷、缺席中斷；沒人報到的課次與當天還沒點到的不算', () => {
  const t = setup();
  ['05', '12', '19', '26'].forEach((d) => t.checkin(t.b, '2026-09-' + d));
  t.checkin(t.a, '2026-09-05');
  t.checkin(t.a, '2026-09-12', true);
  t.leave(t.a, '2026-09-19');
  t.checkin(t.a, '2026-09-26');
  t.run({ type: 'session.ensure', classId: t.classId, date: '2026-09-28' }); // 停課，沒有人報到
  const at = (day) => Store.computeStreaks(t.state, day)[t.a];
  assert.deepEqual(at('2026-09-30'), { current: 3, best: 3 });
  t.checkin(t.b, '2026-10-03');
  assert.deepEqual(at('2026-10-03'), { current: 3, best: 3 }, '當天還沒點到，不算缺席');
  assert.deepEqual(at('2026-10-04'), { current: 0, best: 3 });
  assert.deepEqual(Store.computeStreaks(t.state, '2026-10-04')[t.b], { current: 5, best: 5 });
});

test('入班前的課不影響連續出席與關懷名單', () => {
  const t = setup();
  ['05', '12', '19'].forEach((d) => t.checkin(t.b, '2026-09-' + d));
  const c = t.run({ type: 'student.create', classId: t.classId, name: '新同學', joinDate: '2026-09-19' }).id;
  const care = Store.computeCareList(t.state, t.classId, '2026-09-20').map((x) => x.studentId);
  assert.deepEqual(care, [t.a]);
  assert.equal(care.includes(c), false);
});

test('徽章門檻：3、5、10、20 堂', () => {
  const name = (n) => (Store.streakBadge(n) || {}).name;
  assert.deepEqual([2, 3, 4, 5, 9, 10, 19, 20, 99].map(name), [undefined, '恆心', '恆心', '精進', '精進', '不懈', '不懈', '圓滿', '圓滿']);
});

test('關懷名單：連續 2 堂沒來沒請假，或連同請假 3 堂；來過就移除', () => {
  const t = setup();
  const care = (day) => Store.computeCareList(t.state, t.classId, day);
  t.checkin(t.a, '2026-09-05');
  t.checkin(t.b, '2026-09-05');
  t.checkin(t.b, '2026-09-12');
  assert.deepEqual(care('2026-09-13'), [], '只缺一堂');
  t.checkin(t.b, '2026-09-19');
  assert.deepEqual(care('2026-09-20'), [{ studentId: t.a, absent: 2, leave: 0, lastDate: '2026-09-05' }]);
  t.leave(t.a, '2026-09-12');
  t.leave(t.a, '2026-09-19');
  assert.deepEqual(care('2026-09-20'), [], '兩堂都有請假');
  t.checkin(t.b, '2026-09-26');
  t.leave(t.a, '2026-09-26');
  assert.deepEqual(care('2026-09-27'), [{ studentId: t.a, absent: 0, leave: 3, lastDate: '2026-09-05' }]);
  t.checkin(t.a, '2026-10-03');
  assert.deepEqual(care('2026-10-04'), []);
  t.run({ type: 'student.delete', id: t.a });
  assert.deepEqual(care('2026-12-01'), []);
});

test('訪客：看不到誰請假、誰遲到；連續出席與壇務看到的相同', () => {
  const t = setup();
  ['05', '12', '19'].forEach((d) => t.checkin(t.b, '2026-09-' + d));
  t.checkin(t.a, '2026-09-05', true);
  t.leave(t.a, '2026-09-12');
  t.checkin(t.a, '2026-09-19');
  const guest = Auth.viewFor(t.state, null);
  const json = JSON.stringify(guest);
  assert.ok(!json.includes('leaveStudentIds') && !json.includes('"late"') && !json.includes('遲到'));
  assert.equal(Store.isOnLeave(t.state.sessions[1], t.a), true, '不影響原資料');
  assert.deepEqual(Store.computeStreaks(guest, '2027-01-01')[t.a], { current: 2, best: 2 });
});
