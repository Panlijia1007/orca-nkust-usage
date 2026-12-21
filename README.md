# NKUST iAI Usage — Orca 外掛

在 [Orca](https://github.com/stablyai/orca) 的狀態列與側邊面板顯示 **NKUST iAI** 今日 API 花費、每日額度進度條，以及距離下次重置的倒數。

> 非官方外掛，與國立高雄科技大學無隸屬或背書關係。
> Unofficial community plugin; not affiliated with or endorsed by NKUST.

> ⚠️ **只適用於國立高雄科技大學（NKUST）的學生與教職員。**
> 本外掛查詢的是高雄科技大學 iAI 平台（`www.iai.nkust.edu.tw`），需要校方核發的 `IAI_API_KEY`。**不是 NKUST 的使用者安裝後無法使用。**
> **For National Kaohsiung University of Science and Technology (NKUST) users only.** It reads the NKUST iAI platform and needs an API key issued by the university; it does nothing useful for anyone else.

## 功能

- **狀態列**：`NKUST $12.06/12 101% · 4時 30分`（已花費 / 每日額度、百分比、距離重置）。80% 變黃、100% 變紅。**點一下直接開啟 [NKUST 用量網頁](https://www.iai.nkust.edu.tw/new/app/usage)**。
- **面板**（右側邊欄「NKUST 用量」）：進度條、剩餘額度、`4時 30分後重置（每天 08:00）`、重新整理按鈕與用量網頁連結。
- **命令面板**：`NKUST: 重新整理用量`、`NKUST: 開啟用量網頁`。

每日額度在 **UTC 00:00 重置，也就是台灣時間每天早上 08:00**。

## 安裝

需要 Orca `>=1.4.300`。

```sh
orca plugin install Panlijia1007/orca-nkust-usage
```

或在 Orca 的 Settings → Plugins → Development folders 加入本資料夾。

## 設定

把 iAI API Key 放在使用者環境變數 `IAI_API_KEY`（申請：<https://www.iai.nkust.edu.tw/apply>）。外掛的 worker 不會繼承 shell 變數，所以 Windows 上也會讀 `HKCU\Environment`。改完環境變數後請重新啟動 Orca。

## 運作方式與隱私

- 每 5 分鐘對 `https://www.iai.nkust.edu.tw/aihub/v1/embeddings` 送一個極小的請求（約 0.00000001 美元）。未超額時從回應標頭 `x-litellm-key-spend` 取得金鑰的累計花費（不會歸零），再減去當天 08:00 起算時記下的基準值（存在本機 `data/baseline.json`）得到今日花費；超額時伺服器會拒絕請求，外掛從錯誤訊息解析 `Spend` 與 `Budget`。
- 該錯誤訊息含帳號名稱。外掛**只取兩個數字**，不儲存、不記錄、不顯示整段內容。
- API Key 只會送往 `www.iai.nkust.edu.tw`。沒有追蹤、沒有分析、沒有其他網路連線。
- 倒數每分鐘在本機重算，不需要網路。
- 狀態列的「點擊開網頁」由 worker 呼叫系統瀏覽器開啟固定網址（Windows `rundll32`、macOS `open`、Linux `xdg-open`）；worker 無法使用 `shell.openExternal`，那是面板專用。

## 開發

```sh
node --test test/usage.test.mjs   # 單元測試
orca plugin validate .            # 驗證 manifest
orca plugin check .               # 離線渲染面板，列出元件樹
node usage.mjs                    # 實際探測一次並印出狀態列文字
orca plugin dev watch .           # 載入 Orca 並熱重載
```

## 授權

MIT
