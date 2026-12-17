---
version: 1
name: 儀校管理-design-system
description: "內部用的量測設備校驗管理後台。米白暖底、白色直角卡片、深藍色主色，整頁依視窗等比縮放、不捲動。資料密集但字體偏大、好讀。"

colors:
  canvas: "#F5F1EB"          # 頁面底色（暖米白）
  surface: "#FFFFFF"         # 卡片、表格、側邊欄、對話框
  soft: "#F7F9FC"            # 表頭、滑過列、次要底色
  muted-surface: "#EDF0F4"   # 進度條底、骨架屏底色
  text: "#283446"            # 主要文字
  muted: "#6F7D90"           # 說明文字、表頭文字
  subtle: "#8B97A8"          # 最弱文字：eyebrow、placeholder
  primary: "#283B54"         # 主要按鈕、選中分頁、提示框
  primary-hover: "#354F70"
  accent: "#2E5894"          # 側邊欄選中、內校
  accent-soft: "#EAF0F8"     # 側邊欄選中底色、提示框底色
  focus: "#6486B2"
  border: "#DCE3EC"          # 卡片、輸入框外框
  divider: "#E9EDF3"         # 表格列分隔線
  frame: "#303947"           # 行事曆「今天」外框
  success: "#217346"         # 匯出 Excel 等成功類
  success-soft: "#EAF5EE"
  warning: "#FFB300"         # 外校、遊校；移動模式
  warning-soft: "#FFF2D9"
  warning-text: "#895C16"
  warning-border: "#E2BB72"
  danger: "#B44747"          # 逾期、刪除、停用設備、警示 !!!
  danger-hover: "#963B3B"
  danger-soft: "#FFF0F0"
  danger-tint: "#FBE4E4"
  manual: "#222222"          # 其他事項（手動行程）
  complete: "#FDF5E6"        # 已完成項目的底色（加刪除線）
  overlay: "rgba(40,59,84,.32)"

calendar-categories:
  internal: "#2E5894"        # 內校
  external: "#FFB300"        # 外校、遊校
  overdue: "#B44747"         # 逾期
  manual: "#222222"          # 其他事項
  done: "#FDF5E6"            # 完成（優先於以上所有顏色）

cleanroom-machines:          # 無塵室平面圖機台色塊與圖例（CSS token：--machine-lbt 等）
  LBT: "#1565C0"
  劈裂: "#C62828"
  畫線: "#D84315"
  AVI: "#6A1B9A"
  點測: "#2E7D32"
  分選: "#AD1457"
  AOI: "#00838F"
  ATP: "#37474F"
  料架: "#795548"
  工作桌: "#827717"
  area-line: "#BA272E"       # 區域紅框 4px
  hover-highlight: "#FFB300" # 移動／刪除模式滑過時

typography:
  font-family: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft JhengHei', sans-serif"
  scale: [12, 16, 20, 24, 28, 32, 40]   # 字級一律是 4 的倍數
  page-title: { fontSize: 28px, fontWeight: 600, letterSpacing: 0.3px }
  section-title: { fontSize: 20px, fontWeight: 600 }
  body: { fontSize: 16px, fontWeight: 400, lineHeight: 1.55 }
  table-cell: { fontSize: 16px }
  table-head: { fontSize: 16px, fontWeight: 500 }
  small: { fontSize: 12px }
  eyebrow: { fontSize: 12px, letterSpacing: 2.2px, textTransform: uppercase }
  weights: [400, 500, 600, 700]

rounded:
  all: 0px                   # 全站直角（theme.css 以 !important 強制）
  exceptions: [圓形進度環, 月報預覽內部]

spacing:
  scale: [4, 8, 12, 16, 24, 32]   # gap / padding / margin 只用這幾個值；超過 32 用 8 的倍數；1–3px 細線例外
  page-padding: "24px 32px"
  table-cell-padding: "12px 16px"

elevation:
  card: "0 6px 22px rgba(40,59,84,.06)"
  dialog: "0 20px 64px rgba(40,59,84,.2)"

viewport:
  design-size: 1920x1080
  min-zoom: 0.5
  desktop-breakpoint: 1101px     # 大於此寬度才整頁等比縮放
  mobile-breakpoint: 650px
---

# 儀校管理 設計規範（DESIGN.md）

