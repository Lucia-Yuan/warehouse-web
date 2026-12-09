# 仓库资产管理系统

公开的 GitHub Pages 页面 + Microsoft 365 Lists 数据 + 同组织共享的 OneDrive for Business 文件夹存储照片。

- 仓库代码：https://github.com/Lucia-Yuan/warehouse-web
- 页面：https://lucia-yuan.github.io/warehouse-web/home-v6.html
- 快速录入页面：https://lucia-yuan.github.io/warehouse-web/key-in-v6.html

项目交接：[给使用者的项目说明](docs/PROJECT_OVERVIEW.md) · [给后续 AI / 开发者的复刻指南](docs/REBUILD_GUIDE_FOR_AI.md)

页面不保存库存数据、照片、密码或应用密钥。每位使用者通过自己的 Microsoft 365 工作账号登录；微软登录缓存保存在当前浏览器，MSAL 在访问令牌过期时尝试静默续期。组织登录策略或浏览器清理缓存仍可能要求重新验证。

## 快速录入 Key In

快速录入页要求一张照片、正整数数量、单价和位置。单价必填，默认 `0`，最多保留两位小数，写入主页同一台账的 `UnitPrice` 字段。位置可填仅含大写英文字母及数字的编码（如 `A12`），或不含英文字母的中文描述（如 `地下仓库一层`）。录入页会校验此规则；直接在 Microsoft Lists 中编辑时，需由管理员另行核对。

照片上传到工作 OneDrive 的共享文件夹；资产直接存入原资产台账，名称暂写“待命名”，数量、单价、位置和照片文件 ID 写入与仓库主页相同的台账字段，系统自动生成 `AssetCode`。填写的数量同时作为首次入库记录保存。快速录入页面展示照片、当前数量、单价和位置，编号在页面上隐藏。早先试建的独立快速录入清单不再使用，且无记录需要迁移。

快速录入页与主台账共用团队预置连接和同一个工作账号。仓库主页的导航可打开 Key In，Key In 顶部可返回主页。同事打开任一页面后直接点击“登录 Microsoft 365”，无需手填连接标识。同一浏览器内会自动恢复登录。手机和微信内浏览器使用整页跳转登录；`home-v6.html` 和 `key-in-v6.html` 是新版入口，避开旧入口可能留下的页面缓存。若曾保存过不完整的连接标识，新版本会采用团队默认值。Key In 清单按创建时间倒序，每页 5 条；进入时预取前两页，仅在选择后续页时继续读取。

照片文件夹所有者登录 Key In 后，可展开“上传授权名单”，查看 OneDrive 返回的直接授权人员，输入同事工作邮箱并确认，为 `WarehousePhotos` 文件夹授予“可编辑”权限。操作不发送邀请邮件；此权限也允许修改和删除文件夹内照片。页面会提示可能存在的共享链接。该功能不代替 Microsoft 365 的权限控制：同事还须对资产台账和出入库记录两个 Lists 拥有“可编辑项目”权限。若保存时照片上传返回 403，Key In 会提示先检查照片文件夹授权。

## 智能AI起名

主页总览和资产台账提供“智能AI起名”按钮。未勾选台账记录时，手动点击只处理名称为“待命名”、附有照片、且没有处理标记的记录；在资产台账勾选记录后，按钮只处理所选的有照片资产，也可以重新命名已命名的资产。窗口先显示待处理清单与预计时长，运行时显示进度和已等待秒数；单条处理超过 2 分钟会停止等待并报告失败。照片在浏览器中压缩为 JPEG，经 Cloudflare Worker 送到 Workers AI 识别；后台先通过 Microsoft Graph 核对现有登录并检查用户白名单。模型返回中文资产名称及类别关键词，网页用用户提供的 `Asset Info-Import template.xlsx` 中 2,768 条资产类别匹配分类，并把分类名称、对应代码分别写入 `AssetType` 和 `AssetTypeCode`。无法可靠匹配时保留原记录，供人工核对。成功时在原备注中维护一条 `【智能AI起名已处理】` 标记和时间，主页显示“AI已命名”；全局起名下次自动跳过。照片不可用或写入冲突的记录也保持原样。标记暂存在现有 `Remark` 字段。

后台地址已预置，复用现有 Microsoft 365 登录，无需新建微软 API 应用。同事必须在后台的 AI 用户名单内，才能调用模型。后台设置与手动发布步骤见 [worker/README.md](worker/README.md)。

