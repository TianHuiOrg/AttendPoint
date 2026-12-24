// 單機版（dist/AttendPoint.html）：從空白開始，透過畫面完成建班、名冊、點名、加減分、兌換、撤銷
const test = require('node:test');
const assert = require('node:assert/strict');
const { SKIP, launch, idle, modal, dialog, toast, tab, confirm, card, cardPoints } = require('./helpers.js');

test('單機版', { skip: SKIP }, async (t) => {
  const env = await launch();
  t.after(() => env.close());
  const page = await env.open('AttendPoint.html');

  await t.test('第一次使用：設定擁有者並登入', async () => {
    await page.locator('#modeBanner', { hasText: '單機版' }).waitFor();
    await page.click('#userBtn');
    const m = await dialog(page);
    await m.locator('form[data-setup]').waitFor();
    await m.locator('[name=name]').fill('堂主');
    await m.locator('[name=pin]').fill('246802');
    await m.locator('[name=pin2]').fill('246802');
    await m.locator('button[type=submit]').click();
    await page.locator('#userBtn', { hasText: '堂主' }).waitFor();
  });

  await t.test('建立班別：小隊、加分項目', async () => {
    await page.click('#view [data-action="new-class"]');
    const m = await dialog(page);
    await m.locator('[name=name]').fill('兒童讀經班');
    await m.locator('[name=idPrefix]').fill('K');
    await m.locator('[data-add="team"]').click();
    await m.locator('[data-list="team"] [data-f="name"]').last().fill('孝順隊');
    await m.locator('[data-add="add"]').click();
    const rule = m.locator('[data-row="add"]').last();
    await rule.locator('[data-f="label"]').fill('背誦經典');
    await rule.locator('[data-f="points"]').fill('5');
    await m.locator('button[type=submit]').click();
    await toast(page, '已儲存「兒童讀經班」');
    await page.locator('#classBar .class-chip', { hasText: '兒童讀經班' }).waitFor();
  });

  await t.test('名冊：新增學員', async () => {
    await tab(page, 'roster');
    for (const name of ['王小明', '李小華']) {
      await page.click('#view .toolbar [data-action="edit-student"]');
      const m = await dialog(page);
      await m.locator('[name=name]').fill(name);
      await m.locator('[name=teamId]').selectOption({ label: '孝順隊' });
      await m.locator('button[type=submit]').click();
      await toast(page, `已新增 ${name}`);
    }
    assert.deepEqual(await page.locator('#view tbody td:nth-child(2)').allTextContents(), ['王小明', '李小華']);
  });

  await t.test('點名：報到加分、計入出席', async () => {
    await tab(page, 'checkin');
    await card(page, '王小明').locator('[data-action="checkin"]').click();
    await toast(page, '王小明 報到成功');
    await idle(page);
    assert.deepEqual(await cardPoints(page, '王小明'), { honor: 10, balance: 10, attend: 1 });
    await card(page, '王小明').locator('button', { hasText: '已報到' }).waitFor();
  });

  await t.test('學員小卡：規則加分與自訂加分', async () => {
    await card(page, '王小明').locator('.name').click();
    const m = await dialog(page);
    await m.locator('.rule-btn', { hasText: '背誦經典' }).click();
    await idle(page);
    await m.locator('[data-custom] [name=points]').fill('3');
    await m.locator('[data-custom] [name=reason]').fill('主動幫忙');
    await m.locator('[data-action="award-custom"][data-sign="1"]').click();
    await idle(page);
    await m.locator('[data-close]').first().click();
    assert.deepEqual(await cardPoints(page, '王小明'), { honor: 18, balance: 18, attend: 1 });
  });

  await t.test('兌換：只扣可用點數，點數不足的學員不能兌換', async () => {
    await tab(page, 'gifts');
    await page.click('#view .section-title [data-action="edit-gift"]');
    let m = await dialog(page);
    await m.locator('[name=name]').fill('文具組');
    await m.locator('[name=cost]').fill('10');
    await m.locator('button[type=submit]').click();
    await toast(page, '已儲存禮品');
    await page.click('#view [data-action="redeem-pick"]');
    m = await dialog(page);
    const poor = m.locator('.list-item', { hasText: '李小華' }).locator('[data-action="redeem"]');
    assert.equal(await poor.isDisabled(), true);
    await m.locator('.list-item', { hasText: '王小明' }).locator('[data-action="redeem"]').click();
    await confirm(page);
    await toast(page, '兌換「文具組」成功');
    await idle(page);
    await m.locator('[data-close]').first().click();
    await tab(page, 'checkin');
    assert.deepEqual(await cardPoints(page, '王小明'), { honor: 18, balance: 8, attend: 1 });
  });

  await t.test('榮譽榜：依榮譽總分排序', async () => {
    await tab(page, 'board');
    const first = page.locator('#view .list-item[data-action="open-student"]').first();
    assert.match(await first.innerText(), /王小明[\s\S]*18/);
  });

  await t.test('撤銷：本堂紀錄撤銷自訂加分', async () => {
    await tab(page, 'checkin');
    await page.locator('#view .list-item', { hasText: '主動幫忙' }).locator('[data-action="undo"]').click();
    await confirm(page);
    await toast(page, '已撤銷「主動幫忙」');
    await idle(page);
    assert.deepEqual(await cardPoints(page, '王小明'), { honor: 15, balance: 5, attend: 1 });
  });

  await t.test('重新開啟網頁：資料保存在瀏覽器', async () => {
    await page.reload();
    await page.waitForFunction(() => window.App && App.s.data.students.length === 2);
    assert.deepEqual(await cardPoints(page, '王小明'), { honor: 15, balance: 5, attend: 1 });
  });

  await t.test('深色模式：手動切換，重新開啟後保持；班別自訂圖示照樣顯示', async () => {
    const mode = () => page.evaluate(() => document.documentElement.getAttribute('data-mode'));
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const light = await bg();
    await page.click('#themeModeBtn');
    assert.equal(await mode(), 'dark');
    // 背景顏色有轉場動畫：等它換好
    await page.waitForFunction((c) => getComputedStyle(document.body).backgroundColor !== c, light);
    assert.equal(await page.locator('#themeModeBtn').getAttribute('title'), '切換為亮色模式');
    await page.reload();
    await page.waitForFunction(() => window.App && App.s.data.students.length === 2);
    assert.equal(await mode(), 'dark', '重新開啟後保持深色');
    await page.click('#themeModeBtn');
    assert.equal(await mode(), 'light');
    // 班別設定的圖示（例如 📚）顯示在班別按鈕上
    const icon = await page.evaluate(() => App.cls().icon);
    if (icon) assert.ok((await page.locator('#classBar .class-chip.active').innerText()).includes(icon));
  });

  await t.test('名字裡的 HTML 只當文字顯示，不會執行', async () => {
    await tab(page, 'roster');
    await page.click('#view .toolbar [data-action="edit-student"]');
    const m = await dialog(page);
    await m.locator('[name=name]').fill('<img src=x onerror=window.__xss=1>');
    await m.locator('button[type=submit]').click();
    await idle(page);
    await page.locator('#view tbody td', { hasText: '<img src=x' }).waitFor();
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.locator('#view img').count(), 0);
  });

  await t.test('服務人員：職務從四個選項中選擇', async () => {
    await tab(page, 'manage');
    await page.click('#view [data-action="manage-section"][data-id="staff"]');
    await page.click('#view .toolbar [data-action="edit-staff"]');
    const m = await dialog(page);
    const options = await m.locator('[name=role] option').allTextContents();
    assert.deepEqual(options, ['（未填）', '點傳師', '主壇務', '副主壇務', '護持壇務']);
    await m.locator('[name=name]').fill('林道長');
    await m.locator('[name=role]').selectOption('主壇務');
    await m.locator('button[type=submit]').click();
    await idle(page);
    // 完全比對：避免「副主壇務」也被當成符合
    await page.locator('#view .list-item', { hasText: '林道長' }).locator('.chip', { hasText: /^主壇務$/ }).waitFor();
    assert.equal(await page.evaluate(() => App.s.data.staff.find((p) => p.name === '林道長').role), '主壇務');
  });

  await t.test('服務人員：舊職務編輯時以「（舊）」保留，改選後才換掉', async () => {
    // 模擬改版前建立、職務不在四個選項內的服務人員（現在的規則不允許新建，直接改瀏覽器裡的資料）
    await page.evaluate(() => App.run({ type: 'staff.create', name: '陳師兄', role: '', classIds: [] }));
    await idle(page);
    await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('attendpoint_v3'));
      data.staff.find((p) => p.name === '陳師兄').role = '小隊輔';
      localStorage.setItem('attendpoint_v3', JSON.stringify(data));
      return App.refresh(true);
    });
    const roleOf = () => page.evaluate(() => App.s.data.staff.find((p) => p.name.indexOf('陳師兄') === 0).role);
    const openEditor = async () => {
      await page.locator('#view .list-item', { hasText: '陳師兄' }).locator('[data-action="edit-staff"]').click();
      return dialog(page);
    };

    // 只改姓名：舊職務保留
    let m = await openEditor();
    assert.deepEqual(await m.locator('[name=role] option').allTextContents(), ['（未填）', '點傳師', '主壇務', '副主壇務', '護持壇務', '小隊輔（舊）']);
    assert.equal(await m.locator('[name=role]').inputValue(), '小隊輔');
    await m.locator('[name=name]').fill('陳師兄甲');
    await m.locator('button[type=submit]').click();
    await idle(page);
    assert.equal(await roleOf(), '小隊輔');

    // 改選新職務：換掉，之後不再出現「（舊）」
    m = await openEditor();
    await m.locator('[name=role]').selectOption('護持壇務');
    await m.locator('button[type=submit]').click();
    await idle(page);
    assert.equal(await roleOf(), '護持壇務');
    m = await openEditor();
    assert.equal(await m.locator('[name=role] option', { hasText: '（舊）' }).count(), 0);
    await m.locator('[data-close]').first().click();
  });

  await t.test('CSV 匯出：開頭像公式的文字前面補單引號，數字不變', async () => {
    const csv = await page.evaluate(() => App.toCsv([['=1+1', '@x', '-遲到', -5, '王小明']]));
    assert.equal(csv, "\ufeff'=1+1,'@x,'-遲到,-5,王小明");
  });

  await t.test('入班日期：之前的課不算應到；改了入班日期就算進去', async () => {
    // 一週前的課次（那時名冊還沒建立）
    const past = await page.evaluate(() => {
      const d = AttendStore.addDays(App.today(), -7);
      App.run({ type: 'session.save', classId: App.s.classId, date: d });
      return { date: d, label: App.dateLabel(d) };
    });
    await idle(page);
    const summary = async () => {
      await tab(page, 'manage');
      await page.click('#view [data-action="manage-section"][data-id="sessions"]');
      return page.locator('#view .list-item', { hasText: past.label }).locator('[data-attendance] summary').innerText();
    };
    assert.match(await summary(), /學員 0 \/ 0/, '學員都是今天才入班');

    // 新增學員時入班日期預設今天
    await tab(page, 'roster');
    await page.click('#view .toolbar [data-action="edit-student"]');
    let m = await dialog(page);
    assert.equal(await m.locator('[name=joinDate]').inputValue(), await page.evaluate(() => App.today()));
    await m.locator('[data-close]').first().click();

    // 李小華的入班日期改成那一天
    await page.locator('#view tbody tr', { hasText: '李小華' }).locator('[data-action="edit-student"]').first().click();
    m = await dialog(page);
    await m.locator('[name=joinDate]').fill(past.date);
    await m.locator('button[type=submit]').click();
    await idle(page);
    assert.match(await summary(), /學員 0 \/ 1（0%）/);
    await tab(page, 'checkin');
  });

  await t.test('批次匯入：可指定新學員的入班日期', async () => {
    await tab(page, 'roster');
    await page.click('#view .toolbar [data-action="import-students"]');
    const m = await modal(page);
    assert.equal(await m.locator('[data-join-date]').inputValue(), await page.evaluate(() => App.today()));
    assert.match(await m.innerText(), /這班第一堂課是 \d{4}-\d{2}-\d{2}/);
    await m.locator('[data-text]').fill('匯入學員甲');
    await m.locator('[data-join-date]').fill('2026-09-01');
    await m.locator('[data-import]').click();
    await toast(page, '匯入完成：新增 1 位');
    await idle(page);
    assert.equal(await page.evaluate(() => AttendStore.joinDateOf(App.s.data.students.find((s) => s.name === '匯入學員甲'))), '2026-09-01');
    await tab(page, 'checkin');
  });

  await t.test('送出中的表單：所有送出按鈕停用，按下的那個顯示處理中，結束後恢復', async () => {
    const state = await page.evaluate(async () => {
      const form = document.createElement('form');
      form.innerHTML = '<button type="submit" id="b1">加分</button><button type="submit" id="b2">扣分</button>';
      document.body.appendChild(form);
      let finish;
      let calls = 0;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        calls++;
        App.busyUntil(new Promise((r) => { finish = r; }));
      });
      const b1 = form.querySelector('#b1');
      const b2 = form.querySelector('#b2');
      b2.click();
      form.requestSubmit(b1); // 按 Enter 等其他方式送出也會被擋下
      const during = [b1.disabled, b2.disabled, b1.textContent, b2.textContent, calls];
      finish();
      await new Promise((r) => setTimeout(r, 0));
      const after = [b1.disabled, b2.disabled, b2.textContent];
      form.remove();
      return { during, after };
    });
    assert.deepEqual(state.during, [true, true, '加分', '⏳ 處理中…', 1]);
    assert.deepEqual(state.after, [false, false, '扣分']);
  });

  await t.test('提示：相同的合併成一則並顯示次數，最多同時 3 則', async () => {
    const texts = () => page.locator('#toastRoot .toast').allInnerTexts();
    await page.evaluate(() => {
      document.querySelector('#toastRoot').innerHTML = '';
      for (let i = 0; i < 5; i++) App.toast('🎉 王小明「回答優良」+3', 'ok');
    });
    assert.deepEqual(await texts(), ['🎉 王小明「回答優良」+3×5']);
    await page.evaluate(() => ['甲', '乙', '丙'].forEach((x) => App.toast(x)));
    assert.deepEqual(await texts(), ['甲', '乙', '丙']);
    await page.evaluate(() => App.toast('甲'));
    assert.deepEqual(await texts(), ['乙', '丙', '甲×2']);
  });

  await t.test('遲到、請假、連續出席徽章與缺席關懷名單', async () => {
    // 直接建立另一個班與前三堂課的紀錄：小恆全到；小缺只來第一堂
    await page.evaluate(async () => {
      const cls = (await App.run({ type: 'class.create', name: '關懷測試班', idPrefix: 'Z', addRules: [{ label: '準時報到', points: 10, isCheckin: true }] })).result;
      const day = (n) => AttendStore.addDays(App.today(), n);
      const id = {};
      for (const name of ['小恆', '小缺']) id[name] = (await App.run({ type: 'student.create', classId: cls.id, name, joinDate: day(-30) })).result.id;
      for (const n of [-21, -14, -7]) await App.run({ type: 'points.checkin', studentId: id['小恆'], date: day(n), late: n === -14 });
      await App.run({ type: 'points.checkin', studentId: id['小缺'], date: day(-21) });
      App.s.classId = cls.id;
      App.s.date = App.today();
      App.s.tab = 'checkin';
      App.s.teamFilter = 'all';
      App.s.statusFilter = 'all';
      App.s.search = '';
      App.render();
    });
    await card(page, '小恆').locator('[data-badge]', { hasText: '恆心' }).waitFor();
    assert.equal(await card(page, '小缺').locator('[data-badge]').count(), 0);
    // 關懷名單
    const care = page.locator('#view [data-action="open-care"]');
    assert.match(await care.innerText(), /缺席關懷\s*1/);
    await care.click();
    const m = await dialog(page);
    assert.match(await m.locator('[data-care]').innerText(), /小缺[\s\S]*連續 2 堂沒來（未請假 2 堂），上次出席/);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await m.locator('[data-action="copy-care"]').click();
    await toast(page, '已複製');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /【關懷測試班】缺席關懷名單[\s\S]*1\. 小缺：連續 2 堂沒來/);
    await m.locator('[data-close]').first().click();
    // 請假：篩選「請假」只剩這一位；接著遲到報到，自動取消請假、沒有加分，也離開關懷名單
    await card(page, '小缺').locator('[data-action="student-leave"]').click();
    await page.click('#view [data-action="status-filter"][data-id="leave"]');
    assert.deepEqual(await page.locator('#studentGrid .name').allTextContents(), ['小缺']);
    await page.click('#view [data-action="status-filter"][data-id="all"]');
    await card(page, '小缺').locator('[data-action="checkin-late"]').click();
    await card(page, '小缺').locator('button', { hasText: '已報到（遲到）' }).waitFor();
    await idle(page);
    assert.deepEqual(await cardPoints(page, '小缺'), { honor: 10, balance: 10, attend: 2 });
    assert.doesNotMatch(await care.innerText(), /\d/);
    // 達到新門檻時恭喜：小恆第 4 堂不會再恭喜
    await card(page, '小恆').locator('[data-action="checkin"]').click();
    await idle(page);
    assert.equal(await page.locator('#toastRoot .toast', { hasText: '徽章' }).count(), 0);
  });

  await t.test('沒有程式錯誤', () => {
    assert.deepEqual(page.errors, []);
  });
});