> 這份文件給「之後要改畫面的人或 AI」看：照著做，畫面就不會跑掉。
> 色值的唯一來源是 `dist/theme.css` 開頭的 `:root`。這份文件和 CSS 不一致時，先以 CSS 為準，再回來更新這份文件。

## Overview

這是工廠內部的量測設備校驗管理系統，使用者每天會長時間看表格、行事曆和平面圖。風格目標：

- **淺底、簡約、有質感**：暖米白頁面底色，上面放白色直角卡片，細灰框線加上很淡的陰影。
- **字體偏大**：內文 17px，表格 16px，比一般後台大一級，坐遠一點也看得清楚。
- **顏色有意義**：顏色主要拿來表達狀態（內校、外校、逾期、完成），不拿來裝飾。主色只有深藍一個。
- **一頁看完**：桌機上整頁依視窗等比縮放，頁面本身不捲動，資料多時只有表格框內捲動。

## Colors

### 基本色
| 用途 | Token | 色值 |
|---|---|---|
| 頁面底色 | `canvas` | `#F5F1EB` |
| 卡片／表格／側邊欄 | `surface` | `#FFFFFF` |
| 表頭、滑過列 | `soft` | `#F7F9FC` |
| 主要文字 | `text` | `#283446` |
| 次要文字 | `muted` | `#6F7D90` |
| 最弱文字 | `subtle` | `#8B97A8` |
| 外框／分隔線 | `border` / `divider` | `#DCE3EC` / `#E9EDF3` |

### 主色
- `primary #283B54`：主要按鈕（儲存、新增、編輯模式）、選中的分頁底線、側邊欄提示框。
- `accent #2E5894`：側邊欄選中項目（左側 3px 色條加淺藍底 `accent-soft`），也是「內校」的顏色。
- **一個畫面只放一個主要按鈕**，其他按鈕用白底灰框的一般按鈕。

### 狀態色（已確認的規則，不要改）
| 狀態 | 色值 | 用在 |
|---|---|---|
| 內校 | `#2E5894` 藍 | 行事曆、進度 |
| 外校／遊校 | `#FFB300` 黃 | 行事曆、進度 |
| 逾期 | `#B44747` 紅 | 行事曆、待辦、警示 |
| 其他事項 | `#222222` 灰黑 | 手動新增的行程 |
| 完成 | `#FDF5E6` 淺白灰＋刪除線 | **優先於以上所有顏色** |
| 停用設備 | 紅字＋`danger-soft` 底 | 清冊整列 |

### 無塵室機台色
機台顏色固定（見上方 `cleanroom-machines`），色塊和左下角圖例用同一組顏色。圖例只列出這一層有的機台種類。區域框是 4px 紅線 `#BA272E`。移動模式和刪除模式中，滑鼠滑過的目標用琥珀黃 `#FFB300` 標示。

## Typography

- 字型使用系統字：Windows 是 Segoe UI 加微軟正黑體。不載入網路字型，開啟速度快，也不怕字型抓不到。
- 字級階層：

字級只用 4 的倍數：**12、16、20、24、28、32、40px**；字重只用 **400、500、600、700**。

| 層級 | 大小 | 字重 | 範例 |
|---|---|---|---|
| 頁面標題 h1 | 28px | 600 | 「無塵室平面圖」 |
| 區塊標題 h2 | 20px | 600 | 「帳號與權限」 |
| 內文、按鈕、表格 | 16px | 400 | 一般文字、清冊每一列 |
| 表頭、欄位標籤 | 16px | 500（`muted` 色） | 「設備編號」 |
| 小字 | 12px | 400 | 圖例數量、輔助說明 |
| Eyebrow | 12px，字距 2.2px，全大寫 | 400 | CALIBRATION WORKSPACE |
| 大數字 | 24／32／40px | 600–700 | 儀表板統計 |

- 表格的「設備編號」「設備名稱」靠左對齊，數字欄靠右。
- 平面圖設備編號：同一層所有設備字一樣大，以典型色塊為準縮到 85%。畫面上小於 14px 就隱藏，只留色塊。

## Layout

- **外框**：左側 76px 圖示側邊欄（滑過顯示深藍提示），右側主內容區，內距 24px 32px。
- **頁首**：eyebrow 加頁面標題，右邊可以放月份選擇。
- **工具列**：篩選和搜尋放左邊，操作按鈕放右邊（中間用彈性空白推開）。
- **整頁等比縮放**：以 1920×1080 為基準，寬度大於 1100px 時整頁一起縮小（最多到 50%）。頁面本身不捲動。內容放不下時，只讓表格或清單在自己的框裡捲動。
- **手機（≤650px）**：側邊欄改成上方橫列，卡片改成單欄。

