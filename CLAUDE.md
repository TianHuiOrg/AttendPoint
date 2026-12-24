# AttendPoint 開發說明（給 Claude）

佛堂點名加分系統。使用者以繁體中文溝通，commit 訊息、介面文字、文件都用繁體中文。

## 工作規則

- **每個階段獨立 commit**，階段太大就拆成多次 commit；訊息開頭標註「階段 N-x：」，完成後 push 到 `main`。
- 修改資料規則一定要補測試，`npm test` 全部通過才 commit。
- 介面改完要跑 `npm run e2e`（瀏覽器自動化測試，單機版＋模擬雲端版），新功能要補對應的 e2e 步驟；必要時再用瀏覽器實際操作驗證（`npm run gas-sim` 可模擬雲端版）。
- 不要把真實學員資料、PIN、`.clasp.json`，以及佛堂 LOGO 等組織圖檔放進 repo（repo 是公開的）；範例名字一律用假資料。LOGO 由擁有者從網頁上傳，存在後台 `_logo` 工作表。
- 網頁推到 `main` 會自動發布；有設定 Secret（`CLASPRC_JSON`、`GAS_SCRIPT_ID`、`GAS_DEPLOYMENT_ID`）時，後台也由 `scripts/deploy-gas.js` 自動更新（只在版本指紋改變時建立新版本）。改到後台檔案（`store.js`、`auth.js`、`migrate-v2.js`、`Code.js`）時，回報中要說明後台會自動更新，並請使用者確認 Actions 的「更新後台」步驟成功；還沒設定 Secret 時則提醒手動更新 Apps Script（見 `docs/deploy-gas.md` 第 6 節）。

## 架構

| 路徑 | 說明 |
|---|---|
| `src/store.js` | 資料層：所有修改經 `apply(state, op)`，積分由流水帳計算，刪除為軟刪除（前後端共用） |
| `src/auth.js` | 三級權限：訪客／壇務（不能刪除）／擁有者（前後端共用） |
| `src/migrate-v2.js` | v2 資料移轉、`loadAny()` |
| `src/Code.js` | Google Apps Script 後台：`doPost` 接收網頁 fetch 的 API 呼叫 |
| `src/config.js` | 雲端版設定（後台網址 `GAS_URL`） |
| `.github/workflows/pages.yml` | 推送到 `main` 時測試、建置、自動更新後台（`scripts/deploy-gas.js`），並發布網頁到 GitHub Pages |
| `src/ui/` | 網頁介面（原生 JS，`App.html` 樣板自動跳脫） |
| `src/ui/offline.js` | 離線規則（本機佇列、快取、衝突明細；Node 可測試），佇列流程在 `app.js` |
| `src/ui/sw.js` | Service Worker 範本（建置時寫入版本指紋，產生 `dist/web/sw.js`） |
| `scripts/build.js` | 產生 `dist/AttendPoint.html`（單機版）、`dist/web/`（GitHub Pages）與 `dist/gas/`（後台，含版本指紋） |
| `docs/` | 資料結構、權限、部署說明 |

需要 Node.js 18 以上（`npm test` 需要 22 以上），不需安裝套件。

## 目前進度

