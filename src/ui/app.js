/* 應用程式核心：狀態、操作佇列、外框（班別列、課次列、分頁）、登入 */
(function (App) {
  'use strict';

  App.views = {}; // 分頁：{ label, icon, minRole, order, render() }
  App.actions = {}; // data-action 對應的處理函式 (el, event)

  // Inline stroke SVG icon library (offline-safe, zero external CDN)
  const ICONS = {
    mountain: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>',
    mute: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    crown: '<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/>',
    check: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    checkSimple: '<path d="M20 6 9 17l-5-5"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    sprout: '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
    book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>'
  };

  App.ico = function (name, cls) {
    const body = ICONS[name] || '';
    const c = cls ? 'ico ' + cls : 'ico';
    return App.raw('<svg class="' + c + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>');
  };

  // Resolve and apply light/dark appearance mode ('auto' follows OS prefers-color-scheme)
  function isDarkResolved() {
    const mode = App.prefs && App.prefs.themeMode;
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function applyThemeMode() {
    const mode = App.prefs && App.prefs.themeMode;
    if (mode === 'dark' || mode === 'light') document.documentElement.setAttribute('data-mode', mode);
    else document.documentElement.removeAttribute('data-mode');
  }

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) {
      mq.addEventListener('change', function () {
        if (!App.prefs.themeMode || App.prefs.themeMode === 'auto') renderHeader();
      });
    }
  }

  App.s = {
    backend: null,
    user: null,
    data: AttendStore.emptyState(),
    classId: null,
    tab: 'checkin',
    date: null,
    teamFilter: 'all',
    statusFilter: 'all',
    search: '',
    pending: 0,
    backendOutdated: false // 雲端版：後台程式版本與網頁不同
  };

  // ---------- 角色 ----------
  App.role = function () { return AttendAuth.roleOf(App.s.user); };
  App.isStaff = function () { return AttendAuth.atLeast(App.s.user, 'staff'); };
  App.isOwner = function () { return App.role() === 'owner'; };
  App.can = function (op) { return App.isStaff() && AttendAuth.can(App.s.data, op, App.s.user, App.today()); };

  // ---------- 查詢 ----------
  const memo = { data: null, totals: null };
  App.totals = function () {
    if (memo.data !== App.s.data) {
      memo.data = App.s.data;
      memo.totals = AttendStore.computeTotals(App.s.data);
    }
    return memo.totals;
  };
  App.studentTotals = function (id) { return App.totals()[id] || { honor: 0, balance: 0, sessionIds: [] }; };
  // 連續出席與關懷名單要整理全部紀錄：資料沒變就用上次算好的
  const streakMemo = { data: null, day: '', streaks: null };
  App.streak = function (id) {
    if (streakMemo.data !== App.s.data || streakMemo.day !== App.today()) {
      streakMemo.data = App.s.data;
      streakMemo.day = App.today();
      streakMemo.streaks = AttendStore.computeStreaks(App.s.data, streakMemo.day);
    }
    return streakMemo.streaks[id] || { current: 0, best: 0 };
  };
  /** 連續出席徽章（未達 3 堂時不顯示） */
  App.badgeChip = function (id) {
    const best = App.streak(id).best;
    const badge = AttendStore.streakBadge(best);
    return badge ? App.html`<span class="chip chip-gift" data-badge title="最長連續出席 ${best} 堂">${App.ico('award')} ${badge.name}</span>` : '';
  };
  App.classes = function () { return AttendStore.active(App.s.data.classes); };
  App.cls = function () {
    return App.classes().find(function (c) { return c.id === App.s.classId; }) || null;
  };
  App.classById = function (id) { return App.s.data.classes.find(function (c) { return c.id === id; }) || null; };
  App.students = function (classId) {
    return AttendStore.active(App.s.data.students).filter(function (s) { return !classId || s.classId === classId; });
  };
  App.studentById = function (id) { return App.s.data.students.find(function (s) { return s.id === id; }) || null; };
  App.teamName = function (student) {
    const cls = App.classById(student.classId);
    const team = cls && cls.teams.find(function (t) { return t.id === student.teamId; });
    return team ? team.name : '';
  };
  App.session = function () {
    return App.s.classId && App.s.date ? AttendStore.findSession(App.s.data, App.s.classId, App.s.date) : null;
  };
  App.sessionById = function (id) { return App.s.data.sessions.find(function (s) { return s.id === id; }) || null; };
  App.gifts = function () { return AttendStore.active(App.s.data.gifts); };
  App.staffList = function () { return AttendStore.active(App.s.data.staff); };

  /** 榮譽稱號（沿用 v2） */
  App.rank = function (honor) {
    if (honor >= 300) return { title: '智慧小狀元', icon: 'crown', cls: 'chip-gift' };
    if (honor >= 200) return { title: '讀經小舉人', icon: 'award', cls: 'chip-ok' };
    if (honor >= 100) return { title: '勤學小秀才', icon: 'book', cls: 'chip-theme' };
    return { title: '初學小書僮', icon: 'sprout', cls: '' };
  };

  // ---------- 操作佇列 ----------
  // 加減分類的操作先在畫面上立即生效（樂觀更新），再依序送到後端；
  // 後端回應後以後端資料為準，失敗時退回並提示。
  // 會建立新資料（需要後端給的 id）的操作則等後端回應後才更新畫面。
  // 雲端版每次讀寫試算表要好幾秒：送出時把排隊中的操作合併成一次送出（apiApplyBatch）。
  //
  // 離線（雲端版，見 offline.js）：加減分類操作同時存在手機（attendpoint_outbox）。
  // 送不出去、等太久或開啟山上模式時，操作留在手機（deferred），網路恢復後每 30 筆合併上傳；
  // 上傳時被後台擋下的項目記在「上傳被退回」明細，不會默默消失。
  const Off = window.AttendOffline;
  const queue = []; // { op, optimistic, clientId, label, at, userId, userName, deferred, local, resolve, reject }
  let confirmed = null; // 最後一次後端確認的資料
  let sending = false;
  let sendGen = 0; // 等太久而放棄的請求晚回來時不採用
  App.SEND_TIMEOUT_MS = Off.SEND_TIMEOUT_MS;
  App.s.offline = false; // 自動判斷：連不上後台
  App.s.conflicts = [];

  function cloud() { return !!App.s.backend && App.s.backend.mode === 'gas'; }
  function storage() { try { return window.localStorage; } catch (e) { return null; } }

  /** 雲端版：山上模式或連不上後台 */
  App.isOffline = function () { return cloud() && (!!App.prefs.mountain || App.s.offline); };
  App.pendingCount = function () { return queue.filter(function (i) { return i.optimistic; }).length; };

  function localApply(state, op) {
    AttendAuth.authorize(state, op, App.s.user, App.today());
    return AttendStore.apply(state, op, { operatorId: App.s.user && App.s.user.id, operatorName: App.s.user && App.s.user.name });
  }

  function persist() {
    if (!cloud()) return;
    const ok = Off.saveOutbox(storage(), queue.filter(function (i) { return i.optimistic; }));
    if (!ok) App.toast('⚠️ 手機儲存空間不足，尚未上傳的資料無法保存，請盡快連上網路上傳', 'warn');
  }

  /** 把最後一次後台確認的資料存在手機，離線開啟時使用 */
  function saveCache() {
    if (!cloud() || !confirmed) return;
    const b = App.s.backend;
    const ok = Off.saveCache(storage(), {
      state: confirmed,
      view: b.base === confirmed ? b.baseView : null,
      user: App.s.user,
      savedAt: AttendStore.localIso(new Date())
    });
    if (!ok) {
      // 資料太大存不下：清掉舊的那份，空間留給尚未上傳的操作
      Off.saveCache(storage(), null);
      if (!cacheWarned) App.toast('⚠️ 手機瀏覽器空間不足，無法存下完整資料；離線開啟時可能看不到名冊', 'warn');
      cacheWarned = true;
    }
  }
  let cacheWarned = false;

  function replayPending() {
    let state = confirmed || App.s.data;
    queue.forEach(function (item) {
      if (!item.optimistic) return;
      // 只是顯示用：登入逾時（訪客）時也照樣顯示尚未上傳的分數
      try { state = AttendStore.apply(state, item.op, { operatorId: item.userId, operatorName: item.userName }).state; } catch (e) { /* 已不適用的操作略過，後端會回報 */ }
    });
    App.s.data = state;
  }

  function refreshPending() {
    App.s.pending = queue.length;
    replayPending();
    App.render();
  }

  function addConflicts(list) {
    if (!list.length) return;
    App.s.conflicts = App.s.conflicts.concat(list);
    Off.saveConflicts(storage(), App.s.conflicts);
    App.toast('⚠️ 有 ' + list.length + ' 筆上傳被後台退回，請查看明細', 'warn');
  }

  /** 操作改成留在手機：呼叫端照常完成（用本機結果） */
  function defer(item) {
    if (item.deferred) return;
    item.deferred = true;
    item.resolve({ result: item.local, state: App.s.data, offline: true });
  }

  function remove(items) {
    items.forEach(function (item) {
      const i = queue.indexOf(item);
      if (i !== -1) queue.splice(i, 1);
    });
  }

  App.needsNetworkText = function () {
    return '📴 需要網路：' + (App.prefs.mountain ? '山上模式不連線（關閉山上模式後再試）' : '目前離線（按 ↻ 重新連線）') + '，離線時只能點名、請假、加減分與兌換';
  };

  /** 後台有回應：離線狀態解除，開始上傳 */
  App.reconnected = function () {
    if (!App.s.offline) return;
    App.s.offline = false;
    App.render();
    if (App.pendingCount()) {
      App.toast('📶 已恢復連線，開始上傳');
      setTimeout(App.flush, 0);
    }
  };

  App.setOffline = function (on) {
    on = !!on;
    if (App.s.offline === on) return;
    App.s.offline = on;
    if (on && App.pendingCount()) App.toast('📴 網路不穩，已改為離線暫存，恢復連線後會自動上傳', 'warn');
    App.render();
  };

  function pump() {
    if (sending || queue.length === 0) return;
    if (cloud() && (App.isOffline() || !App.s.user)) {
      // 不能連線：需要後台的操作直接退回；加減分類留在手機
      const blocked = queue.filter(function (i) { return !i.optimistic; });
      queue.forEach(function (i) { if (i.optimistic) defer(i); });
      if (blocked.length) {
        remove(blocked);
        const err = new App.BackendError('OFFLINE', App.s.user ? '需要網路：目前離線，請連上網路後再試' : '請先登入壇務帳號');
        blocked.forEach(function (i) { i.reject(err); });
        App.handleError(err);
      }
      refreshPending();
      return;
    }
    sending = true;
    const gen = ++sendGen;
    // 後台版本較舊時沒有合併送出，改回一次一個
    const canBatch = App.s.backend.applyBatch && !App.s.backendOutdated;
    const items = queue.slice(0, canBatch ? Off.BATCH_MAX : 1);
    const ops = items.map(function (item) {
      return cloud() && item.clientId ? Object.assign({}, item.op, { clientId: item.clientId }) : item.op;
    });
    function finish() {
      sending = false;
      App.s.pending = queue.length;
      if (queue.length === 0 && confirmed) App.s.data = confirmed;
      else replayPending();
      App.render();
    }
    function guard(fn) {
      return function (v) { if (gen === sendGen) fn(v); };
    }
    function failAll(err) {
      sendGen++;
      if (cloud() && (Off.isNetworkError(err) || err.code === 'SESSION_EXPIRED')) {
        // 送不出去、等太久、登入逾時：加減分類留在手機，之後再傳
        const kept = items.filter(function (i) { return i.optimistic; });
        const dropped = items.filter(function (i) { return !i.optimistic; });
        remove(dropped);
        kept.forEach(defer);
        persist();
        if (err.code === 'SESSION_EXPIRED') {
          App.s.backend.setToken(null);
          App.toast('⚠️ 登入已逾時，請重新登入' + (App.pendingCount() ? '；尚未上傳的 ' + App.pendingCount() + ' 筆會保留，登入後自動上傳' : ''), 'warn');
          App.setUser(null);
          finish();
          dropped.forEach(function (i) { i.reject(err); });
          App.refresh(true);
          return;
        }
        App.s.offline = true;
        finish();
        dropped.forEach(function (i) { i.reject(err); });
        App.toast(kept.length ? '📴 網路不穩，已改為離線暫存，恢復連線後會自動上傳' : '⚠️ ' + err.message, 'warn');
        return;
      }
      // 其他錯誤：剛做的操作退回；之前留在手機的保留，之後再試
      const rejected = items.filter(function (i) { return !i.deferred; });
      remove(rejected);
      persist();
      finish();
      rejected.forEach(function (item) { item.reject(err); });
      App.handleError(err);
      if (rejected.length) pump();
    }
    function accepted(res, results) {
      confirmed = res.state;
      App.s.offline = false;
      remove(items);
      persist();
      saveCache();
      finish();
      const conflicts = [];
      results.forEach(function (r, i) {
        const item = items[i];
        if (r.ok) {
          item.resolve({ result: r.result, backup: r.backup, state: res.state });
        } else {
          item.reject(r);
          if (item.deferred) conflicts.push(Off.conflictOf(item, r, AttendStore.localIso(new Date())));
          else App.handleError(r);
        }
      });
      addConflicts(conflicts);
      pump();
    }
    let call;
    if (items.length === 1) {
      call = App.s.backend.apply(ops[0]).then(function (res) {
        return { res: res, results: [{ ok: true, result: res.result, backup: res.backup }] };
      }, function (err) {
        // 單筆被後台擋下（例如已經點過名）：與合併送出時相同處理
        if (err && err.code && !Off.isNetworkError(err) && ['SESSION_EXPIRED', 'SERVER_ERROR', 'BUSY', 'BAD_RESPONSE', 'NOT_CONFIGURED'].indexOf(err.code) === -1 && confirmed) {
          return { res: { state: App.s.backend.base || confirmed }, results: [{ ok: false, code: err.code, message: err.message }] };
        }
        throw err;
      });
    } else {
      call = App.s.backend.applyBatch(ops).then(function (res) { return { res: res, results: res.results }; });
    }
    // 等太久就改成離線暫存：只限可以安全重送的加減分類操作（帶 clientId，後台不會重複執行）；
    // 新增學員等其他操作照舊等後台回應，避免以為失敗又按一次而新增兩筆
    if (cloud() && items.every(function (i) { return i.optimistic; })) {
      call = Off.withTimeout(call, App.SEND_TIMEOUT_MS, function () {
        return new App.BackendError('TIMEOUT', '後台等太久沒有回應');
      });
    }
    call.then(guard(function (r) { accepted(r.res, r.results); }), guard(failAll));
  }

  /**
   * 執行資料操作。成功時 Promise 帶著後端結果 { result, state } 完成。
   * 失敗時已經顯示提示，Promise 不會完成也不會 reject，呼叫端只要寫成功後要做的事。
   * 回傳的 Promise 有 accepted 屬性：true 表示已通過本機檢查（加減分類操作已經顯示在畫面上）。
   * 離線時加減分類操作存在手機，Promise 以本機結果完成（offline: true）；其他操作提示「需要網路」。
   */
  function never() { return new Promise(function () {}); }
  function stalled() {
    const p = never();
    p.accepted = false;
    return p;
  }

  App.run = function (op) {
    const optimistic = Off.isOptimistic(op);
    if (!optimistic && App.isOffline()) {
      App.busyUntil(Promise.resolve()); // 從表單送出時不要讓按鈕一直停用
      App.toast(App.needsNetworkText(), 'warn');
      return stalled();
    }
    let local = null;
    if (optimistic) {
      try {
        const r = localApply(App.s.data, op);
        App.s.data = r.state;
        local = r.result;
      } catch (e) {
        App.handleError(e);
        return stalled();
      }
    }
    let settle;
    const settled = new Promise(function (r) { settle = r; });
    let item;
    const p = new Promise(function (resolve, reject) {
      item = {
        op: op,
        optimistic: optimistic,
        local: local,
        resolve: function (v) { resolve(v); settle(); },
        reject: function (e) { reject(e); settle(); }
      };
    }).then(null, never);
    if (optimistic && cloud()) {
      Object.assign(item, {
        clientId: Off.newClientId(),
        label: Off.describeOp(App.s.data, op),
        at: AttendStore.localIso(new Date()),
        userId: App.s.user && App.s.user.id,
        userName: App.s.user && App.s.user.name
      });
    }
    queue.push(item);
    persist();
    App.busyUntil(settled); // 從表單送出時，按鈕停用到後台回應
    p.accepted = true;
    App.s.pending = queue.length;
    App.render();
    pump();
    return p;
  };

  /** 有操作正在送出或等著送出（留在手機的不算） */
  App.isBusy = function () {
    return sending || queue.some(function (i) { return !i.deferred; });
  };

  /** 立即上傳留在手機的操作（網路恢復、按「立即上傳」、重新登入後） */
  App.flush = function () {
    pump();
  };

  // 還有操作沒上傳時，關閉或重新整理網頁要先提醒（雲端版存在手機，下次開啟會再上傳）
  window.addEventListener('beforeunload', function (e) {
    if (!queue.length) return;
    e.preventDefault();
    e.returnValue = '還有資料尚未上傳';
  });

  /** 以後端資料為準重設畫面資料（初始化、重新整理、匯入後使用）；留在手機的操作照樣顯示 */
  App.loadData = function (state) {
    confirmed = state;
    App.s.data = state;
    if (queue.length) replayPending();
    saveCache();
  };

  /**
   * 雲端版開啟時：先用手機上的資料與未上傳佇列顯示畫面（不必等後台，離線也能用）。
   * 回傳有沒有手機上的資料。
   */
  App.restoreOffline = function () {
    if (!cloud()) return false;
    const st = storage();
    App.s.conflicts = Off.loadConflicts(st);
    Off.loadOutbox(st).forEach(function (entry) {
      queue.push(Object.assign(entry, { optimistic: true, deferred: true, resolve: function () {}, reject: function () {} }));
    });
    const cache = Off.loadCache(st);
    App.s.pending = queue.length;
    if (!cache) {
      if (queue.length) replayPending();
      return false;
    }
    App.s.backend.restore(cache.state, cache.view);
    confirmed = cache.state;
    App.s.data = cache.state;
    let token = null;
    try { token = st.getItem('attendpoint_token'); } catch (e) {}
    App.s.user = token ? cache.user || null : null;
    App.s.cachedAt = cache.savedAt || '';
    replayPending();
    return true;
  };

  App.handleError = function (err) {
    const msg = (err && err.message) || '發生錯誤';
    App.toast('⚠️ ' + msg, 'warn');
    if (err && err.code === 'SESSION_EXPIRED') {
      App.setUser(null);
      App.refresh();
    }
  };

  /** 從後端重新讀取（山上模式不連線；連上後台就自動上傳留在手機的操作） */
  App.refresh = function (silent) {
    if (cloud() && App.prefs.mountain) {
      if (!silent) App.toast('⛰️ 山上模式不連線；要更新資料請先關閉山上模式');
      return Promise.resolve();
    }
    if (App.isBusy()) return Promise.resolve();
    // 等太久還沒回來：先標示離線（回來了再恢復）
    const slow = cloud() ? setTimeout(function () { App.setOffline(true); }, App.SEND_TIMEOUT_MS) : null;
    return App.s.backend.getState().then(function (res) {
      clearTimeout(slow);
      App.reconnected();
      if (App.isBusy() || res.stale) return;
      if (res.sessionExpired) {
        App.setUser(null);
        App.toast('登入已逾時，請重新登入' + (App.pendingCount() ? '；尚未上傳的 ' + App.pendingCount() + ' 筆會保留，登入後自動上傳' : ''), 'warn');
      } else if ('user' in res) {
        App.s.user = res.user;
      }
      App.loadData(res.state);
      App.render();
      if (!silent) App.toast('已更新為最新資料');
      App.flush();
    }, function (err) {
      clearTimeout(slow);
      if (cloud() && Off.isNetworkError(err)) {
        App.setOffline(true);
        if (!silent) App.toast('📴 連不上後台，先顯示手機上的資料' + (App.s.cachedAt ? '（' + App.s.cachedAt.replace('T', ' ').slice(5, 16) + '）' : ''), 'warn');
        return;
      }
      if (!silent) App.handleError(err);
    });
  };

  App.setUser = function (user) {
    App.s.user = user;
    const view = App.views[App.s.tab];
    if (view && !AttendAuth.atLeast(user, view.minRole || 'viewer')) App.s.tab = 'checkin';
  };

  // ---------- LOGO ----------
  // LOGO 不放在程式碼裡：由擁有者上傳存在後台，這台裝置記住上次的 LOGO，開啟時先顯示
  const LOGO_CACHE = 'attendpoint_logo';
  let defaultFavicon = null;

  App.showLogo = function (logo) {
    const img = App.$('#brandLogo');
    const favicon = App.$('#favicon');
    if (defaultFavicon === null) defaultFavicon = favicon.getAttribute('href');
    img.hidden = !logo;
    App.$('#brandMark').hidden = !!logo;
    if (logo) img.src = logo;
    else img.removeAttribute('src');
    favicon.setAttribute('href', logo || defaultFavicon);
    // 加到手機主畫面時使用的圖示
    let touch = App.$('link[rel="apple-touch-icon"]');
    if (logo && !touch) {
      touch = document.createElement('link');
      touch.rel = 'apple-touch-icon';
      document.head.appendChild(touch);
    }
    if (touch) {
      if (logo) touch.href = logo;
      else touch.remove();
    }
    try {
      if (logo) localStorage.setItem(LOGO_CACHE, logo);
      else localStorage.removeItem(LOGO_CACHE);
    } catch (e) { /* 無法記住也沒關係，下次再向後台讀取 */ }
  };

  /** 開啟時：先顯示記住的 LOGO，再向後台確認有沒有更新 */
  App.loadLogo = function () {
    let cached = '';
    try { cached = localStorage.getItem(LOGO_CACHE) || ''; } catch (e) {}
    App.showLogo(cached);
    return App.s.backend.getLogo().then(function (logo) {
      if (logo !== cached) App.showLogo(logo);
    }, function () { /* 讀不到就維持原樣 */ });
  };

  /** 把使用者選的圖片縮成 180×180 的方形 PNG（白底、完整顯示不裁切） */
  App.resizeLogo = function (file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, size, size);
        const scale = (size * 0.92) / Math.max(img.width, img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new App.BackendError('INVALID_INPUT', '無法讀取這個圖片檔'));
      };
      img.src = url;
    });
  };

  // ---------- 外框 ----------

  function renderHeader() {
    applyThemeMode();
    const meta = App.s.data.meta || {};
    App.$('#templeTitle').textContent = meta.templeTitle || '佛堂點名加分系統';
    document.title = meta.templeTitle || '佛堂點名加分系統';
    const year = App.$('#yearLabel');
    year.textContent = meta.yearLabel || '';
    year.hidden = !meta.yearLabel;
    App.setHtml('#soundBtn', App.ico(App.prefs.sound ? 'volume' : 'mute'));
    const themeBtn = App.$('#themeModeBtn');
    if (themeBtn) {
      const dark = isDarkResolved();
      App.setHtml(themeBtn, App.ico(dark ? 'sun' : 'moon'));
      themeBtn.title = dark ? '切換為亮色模式' : '切換為深色模式';
    }
    const u = App.s.user;
    const userBtn = App.$('#userBtn');
    userBtn.classList.toggle('logged-in', !!u);
    App.setHtml(userBtn, u
      ? App.html`${App.ico(u.role === 'owner' ? 'crown' : 'user')} ${u.name}<span class="label-long">・${u.roleLabel}</span>`
      : App.html`${App.ico('lock')} <span class="label-long">壇務</span>登入`);
    const banner = [];
    if (!u) banner.push('訪客模式：只能查看，學員名字已遮蔽。服務人員請點右上角登入');
    if (App.s.backend.mode === 'local') banner.push('單機版：資料只存在這台電腦的瀏覽器');
    if (App.s.backendOutdated) banner.unshift('後台程式需要更新：請擁有者依部署說明更新 Apps Script（npm run build → clasp push → 發布新版本）');
    App.$('#modeBanner').textContent = banner.join('　');
    App.$('#syncStatus').textContent = App.isBusy() ? '同步中（' + queue.filter(function (i) { return !i.deferred; }).length + '）…' : '';
    const mountain = App.$('#mountainBtn');
    mountain.hidden = !cloud();
    mountain.setAttribute('aria-pressed', App.prefs.mountain ? 'true' : 'false');
    renderNetBar();
  }

  function renderNetBar() {
    if (!cloud()) return App.setHtml('#netBar', '');
    const st = Off.statusBar({
      mountain: !!App.prefs.mountain,
      offline: App.s.offline,
      pending: App.pendingCount(),
      loggedIn: !!App.s.user,
      sending: sending
    });
    const rows = [];
    if (st) {
      rows.push(App.html`<div class="net-row net-${st.tone}" data-net="${st.tone}"><span>${st.text}</span>${
        st.button === 'flush' ? App.html`<button type="button" class="btn btn-sm" data-action="flush-outbox">立即上傳</button>`
        : st.button === 'login' ? App.html`<button type="button" class="btn btn-sm" data-action="open-login">重新登入</button>` : ''}</div>`);
    }
    if (App.s.conflicts.length) {
      rows.push(App.html`<div class="net-row net-warn" data-net="conflicts"><span>⚠️ 有 ${App.s.conflicts.length} 筆上傳被後台退回</span><button type="button" class="btn btn-sm" data-action="show-conflicts">查看明細</button></div>`);
    }
    App.setHtml('#netBar', rows);
  }

  /** 離線時把需要網路的按鈕標成停用的樣子（按下去會提示「需要網路」） */
  App.markNetwork = function (root) {
    const off = App.isOffline();
    App.$$('[data-action]', root || document).forEach(function (el) {
      const need = off && !Off.allowedOffline(el.dataset.action);
      el.classList.toggle('needs-net', need);
      if (need) el.setAttribute('title', '需要網路');
      else if (el.getAttribute('title') === '需要網路') el.removeAttribute('title');
    });
  };

  function openConflicts() {
    App.modal({
      title: '上傳被退回的項目',
      render: function () {
        const list = App.s.conflicts.slice().reverse();
        return App.html`
          <p class="muted" style="margin:0">這些操作在離線時存在手機，上傳時被後台擋下（例如另一台已經點過名、點數不足），沒有記入資料。請確認後視需要重新操作。</p>
          <div class="card list conflict-list">
            ${list.length ? list.map(function (c) {
              return App.html`<div class="list-item"><b>${c.label}</b><span class="minus">${c.message}</span><span class="faint">操作時間 ${String(c.at).replace('T', ' ').slice(5, 16)}・退回時間 ${String(c.rejectedAt).replace('T', ' ').slice(5, 16)}</span></div>`;
            }) : App.html`<div class="empty">沒有被退回的項目</div>`}
          </div>`;
      },
      foot: App.html`<button type="button" class="btn" data-close>關閉</button><button type="button" class="btn btn-primary" data-action="clear-conflicts">已確認，清除明細</button>`
    });
  }

  function renderClassBar() {
    const classes = App.classes();
    App.setHtml('#classBar', classes.map(function (c) {
      const count = App.students(c.id).length;
      return App.html`
        <button type="button" class="class-chip ${c.id === App.s.classId ? 'active' : ''}" data-action="switch-class" data-id="${c.id}" data-theme="${c.themeColor}">
          <span>${c.icon ? c.icon + ' ' : ''}${c.name}</span>
          <small>${count}</small>
        </button>`;
    }));
  }

  function renderSessionBar() {
    const cls = App.cls();
    const bar = App.$('#sessionBar');
    bar.hidden = !cls;
    if (!cls) return;
    const session = App.session();
    const regular = cls.schedule && cls.schedule.length ? App.scheduleText(cls) : '';
    const next = AttendStore.upcomingDates(cls, App.today(), 1)[0];
    const offDay = !session && regular && !AttendStore.scheduleSlotFor(cls, App.s.date);
    App.setHtml(bar, App.html`
      <div class="session-top">
        <div class="session-date-group">
          <label class="faint" for="dateInput">${App.ico('calendar')} 上課日期</label>
          <input id="dateInput" class="input" type="date" value="${App.s.date}" data-change="set-date" />
        </div>
        ${App.isStaff() ? App.html`<button type="button" class="btn btn-sm" data-action="edit-session">${App.ico('edit')} ${session ? '編輯課次' : '建立課次'}</button>` : ''}
      </div>
      <div class="session-info">
        ${session
          ? App.html`<b>${App.dateLabel(session.date)}</b> ${App.timeRange(session)} ${session.topic ? App.html`・${session.topic}` : ''}`
          : App.html`<span class="faint">${offDay ? '這天不是常態上課日；' : '這天還沒有課次，'}點名時會自動建立</span>`}
        ${regular ? App.html`<div class="faint">常態：${regular}${next ? App.html`・下次上課 ${App.dateLabel(next)}` : ''}</div>` : ''}
      </div>`);
  }

  function renderTabs() {
    const tabs = Object.keys(App.views)
      .map(function (k) { return Object.assign({ key: k }, App.views[k]); })
      .filter(function (v) { return AttendAuth.atLeast(App.s.user, v.minRole || 'viewer'); })
      .sort(function (a, b) { return a.order - b.order; });
    App.setHtml('#tabBar', tabs.map(function (t) {
      const label = typeof t.label === 'function' ? t.label() : t.label;
      return App.html`<button type="button" class="tab ${t.key === App.s.tab ? 'active' : ''}" data-action="switch-tab" data-tab="${t.key}">${t.icon} ${label}</button>`;
    }));
  }

  function renderEmpty() {
    App.setHtml('#view', App.html`
      <div class="card empty">
        <span class="big">${App.ico('book', 'ico-lg')}</span>
        <p>目前還沒有任何班別。</p>
        ${App.isStaff()
          ? App.html`<div class="btn-row" style="justify-content:center">
              <button type="button" class="btn btn-primary" data-action="new-class">${App.ico('plus')} 建立第一個班別</button>
              ${App.isOwner() && App.s.backend.mode === 'local' ? App.html`<button type="button" class="btn" data-action="load-sample">載入範例資料</button>` : ''}
            </div>`
          : App.html`<p class="faint">請服務人員登入後建立班別。</p>`}
      </div>`);
  }

  App.render = function () {
    const classes = App.classes();
    if (!classes.some(function (c) { return c.id === App.s.classId; })) {
      App.s.classId = classes.length ? classes[0].id : null;
    }
    const cls = App.cls();
    document.body.setAttribute('data-theme', cls ? cls.themeColor : 'amber');
    renderHeader();
    renderClassBar();
    renderSessionBar();
    renderTabs();
    const view = App.views[App.s.tab];
    const needsClass = !view || view.needsClass !== false;
    if (!cls && needsClass) renderEmpty();
    else App.setHtml('#view', view.render());
    App.refreshModals();
    App.markNetwork();
  };

  // ---------- 事件委派 ----------
  // <button data-action="名稱"> 點擊時呼叫 App.actions[名稱](el, event)
  // <input data-change="名稱"> 變更時呼叫 App.actions[名稱](el, event)
  // <input data-input="名稱"> 輸入時呼叫 App.actions[名稱](el, event)
  function dispatch(attr) {
    return function (e) {
      const el = e.target.closest('[' + attr + ']');
      if (!el || el.disabled) return;
      const name = el.getAttribute(attr);
      const fn = App.actions[name];
      if (fn && attr === 'data-action' && App.isOffline() && !Off.allowedOffline(name)) {
        e.preventDefault();
        App.toast(App.needsNetworkText(), 'warn');
        return;
      }
      if (fn) {
        if (attr === 'data-action') e.preventDefault();
        fn(el, e);
      }
    };
  }
  document.addEventListener('click', dispatch('data-action'));
  document.addEventListener('change', dispatch('data-change'));
  document.addEventListener('input', dispatch('data-input'));

  Object.assign(App.actions, {
    'switch-class': function (el) {
      App.s.classId = el.dataset.id;
      App.s.teamFilter = 'all';
      App.render();
    },
    'switch-tab': function (el) {
      App.s.tab = el.dataset.tab;
      App.render();
    },
    'set-date': function (el) {
      if (!el.value) return;
      App.s.date = el.value;
      App.render();
    },
    'toggle-theme': function () {
      const next = isDarkResolved() ? 'light' : 'dark';
      App.prefs.themeMode = next;
      App.savePrefs();
      renderHeader();
      App.toast(next === 'dark' ? '已切換為深色模式' : '已切換為亮色模式');
    },
    'toggle-sound': function () {
      App.prefs.sound = !App.prefs.sound;
      App.savePrefs();
      App.render();
      App.toast(App.prefs.sound ? '音效開啟' : '已靜音');
    },
    refresh: function () { App.refresh(); },
    'toggle-mountain': function () {
      App.prefs.mountain = !App.prefs.mountain;
      App.savePrefs();
      App.render();
      if (App.prefs.mountain) {
        App.toast('⛰️ 山上模式：不連線，點名加分先存在手機');
      } else {
        App.toast('📶 已關閉山上模式，連線中…');
        App.refresh(true);
      }
    },
    'flush-outbox': function () {
      if (App.prefs.mountain) return App.toast('⛰️ 山上模式不連線；要上傳請先關閉山上模式');
      if (App.s.offline) return App.refresh(false);
      App.flush();
    },
    'show-conflicts': function () { openConflicts(); },
    'clear-conflicts': function () {
      App.s.conflicts = [];
      Off.saveConflicts(storage(), []);
      App.closeTopModal();
      App.render();
    },
    'open-login': function () {
      if (App.s.user) openUserMenu();
      else openLogin();
    }
  });

  // ---------- 登入 ----------

  // 帳號清單要向後台讀取（雲端版要一兩秒）：讀取中不重複開啟；讀過一次後先用上次的清單立即開啟，背景再更新
  let loginLoading = false;
  let loginCache = null;

  function userOptions(users, selected) {
    return users.map(function (u) {
      return App.html`<option value="${u.id}" ${u.id === selected ? 'selected' : ''}>${u.name}（${u.roleLabel}）</option>`;
    });
  }

  function openLogin() {
    if (App.s.backend.mode === 'gas' && App.prefs.mountain) return App.toast('⛰️ 山上模式不連線；要登入請先關閉山上模式', 'warn');
    if (loginCache) {
      showLogin(loginCache);
      // 背景讀最新的帳號清單（例如剛新增的帳號），對話框還開著就更新選單
      App.s.backend.loginOptions().then(function (opts) {
        loginCache = opts;
        const select = document.querySelector('#loginUser');
        if (select && opts.users) App.setHtml(select, userOptions(opts.users, select.value));
      }, function () {});
      return;
    }
    if (loginLoading) return;
    loginLoading = true;
    App.toast('⏳ 讀取帳號清單…');
    App.s.backend.loginOptions().then(function (opts) {
      loginLoading = false;
      if (!opts.needsOwnerSetup) loginCache = opts;
      showLogin(opts);
    }, function (err) {
      loginLoading = false;
      App.handleError(err);
    });
  }

  function showLogin(opts) {
    if (opts.needsOwnerSetup) return openOwnerSetup();
    App.modal({
      title: '壇務登入',
      body: App.html`
        <form class="stack" data-login>
          <div class="field">
            <label for="loginUser">帳號</label>
            <select id="loginUser" class="select" name="userId">
              ${userOptions(opts.users)}
            </select>
          </div>
          <div class="field">
            <label for="loginPin">PIN 碼</label>
            <input id="loginPin" class="input" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" autofocus />
          </div>
          <button type="submit" class="btn btn-primary btn-block">登入</button>
        </form>`,
      onMount: function (el, close) {
        const pin = el.querySelector('[name=pin]');
        App.onSubmit(el.querySelector('form'), '⏳ 登入中…', function (f) {
          return App.s.backend.login(f.userId, f.pin).then(function (user) {
            close();
            App.setUser(user);
            App.toast(`🙏 ${user.name}，歡迎登入（${user.roleLabel}）`, 'ok');
            App.refresh(true);
          }, function (err) {
            // PIN 錯了：清空讓使用者重新輸入
            pin.value = '';
            pin.focus();
            App.handleError(err);
          });
        });
      }
    });
  }

  function openOwnerSetup() {
    App.modal({
      title: '首次使用：設定擁有者',
      body: App.html`
        <p class="muted" style="margin:0">這是單機版第一次使用。請設定擁有者名稱與 PIN 碼，之後可以在「擁有者」分頁建立壇務帳號。</p>
        <form class="stack" data-setup>
          <div class="field"><label>擁有者名稱</label><input class="input" name="name" value="擁有者" maxlength="20" /></div>
          <div class="field"><label>PIN 碼（6–8 位數字）</label><input class="input" name="pin" type="password" inputmode="numeric" maxlength="8" autofocus /></div>
          <div class="field"><label>再輸入一次</label><input class="input" name="pin2" type="password" inputmode="numeric" maxlength="8" /></div>
          <button type="submit" class="btn btn-primary btn-block">完成設定並登入</button>
        </form>`,
      onMount: function (el, close) {
        App.onSubmit(el.querySelector('form'), '⏳ 設定中…', function (f) {
          if (f.pin !== f.pin2) return App.toast('⚠️ 兩次輸入的 PIN 不一樣', 'warn');
          return App.s.backend.setupOwner(f.name, f.pin).then(function (user) {
            close();
            App.setUser(user);
            App.toast('👑 設定完成，已登入為擁有者', 'ok');
            App.refresh(true);
          }, App.handleError);
        });
      }
    });
  }

  function openUserMenu() {
    const u = App.s.user;
    App.modal({
      title: u.name + '（' + u.roleLabel + '）',
      body: App.html`
        <div class="stack">
          ${u.builtin && App.s.backend.mode === 'gas'
            ? App.html`<p class="faint" style="margin:0">擁有者主帳號的 PIN 請在 Apps Script 的「指令碼屬性」OWNER_PIN 修改。</p>`
            : App.html`<button type="button" class="btn" data-action="change-my-pin">🔑 修改我的 PIN</button>`}
          <button type="button" class="btn btn-danger" data-action="logout">登出</button>
        </div>`
    });
  }

  App.actions.logout = function () {
    App.closeTopModal();
    const n = App.pendingCount();
    if (n) {
      App.confirm(`還有 ${n} 筆尚未上傳。\n登出後資料仍保留在這支手機，要重新登入才會上傳。確定要登出嗎？`, { okLabel: '登出' }).then(function (yes) {
        if (yes) logout();
      });
      return;
    }
    logout();
  };

  function logout() {
    // 先在畫面與記憶體遮蔽名字，不必等後台回應（網路慢或斷線時也不會留著完整名冊）
    App.setUser(null);
    App.loadData(AttendAuth.viewFor(confirmed || App.s.data, null));
    App.render();
    App.s.backend.logout().then(function () {
      App.toast('已登出，回到訪客模式');
      App.refresh(true);
    });
  }

  App.actions['change-my-pin'] = function () {
    App.closeTopModal();
    App.modal({
      title: '修改我的 PIN',
      body: App.html`
        <form class="stack">
          <div class="field"><label>目前的 PIN</label><input class="input" name="oldPin" type="password" inputmode="numeric" maxlength="8" autofocus /></div>
          <div class="field"><label>新的 PIN（6–8 位數字）</label><input class="input" name="newPin" type="password" inputmode="numeric" maxlength="8" /></div>
          <div class="field"><label>再輸入一次</label><input class="input" name="newPin2" type="password" inputmode="numeric" maxlength="8" /></div>
          <button type="submit" class="btn btn-primary btn-block">儲存</button>
        </form>`,
      onMount: function (el, close) {
        App.onSubmit(el.querySelector('form'), '⏳ 儲存中…', function (f) {
          if (f.newPin !== f.newPin2) return App.toast('⚠️ 兩次輸入的新 PIN 不一樣', 'warn');
          return App.s.backend.userOp({ type: 'self.changePin', oldPin: f.oldPin, newPin: f.newPin }).then(function () {
            close();
            App.toast('🔑 PIN 已更新', 'ok');
          }, App.handleError);
        });
      }
    });
  };
})(window.App = window.App || {});
