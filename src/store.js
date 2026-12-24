/*
 * AttendPoint 資料層（v3）
 *
 * 純資料邏輯：不碰 DOM、不碰 localStorage / 試算表。
 * 前端（單機版）與 Google Apps Script 後端共用同一份程式，確保兩邊規則一致。
 *
 * 用法：
 *   const { state, result } = AttendStore.apply(state, { type: 'points.checkin', studentId, sessionId }, ctx);
 *   apply() 不會修改傳入的 state，而是回傳新的 state；操作失敗會丟出 StoreError，原 state 保持不變。
 *
 * 積分不直接存在學員身上，一律由流水帳 logs 加總算出（見 computeTotals）。
 * 撤銷不刪除紀錄，而是新增一筆反向的 reversal 紀錄，方便對帳。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AttendStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMA_VERSION = 3;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const PREFIX_RE = /^[A-Z0-9]{1,3}$/;

  class StoreError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'StoreError';
      this.code = code;
    }
  }

  function fail(code, message) {
    throw new StoreError(code, message);
  }

  // ---------- 基本工具 ----------

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  // 本地時間 ISO 字串（不含時區），例如 2026-10-23T09:30:05
  function localIso(d) {
    return (
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
    );
  }

  let idCounter = 0;
  function defaultNewId(prefix) {
    idCounter = (idCounter + 1) % 1296;
    return (
      prefix +
      Date.now().toString(36) +
      idCounter.toString(36).padStart(2, '0') +
      Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')
    );
  }

  /**
   * 操作情境：時間、ID 產生器、操作者。測試時可注入固定值。
   */
  function makeCtx(overrides) {
    return Object.assign(
      {
        now: function () { return localIso(new Date()); },
        newId: defaultNewId,
        operatorId: null,
        operatorName: null
      },
      overrides || {}
    );
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function text(value, label, opts) {
    opts = opts || {};
    const v = value === undefined || value === null ? '' : String(value).trim();
    if (!v && opts.required) fail('INVALID_INPUT', `請填寫「${label}」`);
    const max = opts.max || 100;
    if (v.length > max) fail('INVALID_INPUT', `「${label}」最多 ${max} 個字`);
    return v;
  }

  function int(value, label, opts) {
    opts = opts || {};
    const n = Number(value);
    if (!Number.isInteger(n)) fail('INVALID_INPUT', `「${label}」必須是整數`);
    if (opts.min !== undefined && n < opts.min) fail('INVALID_INPUT', `「${label}」不可小於 ${opts.min}`);
    if (opts.max !== undefined && n > opts.max) fail('INVALID_INPUT', `「${label}」不可大於 ${opts.max}`);
    return n;
  }

  function date(value, label) {
    const v = text(value, label, { required: true });
    if (!DATE_RE.test(v) || isNaN(Date.parse(v))) fail('INVALID_INPUT', `「${label}」格式需為 YYYY-MM-DD`);
    return v;
  }

  function time(value, label) {
    const v = text(value, label);
    if (v && !TIME_RE.test(v)) fail('INVALID_INPUT', `「${label}」格式需為 HH:MM`);
    return v;
  }

  function active(list) {
    return list.filter(function (x) { return !x.deletedAt; });
  }

  function findById(list, id) {
    return list.find(function (x) { return x.id === id; }) || null;
  }

  function mustFind(list, id, label) {
    const item = findById(list, id);
    if (!item || item.deletedAt) fail('NOT_FOUND', `找不到${label}（${id}）`);
    return item;
  }

  function mustFindDeleted(list, id, label) {
    const item = findById(list, id);
    if (!item) fail('NOT_FOUND', `找不到${label}（${id}）`);
    if (!item.deletedAt) fail('NOT_DELETED', `${label}「${item.name || id}」不在回收區`);
    return item;
  }

  // ---------- 狀態 ----------

  function emptyState(opts) {
    opts = opts || {};
    return {
      schemaVersion: SCHEMA_VERSION,
      meta: {
        templeTitle: opts.templeTitle || '佛堂班程報到加分系統',
        yearLabel: opts.yearLabel || '',
        rev: 0,
        syncId: defaultNewId('Y'),
        updatedAt: null
      },
      classes: [],
      sessions: [],
      staff: [],
      students: [],
      gifts: [],
      logs: []
    };
  }

  // ---------- 查詢（不會修改 state） ----------

  /** 已被撤銷的紀錄 id 集合 */
  function reversedIds(state) {
    const set = new Set();
    state.logs.forEach(function (l) {
      if (l.type === 'reversal' && l.reversesId) set.add(l.reversesId);
    });
    return set;
  }

  /**
   * 每位學員的榮譽總分、可用點數、出席課次，全部由 logs 計算。
   * 回傳 { [studentId]: { honor, balance, sessionIds: [] } }
   */
  function computeTotals(state) {
    const totals = {};
    state.students.forEach(function (s) {
      totals[s.id] = { honor: 0, balance: 0, sessionIds: [] };
    });
    const reversed = reversedIds(state);
    state.logs.forEach(function (l) {
      const t = totals[l.studentId];
      if (!t) return;
      t.honor += l.honorDelta;
      t.balance += l.balanceDelta;
      if (l.type === 'checkin' && !reversed.has(l.id) && t.sessionIds.indexOf(l.sessionId) === -1) {
        t.sessionIds.push(l.sessionId);
      }
    });
    return totals;
  }

  function studentTotals(state, studentId) {
    return computeTotals(state)[studentId] || { honor: 0, balance: 0, sessionIds: [] };
  }

  /** 這堂課有效的報到紀錄（沒有報到或已撤銷時為 null）；log.late 為 true 表示遲到 */
  function checkinLog(state, studentId, sessionId) {
    const reversed = reversedIds(state);
    return state.logs.find(function (l) {
      return l.type === 'checkin' && l.studentId === studentId && l.sessionId === sessionId && !reversed.has(l.id);
    }) || null;
  }

  function isCheckedIn(state, studentId, sessionId) {
    return !!checkinLog(state, studentId, sessionId);
  }

  function isOnLeave(session, studentId) {
    return !!session && (session.leaveStudentIds || []).indexOf(studentId) !== -1;
  }

  /** 各服務人員的護持（執勤）堂數 */
  function computeStaffDuty(state) {
    const counts = {};
    state.staff.forEach(function (p) { counts[p.id] = 0; });
    active(state.sessions).forEach(function (s) {
      (s.dutyStaffIds || []).forEach(function (id) {
        if (counts[id] !== undefined) counts[id]++;
      });
    });
    return counts;
  }

  /** 各服務人員在每個班的護持堂數：{ 人員 id: { 班別 id: 堂數 } } */
  function computeStaffDutyByClass(state) {
    const counts = {};
    active(state.sessions).forEach(function (s) {
      (s.dutyStaffIds || []).forEach(function (id) {
        counts[id] = counts[id] || {};
        counts[id][s.classId] = (counts[id][s.classId] || 0) + 1;
      });
    });
    return counts;
  }

  /**
   * 每堂課的出席：{ 課次 id: { students, lateStudents, leaveStudents, absentStudents, studentTotal, staff, absentStaff, staffTotal } }（都是 id 陣列）。
   * lateStudents 是 students 中遲到的人；請假的人列在 leaveStudents，不算在 absentStudents，但仍算在應到人數。
   * 每堂課各自計算當天的應到人數：
   *   學員 = 上課那天在這個班的學員（依入班紀錄，回收區的從刪除那天起不算）；
   *   服務人員 = 上課那天已開始服務、還沒刪除，且支援這個班或跨班支援的服務人員。
   * 有報到或執勤的人一定算在應到人數內，出席率不會超過 100%。
   */
  function computeSessionAttendance(state) {
    const totals = computeTotals(state);
    const present = {};
    Object.keys(totals).forEach(function (id) {
      totals[id].sessionIds.forEach(function (sid) { (present[sid] = present[sid] || []).push(id); });
    });
    const late = {};
    const reversed = reversedIds(state);
    state.logs.forEach(function (l) {
      if (l.type === 'checkin' && l.late && !reversed.has(l.id)) (late[l.sessionId] = late[l.sessionId] || []).push(l.studentId);
    });
    const out = {};
    state.sessions.forEach(function (s) {
      const students = present[s.id] || [];
      const roster = state.students
        .filter(function (x) { return enrolledOn(x, s.classId, s.date); })
        .map(function (x) { return x.id; });
      const missing = roster.filter(function (id) { return students.indexOf(id) === -1; });
      const leaveStudents = missing.filter(function (id) { return isOnLeave(s, id); });
      const absentStudents = missing.filter(function (id) { return !isOnLeave(s, id); });
      const staff = (s.dutyStaffIds || []).filter(function (id) { return state.staff.some(function (p) { return p.id === id; }); });
      const staffRoster = state.staff.filter(function (p) {
        if (p.deletedAt && p.deletedAt.slice(0, 10) <= s.date) return false;
        if (p.joinDate && p.joinDate > s.date) return false;
        const ids = p.classIds || [];
        return !ids.length || ids.indexOf(s.classId) !== -1;
      }).map(function (p) { return p.id; });
      const absentStaff = staffRoster.filter(function (id) { return staff.indexOf(id) === -1; });
      out[s.id] = {
        students: students,
        lateStudents: (late[s.id] || []).filter(function (id) { return students.indexOf(id) !== -1; }),
        leaveStudents: leaveStudents,
        absentStudents: absentStudents,
        studentTotal: students.length + missing.length,
        staff: staff, absentStaff: absentStaff, staffTotal: staff.length + absentStaff.length
      };
    });
    return out;
  }

  /**
   * 每位學員到 day 為止的出席歷程（舊到新）：{ 學員 id: [{ date, status }] }，status 為 present／leave／absent。
   * 只算真的有上課的課次（至少一人報到，避免預先排好或停課的課次被算成缺席）、當天在班上的學員；
   * day 當天還沒報到的先不算缺席（可能只是還沒點到）。
   */
  function attendanceHistory(state, day) {
    const totals = computeTotals(state);
    const present = {};
    const held = new Set();
    state.students.forEach(function (s) {
      present[s.id] = new Set(totals[s.id].sessionIds);
      totals[s.id].sessionIds.forEach(function (id) { held.add(id); });
    });
    const sessions = active(state.sessions)
      .filter(function (x) { return x.date <= day && held.has(x.id); })
      .sort(function (a, b) { return a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || ''); });
    const out = {};
    state.students.forEach(function (s) {
      const list = [];
      sessions.forEach(function (x) {
        if (present[s.id].has(x.id)) list.push({ date: x.date, status: 'present' });
        else if (!enrolledOn(s, x.classId, x.date)) return;
        else if (isOnLeave(x, s.id)) list.push({ date: x.date, status: 'leave' });
        else if (x.date < day) list.push({ date: x.date, status: 'absent' });
      });
      out[s.id] = list;
    });
    return out;
  }

  /**
   * 連續出席堂數：{ 學員 id: { current, best } }。遲到算出席；請假不加也不中斷；缺席中斷。
   * 訪客的資料看不到請假紀錄，由後台先算好放在 student.streak（見 AttendAuth.viewFor）。
   */
  function computeStreaks(state, day) {
    const history = attendanceHistory(state, day);
    const out = {};
    state.students.forEach(function (s) {
      if (s.streak) { out[s.id] = s.streak; return; }
      let current = 0;
      let best = 0;
      history[s.id].forEach(function (h) {
        if (h.status === 'present') current++;
        else if (h.status === 'absent') current = 0;
        best = Math.max(best, current);
      });
      out[s.id] = { current: current, best: best };
    });
    return out;
  }

  /** 連續出席徽章：依最長連續堂數，拿到後不會因為缺席而收回（跨年度結算後重新累積） */
  const STREAK_BADGES = [
    { min: 20, name: '圓滿' },
    { min: 10, name: '不懈' },
    { min: 5, name: '精進' },
    { min: 3, name: '恆心' }
  ];
  function streakBadge(best) {
    return STREAK_BADGES.find(function (b) { return best >= b.min; }) || null;
  }

  // 列入關懷名單的條件：最近連續沒來的課當中，沒請假的達 2 堂，或連同請假共 3 堂
  const CARE_ABSENT = 2;
  const CARE_MISSED = 3;

  /**
   * 某班的缺席關懷名單：[{ studentId, absent, leave, lastDate }]，沒來最多堂的排前面。
   * lastDate 是最後一次出席的日期（還沒來過為空字串）。
   */
  function computeCareList(state, classId, day) {
    const history = attendanceHistory(state, day);
    const list = [];
    active(state.students).forEach(function (s) {
      if (s.classId !== classId) return;
      const h = history[s.id];
      let absent = 0;
      let leave = 0;
      let i = h.length - 1;
      for (; i >= 0 && h[i].status !== 'present'; i--) {
        if (h[i].status === 'leave') leave++;
        else absent++;
      }
      if (absent >= CARE_ABSENT || absent + leave >= CARE_MISSED) {
        list.push({ studentId: s.id, absent: absent, leave: leave, lastDate: i >= 0 ? h[i].date : '' });
      }
    });
    return list.sort(function (a, b) { return (b.absent + b.leave) - (a.absent + a.leave) || b.absent - a.absent; });
  }

  /** 出席率文字：3 / 4 → '75%'；應到 0 人時為 '—' */
  function rateText(count, total) {
    return total ? Math.round(count / total * 100) + '%' : '—';
  }

  /** 依班別學號前綴產生下一個學號，例如 K07 */
  function nextStudentId(state, classId) {
    const cls = mustFind(state.classes, classId, '班別');
    const used = new Set(state.students.map(function (s) { return s.id.toUpperCase(); }));
    let num = state.students.filter(function (s) { return s.classId === classId; }).length + 1;
    while (used.has((cls.idPrefix + pad(num)).toUpperCase())) num++;
    return cls.idPrefix + pad(num);
  }

  function findSession(state, classId, dateStr) {
    return active(state.sessions).find(function (s) {
      return s.classId === classId && s.date === dateStr;
    }) || null;
  }

  // ---------- 正規化 ----------

  /**
   * 常態上課時間：多個時段，例如「每月第 1 個週六 09:30–11:30」＋「每月第 3 個週日 14:00–16:00」。
   *   [{ weekday: 0–6（0 = 週日）, nth: 0 每週｜1–5 每月第 N 個｜-1 每月最後一個, start, end }]
   * 也接受舊格式 { weekday, start, end }（視為每週）。
   */
  function normalizeSchedule(sch) {
    if (!sch) return [];
    if (!Array.isArray(sch)) {
      if (sch.weekday === undefined || sch.weekday === null || sch.weekday === '') return [];
      sch = [{ weekday: sch.weekday, nth: 0, start: sch.start, end: sch.end }];
    }
    if (sch.length > 10) fail('INVALID_INPUT', '常態上課時段最多 10 個');
    return sch.map(function (slot) {
      const out = {
        weekday: int(slot.weekday, '上課星期', { min: 0, max: 6 }),
        nth: int(slot.nth || 0, '第幾週', { min: -1, max: 5 }),
        start: time(slot.start, '常態開始時間'),
        end: time(slot.end, '常態結束時間')
      };
      if (out.start && out.end && out.start >= out.end) fail('INVALID_INPUT', '常態上課的結束時間需晚於開始時間');
      return out;
    });
  }

  /** 某個日期是否符合常態時段 */
  function slotMatches(slot, dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (d.getDay() !== slot.weekday) return false;
    const day = d.getDate();
    if (!slot.nth) return true;
    if (slot.nth === -1) {
      const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return day + 7 > daysInMonth;
    }
    return Math.ceil(day / 7) === slot.nth;
  }

  /** 班別在某天的常態時段（不是上課日回傳 null） */
  function scheduleSlotFor(cls, dateStr) {
    return (cls.schedule || []).find(function (slot) { return slotMatches(slot, dateStr); }) || null;
  }

  function addDays(dateStr, n) {
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return localIso(d).slice(0, 10);
  }

  /** 從 fromDate（含）開始，符合常態時段的日期，最多 count 個、最遠約一年 */
  function upcomingDates(cls, fromDate, count) {
    const out = [];
    if (!cls.schedule || !cls.schedule.length) return out;
    for (let i = 0; i < 400 && out.length < count; i++) {
      const d = addDays(fromDate, i);
      if (scheduleSlotFor(cls, d)) out.push(d);
    }
    return out;
  }

  /** 舊資料升級：v3 早期版本的 defaultSchedule 改為 schedule 陣列 */
  function upgrade(state) {
    if (state.meta && !state.meta.syncId) state.meta.syncId = defaultNewId('Y');
    (state.classes || []).forEach(function (c) {
      if (!Array.isArray(c.schedule)) c.schedule = normalizeSchedule(c.defaultSchedule);
      delete c.defaultSchedule;
    });
    return state;
  }

  function normalizeRules(rules, kind, ctx) {
    if (!Array.isArray(rules)) return [];
    const isAdd = kind === 'add';
    let checkinCount = 0;
    const out = rules.map(function (r) {
      const rule = {
        id: r.id || ctx.newId(isAdd ? 'RA' : 'RD'),
        label: text(r.label, '規則名稱', { required: true, max: 40 }),
        points: int(r.points, '規則分數', { min: 1, max: 1000 }),
        icon: text(r.icon, '圖示', { max: 8 })
      };
      if (isAdd) {
        rule.isCheckin = !!r.isCheckin;
        if (rule.isCheckin) checkinCount++;
      }
      return rule;
    });
    if (checkinCount > 1) fail('INVALID_INPUT', '每個班別只能有一個「報到」加分規則');
    return out;
  }

  /** teams 可為名稱字串或 { id?, name }；沒有 id 的視為新小隊 */
  function normalizeTeams(teams, ctx) {
    if (!Array.isArray(teams)) return [];
    const seen = new Set();
    return teams.map(function (t) {
      const obj = typeof t === 'string' ? { name: t } : t;
      const name = text(obj.name, '小隊名稱', { required: true, max: 20 });
      if (seen.has(name)) fail('INVALID_INPUT', `小隊名稱「${name}」重複`);
      seen.add(name);
      return { id: obj.id || ctx.newId('T'), name: name };
    });
  }

  function checkClassUnique(state, cls) {
    active(state.classes).forEach(function (c) {
      if (c.id === cls.id) return;
      if (c.name === cls.name) fail('DUPLICATE', `班別名稱「${cls.name}」已存在`);
      if (c.idPrefix === cls.idPrefix) fail('DUPLICATE', `學號前綴「${cls.idPrefix}」已被「${c.name}」使用`);
    });
  }

  function teamOf(cls, teamId) {
    const team = cls.teams.find(function (t) { return t.id === teamId; });
    if (!team) fail('NOT_FOUND', `「${cls.name}」沒有這個小隊`);
    return team;
  }

  /** 小隊為選填：有指定就檢查是否存在，沒指定就是「不分小隊」（null） */
  function teamIdOrNull(cls, teamId) {
    return teamId ? teamOf(cls, teamId).id : null;
  }

  function touch(item, ctx) {
    item.updatedAt = ctx.now();
  }

  // ---------- 流水帳 ----------

  function pushLog(state, ctx, fields) {
    const log = Object.assign(
      {
        id: ctx.newId('L'),
        at: ctx.now(),
        type: 'points',
        classId: null,
        studentId: null,
        sessionId: null,
        ruleId: null,
        giftId: null,
        reversesId: null,
        batchId: null,
        reason: '',
        honorDelta: 0,
        balanceDelta: 0,
        operatorId: ctx.operatorId || null,
        operatorName: ctx.operatorName || null
      },
      fields
    );
    state.logs.push(log);
    return log;
  }

  // 扣分不會讓分數低於 0（與 v2 一致），實際扣除的分數會記在紀錄上，確保加總正確
  function clampDelta(current, delta) {
    return delta < 0 ? Math.max(delta, -current) : delta;
  }

  function addPoints(state, ctx, student, sessionId, points, reason, extra) {
    const t = studentTotals(state, student.id);
    return pushLog(state, ctx, Object.assign({
      type: 'points',
      classId: student.classId,
      studentId: student.id,
      sessionId: sessionId || null,
      reason: reason,
      honorDelta: clampDelta(t.honor, points),
      balanceDelta: clampDelta(t.balance, points)
    }, extra || {}));
  }

  /**
   * 積分操作的課次：可以給 sessionId，或給 date（該班當天的課次）。
   * 給 date 且當天還沒有課次時，create 為 true 就依常態時間自動建立——
   * 點名畫面不必先等後端建立課次，第一次點名也能立即顯示。
   */
  function sessionOf(state, p, classId, ctx, create) {
    if (p.sessionId) {
      const session = mustFind(state.sessions, p.sessionId, '課次');
      if (session.classId !== classId) fail('INVALID_INPUT', '這堂課不屬於該學員的班別');
      return session;
    }
    if (!p.date) return null;
    const d = date(p.date, '上課日期');
    if (!create) return findSession(state, classId, d);
    return findById(state.sessions, OPS['session.ensure'](state, { classId: classId, date: d }, ctx).id);
  }

  // ---------- 操作（每個操作都在 draft 上執行） ----------

  const OPS = {};

  // ----- 班別 -----

  OPS['class.create'] = function (state, p, ctx) {
    const cls = {
      id: ctx.newId('C'),
      name: text(p.name, '班別名稱', { required: true, max: 30 }),
      icon: text(p.icon, '圖示', { max: 8 }),
      themeColor: text(p.themeColor, '主題色', { max: 20 }) || 'amber',
      idPrefix: text(p.idPrefix, '學號前綴', { required: true, max: 3 }).toUpperCase(),
      schedule: normalizeSchedule(p.schedule || p.defaultSchedule),
      teams: normalizeTeams(p.teams, ctx),
      addRules: normalizeRules(p.addRules, 'add', ctx),
      deductRules: normalizeRules(p.deductRules, 'deduct', ctx),
      createdAt: ctx.now(),
      updatedAt: ctx.now(),
      deletedAt: null
    };
    if (!PREFIX_RE.test(cls.idPrefix)) fail('INVALID_INPUT', '學號前綴只能是 1–3 個英文字母或數字');
    checkClassUnique(state, cls);
    state.classes.push(cls);
    return { id: cls.id };
  };

  OPS['class.update'] = function (state, p, ctx) {
    const cls = mustFind(state.classes, p.id, '班別');
    const patch = p.patch || {};
    const next = clone(cls);
    if ('name' in patch) next.name = text(patch.name, '班別名稱', { required: true, max: 30 });
    if ('icon' in patch) next.icon = text(patch.icon, '圖示', { max: 8 });
    if ('themeColor' in patch) next.themeColor = text(patch.themeColor, '主題色', { max: 20 }) || 'amber';
    if ('idPrefix' in patch) {
      next.idPrefix = text(patch.idPrefix, '學號前綴', { required: true, max: 3 }).toUpperCase();
      if (!PREFIX_RE.test(next.idPrefix)) fail('INVALID_INPUT', '學號前綴只能是 1–3 個英文字母或數字');
    }
    if ('schedule' in patch) next.schedule = normalizeSchedule(patch.schedule);
    if ('teams' in patch) {
      next.teams = normalizeTeams(patch.teams, ctx);
      const kept = new Set(next.teams.map(function (t) { return t.id; }));
      cls.teams.forEach(function (t) {
        if (kept.has(t.id)) return;
        const inUse = active(state.students).some(function (s) { return s.classId === cls.id && s.teamId === t.id; });
        if (inUse) fail('TEAM_IN_USE', `小隊「${t.name}」還有學員，請先把學員換到其他小隊`);
      });
    }
    if ('addRules' in patch) next.addRules = normalizeRules(patch.addRules, 'add', ctx);
    if ('deductRules' in patch) next.deductRules = normalizeRules(patch.deductRules, 'deduct', ctx);
    checkClassUnique(state, next);
    touch(next, ctx);
    Object.assign(cls, next);
    return { id: cls.id };
  };

  /**
   * 刪除班別（移到回收區）。班上若還有學員，需擇一：
   *   moveStudentsTo: { classId, teamId? }  學員轉到其他班（teamId 可省略）
   *   deleteStudents: true                 學員一併移到回收區
   */
  OPS['class.delete'] = function (state, p, ctx) {
    const cls = mustFind(state.classes, p.id, '班別');
    const members = active(state.students).filter(function (s) { return s.classId === cls.id; });
    if (members.length > 0) {
      if (p.moveStudentsTo) {
        const target = mustFind(state.classes, p.moveStudentsTo.classId, '目標班別');
        if (target.id === cls.id) fail('INVALID_INPUT', '目標班別不可與要刪除的班別相同');
        const teamId = teamIdOrNull(target, p.moveStudentsTo.teamId);
        members.forEach(function (s) {
          moveClass(s, target.id, today(ctx));
          s.teamId = teamId;
          touch(s, ctx);
        });
      } else if (p.deleteStudents) {
        members.forEach(function (s) {
          s.deletedAt = ctx.now();
          leaveClass(s, today(ctx));
        });
      } else {
        fail('CLASS_HAS_STUDENTS', `「${cls.name}」還有 ${members.length} 位學員，請選擇轉班或一併刪除`);
      }
    }
    cls.deletedAt = ctx.now();
    return { id: cls.id, affectedStudents: members.length };
  };

  OPS['class.restore'] = function (state, p, ctx) {
    const cls = mustFindDeleted(state.classes, p.id, '班別');
    checkClassUnique(state, cls);
    cls.deletedAt = null;
    touch(cls, ctx);
    return { id: cls.id };
  };

  // ----- 課次 -----

  /** 新增或修改課次。改日期時，點名紀錄掛在課次 id 上，會自動跟著移動。 */
  OPS['session.save'] = function (state, p, ctx) {
    const existing = p.id ? mustFind(state.sessions, p.id, '課次') : null;
    const classId = existing ? existing.classId : p.classId;
    const cls = mustFind(state.classes, classId, '班別');
    const next = {
      date: date(p.date, '上課日期'),
      start: time(p.start, '開始時間'),
      end: time(p.end, '結束時間'),
      topic: text(p.topic, '課程主題', { max: 100 }),
      dutyStaffIds: Array.isArray(p.dutyStaffIds) ? p.dutyStaffIds.slice() : (existing ? existing.dutyStaffIds : [])
    };
    if (next.start && next.end && next.start >= next.end) fail('INVALID_INPUT', '結束時間需晚於開始時間');
    next.dutyStaffIds.forEach(function (id) { mustFind(state.staff, id, '服務人員'); });
    const clash = active(state.sessions).find(function (s) {
      return s.id !== (existing && existing.id) && s.classId === cls.id && s.date === next.date && s.start === next.start;
    });
    if (clash) fail('DUPLICATE', `「${cls.name}」在 ${next.date} ${next.start || ''} 已經有課次`);

    if (existing) {
      Object.assign(existing, next);
      touch(existing, ctx);
      return { id: existing.id };
    }
    const session = Object.assign({
      id: ctx.newId('S'),
      classId: cls.id,
      createdAt: ctx.now(),
      updatedAt: ctx.now(),
      deletedAt: null
    }, next);
    state.sessions.push(session);
    return { id: session.id };
  };

  /** 取得某班某天的課次；沒有就依常態時間自動建立（點名畫面用） */
  OPS['session.ensure'] = function (state, p, ctx) {
    const cls = mustFind(state.classes, p.classId, '班別');
    const d = date(p.date, '上課日期');
    const found = findSession(state, cls.id, d);
    if (found) return { id: found.id, created: false };
    // 依當天符合的常態時段帶入時間；不是常態上課日（例如補課）就帶第一個時段的時間
    const slot = scheduleSlotFor(cls, d) || (cls.schedule || [])[0] || {};
    const r = OPS['session.save'](state, { classId: cls.id, date: d, start: slot.start, end: slot.end }, ctx);
    return { id: r.id, created: true };
  };

  /**
   * 服務人員點名：標記某人某天有沒有來（執勤）。on 為 false 時取消。
   * 給 date 時當天沒有課次會自動建立，點名畫面不必先等後端。
   */
  OPS['session.duty'] = function (state, p, ctx) {
    const cls = mustFind(state.classes, p.classId, '班別');
    const person = mustFind(state.staff, p.staffId, '服務人員');
    const session = sessionOf(state, p, cls.id, ctx, true);
    if (!session) fail('INVALID_INPUT', '請指定課次或上課日期');
    const on = p.on !== false;
    const ids = session.dutyStaffIds.filter(function (id) { return id !== person.id; });
    if (on) ids.push(person.id);
    session.dutyStaffIds = ids;
    touch(session, ctx);
    return { sessionId: session.id, on: on };
  };

  /**
   * 學員請假：標記某人某堂課請假，on 為 false 時取消。可以事先標記（當天沒有課次會自動建立）。
   * 已經報到的不能請假；請假後又來了，報到時自動取消請假。
   */
  OPS['session.leave'] = function (state, p, ctx) {
    const student = mustFind(state.students, p.studentId, '學員');
    const session = sessionOf(state, p, student.classId, ctx, true);
    if (!session) fail('INVALID_INPUT', '請指定課次或上課日期');
    const on = p.on !== false;
    if (on && isCheckedIn(state, student.id, session.id)) {
      fail('ALREADY_CHECKED_IN', `${student.name} 在 ${session.date} 已經報到，不能標記請假`);
    }
    setLeave(session, student.id, on);
    touch(session, ctx);
    return { sessionId: session.id, on: on };
  };

  function setLeave(session, studentId, on) {
    const ids = (session.leaveStudentIds || []).filter(function (id) { return id !== studentId; });
    if (on) ids.push(studentId);
    session.leaveStudentIds = ids;
  }

  /** 依常態時間產生一段期間的課次（已有課次的日期略過） */
  OPS['session.generate'] = function (state, p, ctx) {
    const cls = mustFind(state.classes, p.classId, '班別');
    if (!cls.schedule || !cls.schedule.length) fail('INVALID_INPUT', `「${cls.name}」還沒有設定常態上課時間`);
    const from = date(p.from, '開始日期');
    const to = date(p.to, '結束日期');
    if (from > to) fail('INVALID_INPUT', '結束日期需晚於開始日期');
    const result = { created: 0, skipped: 0, dates: [] };
    for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) {
      const slot = scheduleSlotFor(cls, d);
      if (!slot) continue;
      if (findSession(state, cls.id, d)) { result.skipped++; continue; }
      if (result.created >= 60) fail('INVALID_INPUT', '一次最多產生 60 堂課，請縮短期間');
      OPS['session.save'](state, { classId: cls.id, date: d, start: slot.start, end: slot.end }, ctx);
      result.created++;
      result.dates.push(d);
    }
    return result;
  };

  OPS['session.delete'] = function (state, p, ctx) {
    const session = mustFind(state.sessions, p.id, '課次');
    const reversed = reversedIds(state);
    const live = state.logs.filter(function (l) {
      return l.sessionId === session.id && l.type !== 'reversal' && !reversed.has(l.id);
    });
    if (live.length > 0) fail('SESSION_HAS_LOGS', `這堂課還有 ${live.length} 筆點名或加分紀錄，請先撤銷後再刪除`);
    session.deletedAt = ctx.now();
    return { id: session.id };
  };

  // ----- 服務人員 -----

  const STAFF_ROLES = ['點傳師', '主壇務', '副主壇務', '護持壇務'];

  function staffFields(p, base) {
    const out = {};
    if (!base || 'name' in p) out.name = text(p.name, '姓名', { required: true, max: 20 });
    if (!base || 'role' in p) {
      out.role = text(p.role, '職務', { max: 20 });
      // 職務只能從固定選項選；改版前留下的舊職務，編輯時沒改動就照舊保留
      if (out.role && STAFF_ROLES.indexOf(out.role) === -1 && !(base && base.role === out.role)) {
        fail('INVALID_INPUT', '職務只能是' + STAFF_ROLES.join('、') + '，或不填');
      }
    }
    if (!base || 'note' in p) out.note = text(p.note, '備註', { max: 200 });
    if (!base || 'classIds' in p) out.classIds = Array.isArray(p.classIds) ? p.classIds.slice() : [];
    // 開始服務日期：計算每堂課應到的服務人員（改版前建立的沒有這個欄位，視為一直都在）
    if ('joinDate' in p && p.joinDate) out.joinDate = date(p.joinDate, '開始服務日期');
    return out;
  }

  OPS['staff.create'] = function (state, p, ctx) {
    const fields = staffFields(p, null);
    if (!fields.joinDate) fields.joinDate = today(ctx);
    fields.classIds.forEach(function (id) { mustFind(state.classes, id, '班別'); });
    const person = Object.assign({ id: ctx.newId('P') }, fields, {
      createdAt: ctx.now(),
      updatedAt: ctx.now(),
      deletedAt: null
    });
    state.staff.push(person);
    return { id: person.id };
  };

  OPS['staff.update'] = function (state, p, ctx) {
    const person = mustFind(state.staff, p.id, '服務人員');
    const fields = staffFields(p.patch || {}, person);
    (fields.classIds || []).forEach(function (id) { mustFind(state.classes, id, '班別'); });
    Object.assign(person, fields);
    touch(person, ctx);
    return { id: person.id };
  };

  OPS['staff.delete'] = function (state, p, ctx) {
    const person = mustFind(state.staff, p.id, '服務人員');
    person.deletedAt = ctx.now();
    return { id: person.id };
  };

  OPS['staff.restore'] = function (state, p, ctx) {
    const person = mustFindDeleted(state.staff, p.id, '服務人員');
    person.deletedAt = null;
    touch(person, ctx);
    return { id: person.id };
  };

  // ----- 學員 -----

  // 入班紀錄：student.enrollments = [{ classId, from, to }]（日期，to 為離開那天、不含；null 表示仍在班上）。
  // 用來計算每堂課當時的應到學員。改版前建立的學員沒有這個欄位，視為一直在目前的班別。
  function today(ctx) {
    return ctx.now().slice(0, 10);
  }

  /** 學員換班：結束目前的入班紀錄，從 day 起加入新班別 */
  function moveClass(student, classId, day) {
    if (student.classId === classId) return;
    const list = Array.isArray(student.enrollments) ? student.enrollments : [{ classId: student.classId, from: '', to: null }];
    list.forEach(function (e) { if (!e.to) e.to = day; });
    list.push({ classId: classId, from: day, to: null });
    student.enrollments = list;
    student.classId = classId;
  }

  /**
   * 入班紀錄最後一段連續在目前班別的起點索引：刪除再還原會在同一班留下好幾段（中間是回收區期間），
   * 這幾段算同一次入班；之前在別班的紀錄不算。
   */
  function currentRunStart(student) {
    const list = student.enrollments;
    let i = list.length;
    while (i > 0 && list[i - 1].classId === student.classId) i--;
    return i;
  }

  /** 目前這個班的入班日期（刪除再還原不算重新入班；改版前沒有紀錄的學員為空字串） */
  function joinDateOf(student) {
    if (!Array.isArray(student.enrollments)) return '';
    const i = currentRunStart(student);
    return i < student.enrollments.length ? student.enrollments[i].from : '';
  }

  /** 學員移到回收區：結束目前的入班紀錄（還原時再從當天開始，刪除期間的課不算應到） */
  function leaveClass(student, day) {
    if (!Array.isArray(student.enrollments)) student.enrollments = [{ classId: student.classId, from: '', to: null }];
    student.enrollments.forEach(function (e) { if (!e.to) e.to = day; });
  }

  /** 學員在 day 那天是否在 classId 班上（回收區的學員從刪除那天起不算） */
  function enrolledOn(student, classId, day) {
    if (student.deletedAt && student.deletedAt.slice(0, 10) <= day) return false;
    if (!Array.isArray(student.enrollments)) return student.classId === classId;
    return student.enrollments.some(function (e) {
      return e.classId === classId && e.from <= day && (!e.to || day < e.to);
    });
  }

  OPS['student.create'] = function (state, p, ctx) {
    const cls = mustFind(state.classes, p.classId, '班別');
    const teamId = teamIdOrNull(cls, p.teamId);
    let id = text(p.id, '學號', { max: 12 }).toUpperCase();
    if (id) {
      const taken = state.students.some(function (s) { return s.id.toUpperCase() === id; });
      if (taken) fail('DUPLICATE', `學號「${id}」已被使用`);
    } else {
      id = nextStudentId(state, cls.id);
    }
    const student = {
      id: id,
      classId: cls.id,
      teamId: teamId,
      name: text(p.name, '姓名', { required: true, max: 20 }),
      note: text(p.note, '備註', { max: 200 }),
      enrollments: [{ classId: cls.id, from: p.joinDate ? date(p.joinDate, '入班日期') : today(ctx), to: null }],
      createdAt: ctx.now(),
      updatedAt: ctx.now(),
      deletedAt: null
    };
    state.students.push(student);
    return { id: student.id };
  };

  /** 修改姓名、備註、換小隊、升班（今天起算新班）、入班日期。學號不可修改（流水帳以學號對應）。 */
  OPS['student.update'] = function (state, p, ctx) {
    const student = mustFind(state.students, p.id, '學員');
    const patch = p.patch || {};
    if ('name' in patch) student.name = text(patch.name, '姓名', { required: true, max: 20 });
    if ('note' in patch) student.note = text(patch.note, '備註', { max: 200 });
    if ('classId' in patch || 'teamId' in patch) {
      const cls = mustFind(state.classes, patch.classId || student.classId, '班別');
      // 換班時沒指定小隊就是「不分小隊」；同班時沿用原小隊（patch.teamId 為空字串表示取消小隊）
      const wanted = 'teamId' in patch ? patch.teamId : (cls.id === student.classId ? student.teamId : null);
      student.teamId = teamIdOrNull(cls, wanted);
      moveClass(student, cls.id, today(ctx));
    }
    // 修改目前這個班的入班日期（例如名冊晚了幾週才建立）。刪除再還原留下的回收區期間維持不算在班上
    if ('joinDate' in patch) {
      const day = date(patch.joinDate, '入班日期');
      if (!Array.isArray(student.enrollments)) student.enrollments = [{ classId: student.classId, from: day, to: null }];
      const list = student.enrollments;
      const i = currentRunStart(student);
      if (i === list.length || list[list.length - 1].to) fail('INVALID_INPUT', '入班紀錄不完整，請洽擁有者');
      const prev = list[i - 1]; // 上一個班別
      if (prev && day < prev.from) fail('INVALID_INPUT', '入班日期不可早於上一個班別的入班日期');
      // 改晚：在新日期之前就結束的段落刪掉（最後一段沒有結束日，一定保留）
      let removed = false;
      while (list[i].to && list[i].to <= day) {
        list.splice(i, 1);
        removed = true;
      }
      // 改早、或新日期落在這段中間：這段從新日期開始；新日期落在回收區期間則維持從還原那天開始
      if (!removed || list[i].from < day) list[i].from = day;
      if (prev) prev.to = day;
    }
    touch(student, ctx);
    return { id: student.id };
  };

  OPS['student.delete'] = function (state, p, ctx) {
    const student = mustFind(state.students, p.id, '學員');
    student.deletedAt = ctx.now();
    leaveClass(student, today(ctx));
    return { id: student.id };
  };

  OPS['student.restore'] = function (state, p, ctx) {
    const student = mustFindDeleted(state.students, p.id, '學員');
    const cls = findById(state.classes, student.classId);
    if (!cls || cls.deletedAt) fail('CLASS_DELETED', '這位學員原本的班別已刪除，請先還原班別');
    // 刪除期間不算在班上：入班紀錄結束在刪除那天（升級前刪除的學員當時沒有結束紀錄，這裡補上），從今天重新開始
    leaveClass(student, student.deletedAt.slice(0, 10));
    student.enrollments.push({ classId: student.classId, from: today(ctx), to: null });
    student.deletedAt = null;
    touch(student, ctx);
    return { id: student.id };
  };

  /**
   * 批次匯入名冊（CSV、Excel、LINE 貼上）。
   *   rows: [{ className?, teamName?, name, id?, note? }]
   *   defaultClassId: 沒寫班別或對不到時使用
   *   joinDate: 新學員的入班日期（預設當天；學期中途才匯入名冊時填開學日）
   * 同班同名（或同學號）的學員視為已存在，只更新小隊與備註；不存在的小隊會自動新增。
   */
  OPS['student.import'] = function (state, p, ctx) {
    if (!Array.isArray(p.rows) || p.rows.length === 0) fail('INVALID_INPUT', '沒有可匯入的資料');
    if (p.rows.length > 500) fail('INVALID_INPUT', '一次最多匯入 500 筆');
    const fallback = p.defaultClassId ? mustFind(state.classes, p.defaultClassId, '班別') : null;
    const joinDate = p.joinDate ? date(p.joinDate, '入班日期') : today(ctx);
    const result = { added: 0, updated: 0, skipped: [] };

    function resolveClass(name) {
      const n = String(name || '').trim();
      if (!n) return fallback;
      const classes = active(state.classes);
      return classes.find(function (c) { return c.name === n || c.id === n; }) ||
        classes.find(function (c) { return c.name.indexOf(n) !== -1 || n.indexOf(c.name) !== -1; }) ||
        classes.find(function (c) { return c.idPrefix === n.toUpperCase(); }) ||
        fallback;
    }

    function resolveTeam(cls, name) {
      const n = String(name || '').trim();
      if (!n) return null;
      let team = cls.teams.find(function (t) { return t.name === n; });
      if (!team) {
        if (n.length > 20) fail('INVALID_INPUT', `小隊名稱「${n}」太長`);
        team = { id: ctx.newId('T'), name: n };
        cls.teams.push(team);
        touch(cls, ctx);
      }
      return team;
    }

    p.rows.forEach(function (row, i) {
      const line = i + 1;
      const name = String(row.name || '').trim();
      if (!name) { result.skipped.push({ line: line, reason: '沒有姓名' }); return; }
      if (name.length > 20) { result.skipped.push({ line: line, reason: `姓名「${name}」超過 20 字` }); return; }
      const cls = resolveClass(row.className);
      if (!cls) { result.skipped.push({ line: line, reason: `找不到班別「${row.className || ''}」` }); return; }
      const team = resolveTeam(cls, row.teamName);
      const id = String(row.id || '').trim().toUpperCase();
      const note = String(row.note || '').trim().slice(0, 200);
      const existing = active(state.students).find(function (s) {
        return s.classId === cls.id && (s.name === name || (id && s.id === id));
      });
      if (existing) {
        existing.name = name;
        if (team) existing.teamId = team.id;
        if (note) existing.note = note;
        touch(existing, ctx);
        result.updated++;
        return;
      }
      if (id && state.students.some(function (s) { return s.id.toUpperCase() === id; })) {
        result.skipped.push({ line: line, reason: `學號「${id}」已被其他學員使用` });
        return;
      }
      state.students.push({
        id: id || nextStudentId(state, cls.id),
        classId: cls.id,
        teamId: team ? team.id : null,
        name: name,
        note: note,
        enrollments: [{ classId: cls.id, from: joinDate, to: null }],
        createdAt: ctx.now(),
        updatedAt: ctx.now(),
        deletedAt: null
      });
      result.added++;
    });
    return result;
  };

  // ----- 報到與加減分 -----

  /** 報到。late 為 true 時記為遲到：算出席，但沒有「準時報到」的加分 */
  OPS['points.checkin'] = function (state, p, ctx) {
    const student = mustFind(state.students, p.studentId, '學員');
    const session = sessionOf(state, p, student.classId, ctx, true);
    if (!session) fail('INVALID_INPUT', '請指定課次或上課日期');
    if (isCheckedIn(state, student.id, session.id)) {
      fail('ALREADY_CHECKED_IN', `${student.name} 在 ${session.date} 已經報到過了`);
    }
    const cls = mustFind(state.classes, student.classId, '班別');
    const late = p.late === true;
    const rule = late ? null : cls.addRules.find(function (r) { return r.isCheckin; });
    if (isOnLeave(session, student.id)) setLeave(session, student.id, false);
    const log = pushLog(state, ctx, Object.assign({
      type: 'checkin',
      classId: student.classId,
      studentId: student.id,
      sessionId: session.id,
      ruleId: rule ? rule.id : null,
      reason: late ? '遲到報到' : rule ? rule.label : '報到',
      honorDelta: rule ? rule.points : 0,
      balanceDelta: rule ? rule.points : 0
    }, late ? { late: true } : {}));
    return { logId: log.id, points: log.honorDelta, sessionId: session.id };
  };

  /**
   * 加分或扣分。
   *   ruleId：依班別規則（加分規則為正、扣分規則為負）
   *   或 points + reason：自訂事由（points 可正可負）
   */
  OPS['points.award'] = function (state, p, ctx) {
    const student = mustFind(state.students, p.studentId, '學員');
    const session = sessionOf(state, p, student.classId, ctx, true);
    const sessionId = session ? session.id : null;
    let points;
    let reason;
    let ruleId = null;
    if (p.ruleId) {
      const cls = mustFind(state.classes, student.classId, '班別');
      const add = cls.addRules.find(function (r) { return r.id === p.ruleId; });
      const deduct = cls.deductRules.find(function (r) { return r.id === p.ruleId; });
      if (!add && !deduct) fail('NOT_FOUND', '找不到這個加扣分規則');
      if (add && add.isCheckin) fail('INVALID_INPUT', '報到請使用報到功能');
      points = add ? add.points : -deduct.points;
      reason = (add || deduct).label;
      ruleId = p.ruleId;
    } else {
      points = int(p.points, '分數', { min: -1000, max: 1000 });
      if (points === 0) fail('INVALID_INPUT', '分數不可為 0');
      reason = text(p.reason, '事由', { required: true, max: 60 });
    }
    const log = addPoints(state, ctx, student, sessionId, points, reason, { ruleId: ruleId });
    return { logId: log.id, honorDelta: log.honorDelta, balanceDelta: log.balanceDelta };
  };

  /**
   * 小隊或全體加減分。
   *   target: { all: true } 全班；{ teamId } 指定小隊；{ checkedIn: true } 本堂已報到的學員（需 sessionId）
   */
  OPS['points.batch'] = function (state, p, ctx) {
    const cls = mustFind(state.classes, p.classId, '班別');
    const points = int(p.points, '分數', { min: -1000, max: 1000 });
    if (points === 0) fail('INVALID_INPUT', '分數不可為 0');
    const reason = text(p.reason, '事由', { required: true, max: 60 });
    // 「本堂已報到」時課次一定已經存在，不必建立
    const session = sessionOf(state, p, cls.id, ctx, !(p.target && p.target.checkedIn));
    const target = p.target || {};
    let members = active(state.students).filter(function (s) { return s.classId === cls.id; });
    if (target.teamId) {
      teamOf(cls, target.teamId);
      members = members.filter(function (s) { return s.teamId === target.teamId; });
    } else if (target.checkedIn) {
      if (!session) fail('INVALID_INPUT', '選擇「本堂已報到」時需指定課次');
      members = members.filter(function (s) { return isCheckedIn(state, s.id, session.id); });
    } else if (!target.all) {
      fail('INVALID_INPUT', '請選擇加減分對象');
    }
    if (members.length === 0) fail('NO_MATCH', '找不到符合條件的學員');
    const sessionId = session ? session.id : null;
    const batchId = ctx.newId('B');
    members.forEach(function (s) {
      addPoints(state, ctx, s, sessionId, points, '[團體] ' + reason, { batchId: batchId });
    });
    return { batchId: batchId, count: members.length };
  };

  OPS['points.redeem'] = function (state, p, ctx) {
    const student = mustFind(state.students, p.studentId, '學員');
    const gift = mustFind(state.gifts, p.giftId, '禮品');
    const t = studentTotals(state, student.id);
    if (t.balance < gift.cost) {
      fail('INSUFFICIENT_POINTS', `${student.name} 可用點數不足（目前 ${t.balance} 點，需 ${gift.cost} 點）`);
    }
    const session = sessionOf(state, p, student.classId, ctx, false); // 兌換不建立課次
    const log = pushLog(state, ctx, {
      type: 'redeem',
      classId: student.classId,
      studentId: student.id,
      sessionId: session ? session.id : null,
      giftId: gift.id,
      reason: '兌換：' + gift.name,
      honorDelta: 0,
      balanceDelta: -gift.cost
    });
    return { logId: log.id, balance: t.balance - gift.cost };
  };

  /** 手動校正積分（之後限擁有者使用） */
  OPS['points.adjust'] = function (state, p, ctx) {
    const student = mustFind(state.students, p.studentId, '學員');
    const honorDelta = int(p.honorDelta || 0, '榮譽分調整', { min: -10000, max: 10000 });
    const balanceDelta = int(p.balanceDelta || 0, '可用點數調整', { min: -10000, max: 10000 });
    if (honorDelta === 0 && balanceDelta === 0) fail('INVALID_INPUT', '調整分數不可皆為 0');
    const t = studentTotals(state, student.id);
    if (t.honor + honorDelta < 0 || t.balance + balanceDelta < 0) fail('NEGATIVE_POINTS', '調整後分數不可小於 0');
    const log = pushLog(state, ctx, {
      type: 'adjust',
      classId: student.classId,
      studentId: student.id,
      reason: text(p.reason, '校正原因', { required: true, max: 60 }),
      honorDelta: honorDelta,
      balanceDelta: balanceDelta
    });
    return { logId: log.id };
  };

  /** 撤銷一筆紀錄：新增反向紀錄，原紀錄保留 */
  OPS['log.reverse'] = function (state, p, ctx) {
    const log = findById(state.logs, p.logId);
    if (!log) fail('NOT_FOUND', '找不到這筆紀錄');
    if (log.type === 'reversal') fail('INVALID_INPUT', '撤銷紀錄不能再撤銷');
    if (reversedIds(state).has(log.id)) fail('ALREADY_REVERSED', '這筆紀錄已經撤銷過了');
    const t = studentTotals(state, log.studentId);
    if (t.balance - log.balanceDelta < 0 || t.honor - log.honorDelta < 0) {
      fail('NEGATIVE_POINTS', '撤銷後分數會變成負數（點數可能已用於兌換），請先撤銷兌換紀錄');
    }
    const rev = pushLog(state, ctx, {
      type: 'reversal',
      classId: log.classId,
      studentId: log.studentId,
      sessionId: log.sessionId,
      reversesId: log.id,
      reason: '撤銷：' + log.reason,
      honorDelta: -log.honorDelta,
      balanceDelta: -log.balanceDelta
    });
    return { logId: rev.id };
  };

  // ----- 禮品 -----

  function giftFields(p, base) {
    const out = {};
    if (!base || 'name' in p) out.name = text(p.name, '禮品名稱', { required: true, max: 40 });
    if (!base || 'cost' in p) out.cost = int(p.cost, '兌換點數', { min: 1, max: 100000 });
    if (!base || 'icon' in p) out.icon = text(p.icon, '圖示', { max: 8 });
    if (!base || 'desc' in p) out.desc = text(p.desc, '說明', { max: 100 });
    return out;
  }

  OPS['gift.create'] = function (state, p, ctx) {
    const gift = Object.assign({ id: ctx.newId('G') }, giftFields(p, null), {
      createdAt: ctx.now(),
      updatedAt: ctx.now(),
      deletedAt: null
    });
    state.gifts.push(gift);
    return { id: gift.id };
  };

  OPS['gift.update'] = function (state, p, ctx) {
    const gift = mustFind(state.gifts, p.id, '禮品');
    Object.assign(gift, giftFields(p.patch || {}, gift));
    touch(gift, ctx);
    return { id: gift.id };
  };

  OPS['gift.delete'] = function (state, p, ctx) {
    const gift = mustFind(state.gifts, p.id, '禮品');
    gift.deletedAt = ctx.now();
    return { id: gift.id };
  };

  OPS['gift.restore'] = function (state, p, ctx) {
    const gift = mustFindDeleted(state.gifts, p.id, '禮品');
    gift.deletedAt = null;
    touch(gift, ctx);
    return { id: gift.id };
  };

  // ----- 設定與年度 -----

  OPS['meta.update'] = function (state, p) {
    if ('templeTitle' in p) state.meta.templeTitle = text(p.templeTitle, '佛堂與系統標題', { required: true, max: 60 });
    if ('yearLabel' in p) state.meta.yearLabel = text(p.yearLabel, '年度名稱', { max: 20 });
    return {};
  };

  /**
   * 跨年度結算：清空流水帳與課次、永久清除回收區，保留名冊、班別、人員、禮品。
   * 執行前應先匯出報表備份。
   */
  OPS['year.reset'] = function (state, p) {
    const yearLabel = text(p.yearLabel, '新年度名稱', { required: true, max: 20 });
    const report = { logs: state.logs.length, sessions: state.sessions.length, purged: 0 };
    ['classes', 'staff', 'students', 'gifts'].forEach(function (key) {
      const before = state[key].length;
      state[key] = active(state[key]);
      report.purged += before - state[key].length;
    });
    state.logs = [];
    state.sessions = [];
    state.meta.yearLabel = yearLabel;
    return report;
  };

  // ---------- 對外介面 ----------

  /**
   * 執行一個操作。成功回傳 { state: 新狀態, result }；失敗丟出 StoreError，原 state 不變。
   */
  function apply(state, op, ctx) {
    if (!op || typeof op.type !== 'string') fail('INVALID_OP', '操作格式錯誤');
    const handler = OPS[op.type];
    if (!handler) fail('INVALID_OP', `不支援的操作：${op.type}`);
    ctx = makeCtx(ctx);
    // 流水帳紀錄建立後不再修改（撤銷是另外新增一筆、跨年度結算是整個清空），
    // 所以只複製陣列、共用舊紀錄物件；其他資料表整份複製。流水帳佔資料的大部分，這樣每次操作快很多。
    const draft = clone(Object.assign({}, state, { logs: [] }));
    draft.logs = state.logs.slice();
    const payload = Object.assign({}, op);
    delete payload.type;
    const result = handler(draft, payload, ctx);
    draft.meta.rev = (draft.meta.rev || 0) + 1;
    draft.meta.updatedAt = ctx.now();
    if (!appendOnly(state, draft)) draft.meta.syncId = ctx.newId('Y');
    return { state: draft, result: result };
  }

  /**
   * 這次操作是否只在流水帳後面新增紀錄、且原有學員的在籍狀態沒變（新增學員不影響）。
   * 是的話，前端只要補上新紀錄就能同步（見 AttendAuth.syncView）；
   * 否則（跨年度結算、刪除或還原學員）換一個 syncId，前端會重新下載整份資料。
   */
  function appendOnly(before, after) {
    const n = before.logs.length;
    if (after.logs.length < n) return false;
    if (n > 0 && after.logs[n - 1].id !== before.logs[n - 1].id) return false;
    const live = {};
    after.students.forEach(function (s) { live[s.id] = !s.deletedAt; });
    return before.students.every(function (s) {
      return s.id in live ? live[s.id] === !s.deletedAt : !!s.deletedAt;
    });
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    STAFF_ROLES: STAFF_ROLES,
    OP_TYPES: Object.keys(OPS),
    StoreError: StoreError,
    emptyState: emptyState,
    makeCtx: makeCtx,
    apply: apply,
    active: active,
    computeTotals: computeTotals,
    studentTotals: studentTotals,
    computeStaffDuty: computeStaffDuty,
    computeStaffDutyByClass: computeStaffDutyByClass,
    computeSessionAttendance: computeSessionAttendance,
    enrolledOn: enrolledOn,
    joinDateOf: joinDateOf,
    rateText: rateText,
    isCheckedIn: isCheckedIn,
    checkinLog: checkinLog,
    isOnLeave: isOnLeave,
    computeStreaks: computeStreaks,
    STREAK_BADGES: STREAK_BADGES,
    streakBadge: streakBadge,
    computeCareList: computeCareList,
    findSession: findSession,
    slotMatches: slotMatches,
    scheduleSlotFor: scheduleSlotFor,
    upcomingDates: upcomingDates,
    addDays: addDays,
    upgrade: upgrade,
    nextStudentId: nextStudentId,
    localIso: localIso
  };
});