- 階段 0–3 完成（資料層、權限、GAS 後端、網頁介面），另含調整 3-7 小隊選填、3-8 彈性常態上課時間。
- 階段 4-1 壓力測試（`npm run stress`，見 `docs/stress-test.md`）、4-2 雲端只傳變動（`meta.syncId`、`AttendAuth.syncView`）、4-3 寫入安全（`_data`／`_data_2` 輪流寫入，`DATA_SHEET` 屬性切換）、4-4 備份清理（保留最新 `BACKUP_KEEP` 份，跨年度結算備份不刪）、4-5 瀏覽器自動化測試（`tests/e2e/`，`npm run e2e`）完成。
- 階段 5-1 部署文件補充：部署帳號的選擇、先用個人帳號試行一個班再轉移到公用帳號（`docs/deploy-gas.md` 第 0、6 節）。
- 階段 6 試行中（6-28 起後台已轉移到佛堂公用帳號；6-30 起 repo 在佛堂 GitHub 組織 `TianHuiOrg`，網頁為 `https://tianhuiorg.github.io/AttendPoint/`；預計 2027 年 3 月正式上線）。6-1：點名／加分改送上課日期，課次在同一個操作中建立，第一次點名不必等後端。
- 6-2：改成與 CarTracker 相同的架構——網頁放 GitHub Pages（Actions 自動發布），Apps Script 只當後台（`doPost`），網頁比對後台版本指紋。
- 6-3：服務人員在點名頁直接點名（`session.duty`，記入課次執勤 `dutyStaffIds`）。
- 6-4：LOGO 由擁有者在「系統與備份」上傳，存在後台（`apiGetLogo`／`apiSetLogo`），不放進 repo。
- 6-5：服務人員職務固定為點傳師、主壇務、副主壇務、護持壇務（`AttendStore.STAFF_ROLES`，後台也檢查）。6-6～6-10：外部審查（`REQUEST.md`，結果 `FINDINGS.md` 不進 repo）與修正，處理結果記在 `REQUEST.md` 的「已知問題」。6-10 加強登入安全（PIN 至少 6 位、失敗次數加鎖、改 PIN 後舊登入失效）並隱藏訪客看到的自行輸入事由。
- 6-16：下課後自動更新報表（`autoRebuildReports`，觸發條件每 10 分鐘檢查，課次結束時間或最後活動時間＋30 分鐘後重建）。
- 6-26：處理第十次審查 L1、L2（`reportDueAt_` 取結束時間與最後活動較晚者；`joinDateOf`／修改入班日期以最後一段連續在目前班別的區段為準，回收區期間不算在班上）。
- 6-24：處理第八、九次審查 Q、R（還原學員以 `deletedAt` 結束入班紀錄再重新開始；`App.busyUntil` 停用所有送出按鈕）。
- 6-22：表單送出時（`App.run`、`App.busyUntil`、`App.onSubmit`）送出按鈕停用到後台回應，連按只送出一次；登入對話框先用上次讀到的帳號清單、背景更新。
- 6-21：處理第六、七次審查（`apply` 只複製流水帳陣列、共用既有紀錄，每次操作快約 16 倍；刪除／還原學員記入入班紀錄；匯入名冊可指定入班日期；報表與 CSV 加入班日期、開始服務日期；`DATA_SHEET` 與 `DATA_VERSION` 一次寫入）。
- 6-19：每堂應到人數依當天名冊（學員 `enrollments` 入班紀錄、服務人員 `joinDate` 開始服務日期；改版前的資料視為一直都在）。
- 6-18：修正第五次審查 D、E、F、I（`deploy-gas.js` 用 API 比對版本；自動報表以 `DATA_VERSION`／`REPORT_PLAN` 省略不必要的讀取；登入計數改用文件鎖；actions 固定到 SHA）。
- 6-12 提示訊息合併；6-13、6-14 服務人員各班護持堂數、每堂學員與服務人員的出席率與名單（`AttendStore.computeSessionAttendance`，網頁課次列表與「課次」報表工作表）。
- 6-15：自動更新後台（GitHub Actions 以 Apps Script API 上傳、建立版本、更新現有部署作業；Secret 未設定時略過）。
  - 還沒設定 Secret 時，雲端工作階段也能直接更新後台：給使用者 clasp 的 OAuth 授權網址（`redirect_uri=http://localhost:8888`，權限只要 `script.projects`、`script.deployments`），使用者按「允許」後貼回 `localhost:8888/?code=…` 的網址，換成 refresh token 存在暫存區（不可進 repo），再以 `CLASPRC_JSON`／`GAS_SCRIPT_ID`／`GAS_DEPLOYMENT_ID`（部署作業 ID 就在 `src/config.js` 的網址裡）環境變數執行 `node scripts/deploy-gas.js`。版本比對與發布後的確認都用 Apps Script API（雲端環境連不到 `script.google.com` 也沒關係）。指令碼 ID 請使用者提供，不寫進 repo。
- 6-31：離線操作（`docs/offline.md`）：Service Worker 快取網頁；最後讀到的資料（`attendpoint_cache`）與未上傳的加減分類操作（`attendpoint_outbox`）存在手機；送不出去或等超過 8 秒自動離線暫存，右上角 ⛰️ 山上模式直接暫存；恢復連線每 30 筆合併上傳；操作帶 `clientId`，後台記在 `APPLIED_OPS` 屬性避免重送重複記分；被退回的項目列出明細（`attendpoint_conflicts`）；登入過期時保留、重新登入後上傳；離線時需要後台的按鈕停用。`npm run gas-sim` 的模擬後台會存到 localStorage（`__gas_sim`），`window.__simOffline`／`__simDelay` 可模擬斷線與慢速；e2e 見 `tests/e2e/offline.e2e.js`。
- 6-32：介面改版（取自 `agy-ui` 分支）：表情符號改為內嵌線條圖示（`App.ico`）、深色模式（右上角切換，`App.prefs.themeMode`，預設跟隨手機；`:root[data-mode]`）、不再載入 Google 字型；取代 6-29 青瓷紙墨風格。合併時修正：離線時可切換深色模式（`OFFLINE_ACTIONS` 加 `toggle-theme`）、班別與禮品的自訂圖示照樣顯示、手機上標題最多兩行。
- 6-33：遲到（`points.checkin` 的 `late`，不加報到分）、請假（`session.leave`，課次的 `leaveStudentIds`，訪客看不到）、缺席關懷名單（`computeCareList`，點名頁「缺席關懷」，可複製）、連續出席徽章（`computeStreaks`、`STREAK_BADGES`；訪客用後台算好的 `student.streak`）。遲到與請假可離線操作；「課次」報表加遲到、請假名單。規則見 `docs/data-model.md`。
- 6-11：連續操作合併送出（`apiApplyBatch`，後台只讀寫試算表一次），還沒同步完成時關閉網頁先提醒。
- 尚未部署到真正的 Google Apps Script 實測（階段 4 其餘測試、階段 5 GitHub 門面與部署、階段 6 佛堂試行）。
- 根目錄 `AttendPoint.html` 是 v2 舊版，`tests/migrate-v2.test.js` 用它當移轉測試資料。