主页资产台账支持逐条勾选及按当前筛选结果全选。“删除所选”先打开核对窗口，列出资产编号、名称与数量；再次点击“确认删除”才删除对应的资产清单条目。出入库记录及 OneDrive 照片保留，便于追溯。若部分条目删除失败，页面会显示失败数量并保留这些条目的勾选状态。

## 资产台账字段

| 页面字段 | Microsoft List 内部名称 | 类型 |
| --- | --- | --- |
| 资产名称 | Title | 单行文本（Lists 默认字段） |
| 资产编号 | AssetCode | 唯一单行文本；创建后自动生成，不可手动修改 |
| 状态 | Status | 单行文本 |
| 入库日期 | InboundDate | 日期 |
| 管理部门 | Department | 单行文本 |
| 单价 | UnitPrice | 数字，保留两位小数 |
| 数量 | Quantity | 数字，非负整数；当前库存 |
| 价值 | 不单独存储 | 单价 × 当前库存，页面自动计算 |
| 资产类型 | AssetType | 单行文本 |
| 分类代码 | AssetTypeCode | 单行文本；对应导入模板中的“代码” |
| 存放地点 | Location | 单行文本 |
| 管理人 | Manager | 单行文本 |
| 价值类型 | ValueType | 单行文本 |
| 备注 | Remark | 多行文本 |
| 照片 Drive ID | PhotoDriveId | 单行文本（内部字段） |
| 照片文件 ID | PhotoItemId | 单行文本（内部字段） |

资产编号采用中国时间到秒 `YYYYMMDDHHmmss` + 最少 8 位的 Microsoft List 内置递增 ID，例如 `2026112609300500000001`。编号仅含数字，创建后保持不变；同一秒录入多件时，内置 ID 仍能保证唯一。资产台账的 `Quantity` 保存当前库存；网页新建或编辑资产、登记出入库时会更新该列，并另存出入库记录供追溯。

## 出入库记录 List

| 内部名称 | 类型 | 用途 |
| --- | --- | --- |
| Title | 单行文本 | 记录标题 |
| ItemId | 单行文本 | 资产 List Item ID |
| Type | 单行文本 | `IN` 或 `OUT` |
| Quantity | 数字 | 正数数量 |
| OccurredAt | 日期和时间 | 操作时间 |
| Operator | 单行文本 | 操作人 |
| Note | 多行文本 | 备注 |

## Microsoft 365 接入

1. 在 Microsoft Entra 注册本组织使用的单页应用（SPA）。线上登录回调使用已登记的 `https://lucia-yuan.github.io/warehouse-web/`；本地调试使用 `http://localhost:5173/`。先前登记的 `key-in.html` 回调可保留，新入口无需新增回调地址。前端只用 Client ID 和 Tenant ID，不使用 client secret。
2. 为应用添加 Microsoft Graph 委托权限：`User.Read`、`Sites.ReadWrite.All`、`Files.ReadWrite.All`。如组织策略要求，由管理员批准。
3. 资产台账和出入库记录两个 Microsoft Lists 已在组织的 Operations 站点建立，字段按上表设置。
4. 工作 OneDrive 的照片文件夹已建立。取得使用者邮箱后，需给这些人编辑权限。页面设置需要该文件夹的 Drive ID 与 Item ID。
5. Tenant ID、Client ID、Site ID、两个 List ID、Drive ID 和照片文件夹 Item ID 已作为团队默认连接预置在前端。它们是资源标识，不是访问令牌或密钥；公开网页的访客可以查看这些标识。页面“连接设置”只供管理员临时改动，可恢复团队默认设置。访问数据仍需组织账号登录，并拥有对应 Lists 和照片文件夹权限。
6. 如只允许固定人员使用，管理员应在企业应用中启用“需要分配用户”，并分配这些用户；同时核对他们对两个 Lists 和照片文件夹的权限。

## 本地运行

安装 Node.js 后：

```bash
pnpm install
pnpm run dev
```

## 发布

推送到 `main` 分支后，GitHub Actions 构建并发布 `dist` 到 GitHub Pages。

## 使用边界

Microsoft 365 登录、两个 Lists 的读取和 Key In 实际录入已有工作账号使用记录；其他同事仍需管理员分配应用访问权限，并获得两个 Lists 和照片文件夹的相应权限。多人同时出库时，浏览器端检查无法保证原子性；正式启用并发出库前，需要增加统一的服务端或自动化流程校验。照片文件夹由 OneDrive 所有者维护，所有者账号停用会影响照片访问。