## Elevation & Shapes

- **全站直角**，按鈕、輸入框、卡片、對話框都是 0 圓角。例外只有圓形進度環和月報預覽內部。
- 卡片：1px `border` 外框，加極淡陰影 `0 6px 22px rgba(40,59,84,.06)`。
- 對話框：陰影較深 `0 20px 64px rgba(40,59,84,.2)`，背景遮罩 `overlay` 加 2px 模糊。
- 不要使用漸層、霓虹光暈或大面積深色底。

## Components

### 按鈕
| 類型 | 樣式 | 用途 |
|---|---|---|
| 主要 `.primary` | 深藍底白字 | 儲存、新增、編輯模式 |
| 一般 | 白底、灰框、深色字 | 取消、尺寸設定、篩選 |
| 危險 `.danger` | 白底紅字，滑過時淺紅底 | 刪除、刪除模式 |
| 文字 `.link` | 無框灰字 | 表格內的小操作 |
| 模式中（`aria-pressed=true`） | 刪除模式紅底白字；移動模式黃底黑字 | 表示目前在這個模式 |

### 表格
- 外框是白色卡片。表頭用 `soft` 底、`muted` 色字，固定在頂端；第一欄固定在左側。
- 每列內距 12px 16px，列與列之間用 `divider` 細線，滑過時整列變 `soft`。
- 表頭可以點擊排序，篩選用漏斗圖示（跟清冊的篩選方式一樣）。

### 分頁（Tabs）
文字分頁，選中時下方 2px 深藍線。可以加上數量，例如「內校_438」。

### 提示框 `.note`
淺藍底、左側 3px 藍線，只放必要的操作說明。

### 警示
紅色「!!!」放在標題或側邊欄圖示旁，代表有資料需要補，例如外校缺廠商。

### 對話框
標題列下方有分隔線，右上角放叉叉，按鈕靠右（取消在左、主要按鈕在右）。

### 載入中（骨架屏）
換頁時，0.5 秒內載入完就直接顯示。超過 0.5 秒才照新頁面的排版顯示灰色骨架：文字變成灰條，按鈕和圖片變成同尺寸灰塊，等內容全部載入完再淡出顯示。

## Do's and Don'ts

### Do
- 新顏色先加到 `theme.css` 的 `:root` 變成 token，再在其他地方用 `var(--color-…)` 引用（平面圖機台色用 `var(--machine-…)`）。
- 字級只用 12、16、20、24、28、32、40px；間距只用 4、8、12、16、24、32px。
- 狀態一律用上方的狀態色。完成狀態優先於其他顏色。
- 新頁面沿用「頁首、工具列、白色卡片」三段式排版，資料表沿用清冊的表格和篩選方式。
- 新的按鈕、輸入框直接用現有的 class，不要另外寫一套樣式。
- 改完 `app.js`、`theme.css`、`style.css` 時，一起更新 `index.html` 裡的 `?v=` 版本號。
- 一次改一個畫面，讓使用者確認後再改下一個。

### Don't
- 不要加圓角，就算 4px 也會破壞全站直角的一致感（CSS 裡也不要留 `border-radius:Npx`）。
- 不要用 650、750 之類的非標準字重，也不要在 CSS 或 JS 裡直接寫色碼。
- 不要加第二個主色，也不要拿狀態色來裝飾（例如藍色卡片底）。
- 不要讓整個頁面出現捲軸，內容放不下就讓表格框內捲動。
- 不要在 CSS 裡直接寫 `100vh` / `100vw`，要用 `var(--app-h)` / `var(--app-w)`，否則整頁縮放時尺寸會錯。
- 不要加介紹配色或功能的說明文字，也不要自行全面重新設計。
- 不要直接用 `getBoundingClientRect()` 的值去設定元素位置，要用 `el.uiRect()`，否則縮放後會跑位。

## Known Gaps
- 月報（`report.html` 與月報預覽區）是固定版面的列印畫面，字級和間距維持原樣，沒有套用上面的級距。
- 行事曆、儀表板部分數值由程式依畫面大小計算（例如外校金額表字級用 `clamp()`），不在固定級距內。
