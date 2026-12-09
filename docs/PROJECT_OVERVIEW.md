# 仓库管理项目说明（给使用者）

> 记录日期：2026-12-09。本文件说明当前已运行的方案，方便交接和复刻。具体字段与维护细节见 [AI 复刻指南](REBUILD_GUIDE_FOR_AI.md)。

## 项目做什么

这是一套供同一 Microsoft 365 组织内多人使用的仓库管理网页。使用者用自己的工作账号登录，拍照录入资产、查看台账、登记出入库，并可手动触发“智能AI起名”。

网页代码公开托管在 GitHub；库存数据留在组织的 Microsoft Lists；照片放在工作 OneDrive 的 `WarehousePhotos` 文件夹。公开仓库不包含照片、库存数据或应用密钥；Microsoft 登录凭据由用户浏览器中的 MSAL 缓存管理。

## 常用入口

| 用途 | 地址 |
| --- | --- |
| 仓库主页与资产台账 | [仓库管理](https://lucia-yuan.github.io/warehouse-web/home-v6.html) |
| 拍照快速录入 | [Key In 快速录入](https://lucia-yuan.github.io/warehouse-web/key-in-v6.html) |
| 项目代码与说明 | [GitHub 仓库](https://github.com/Lucia-Yuan/warehouse-web) |
| Microsoft 365 资产台账 | [仓库资产台账](https://beedu.sharepoint.com/sites/was-cz-operations/Lists/List/AllItems.aspx) |
| Microsoft 365 出入库记录 | [仓库出入库记录](https://beedu.sharepoint.com/sites/was-cz-operations/Lists/List1/AllItems.aspx) |

Microsoft 365 清单需要组织账号及对应权限。照片文件夹可从工作 OneDrive 的“我的文件”进入 `WarehousePhotos`；这里没有记录可验证的文件夹直达共享链接。

## 日常使用流程

1. **快速录入：**在 Key In 拍照或选图，填写正整数数量、单价和位置，保存后直接写入原资产台账，并新增首次入库记录。单价必填，默认 `0`；照片最大 20 MB。位置只能用大写英文字母加数字的编码（如 `A12`），或不含英文字母的中文描述。
2. **自动编号：**系统创建资产后生成 `AssetCode`，由中国时间到秒的数字和 Microsoft List 内置递增 ID 组成。编号唯一，创建后保持不变。快速录入的资产名称先写“待命名”。
3. **智能AI起名：**在主页点击按钮会处理有照片且仍为“待命名”的记录；在资产台账勾选具体记录后点击，可以为选中项重新起名。AI 根据照片生成带可见特征的中文名称，再按分类库填写“资产类型”和“分类代码”。无法可靠识别或分类时，原记录保持不变。
4. **台账与出入库：**仓库主页可搜索、编辑资产及登记出入库。价值由“单价 × 当前库存数量”显示计算。删除资产要先勾选，再在确认窗口二次确认；出入库记录和 OneDrive 照片会保留。

照片文件夹所有者可以在 Key In 的“上传授权名单”中手动添加同事工作邮箱，直接授予 `WarehousePhotos` 的可编辑权限。添加前页面会再次确认；此权限也允许修改和删除照片。清单来自 OneDrive 的共享权限，页面会提醒检查其他共享链接。同事还需要分别取得两个 Microsoft Lists 的“可编辑项目”权限。

## 复刻时需要准备

- 一个 GitHub 仓库及 GitHub Pages，用来发布静态网页。
- 一个 Microsoft Entra 单页应用，以及目标组织中的资产台账和出入库记录两个 Microsoft Lists。
- 一个工作 OneDrive 照片文件夹，并给实际使用者上传、查看权限。
- 一个 Cloudflare Worker、Workers AI 绑定和允许使用 AI 的账号名单。
- 一份资产分类清单。当前版本使用 `src/asset-types.json`，它来自 `Asset Info-Import template.xlsx` 的 2,768 条分类。更换分类库时需要重新生成并检查代码表。

新环境要替换仓库中的团队连接标识，并重新设置 Microsoft 登录回调和 AI 后台允许的网页来源。具体步骤见 [AI 复刻指南](REBUILD_GUIDE_FOR_AI.md)。

## 当前边界

- Microsoft 365 的登录策略可能要求再次验证；浏览器缓存不能保证固定四小时免登录。
- 多人同时修改同一资产的库存时，浏览器端校验不能保证原子性。
- 照片存于个人工作 OneDrive。所有者账号停用或文件夹权限变化会影响照片访问。
- AI 起名是手动触发；已命名的旧记录不会自动补分类代码，需选中后重新处理或人工填写。
