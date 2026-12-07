# 智能AI起名后台接入

网页继续使用 GitHub Pages。此目录是 Cloudflare Worker，用于保管 OpenAI API 密钥、验证 Microsoft Entra 权限，并把照片提交给图像模型。代码本身不含密钥。接入完成前，主页“智能AI起名”按钮会说明缺少配置，不会自动命名。

## 1. Microsoft Entra 一次性设置

请组织管理员注册一个**新的单租户 Web API 应用**，记下它的应用 Client ID；不需要为该 API 配置重定向地址或客户端密钥。

1. 在新应用的“公开 API”中，将应用 ID URI 设为 `api://<新应用 Client ID>`，添加委托权限范围 `Name.Assets`，允许管理员同意。
2. 确认此 API 应用签发 **v2.0 访问令牌**。令牌的 `aud` 必须是新应用 Client ID。
3. 在原网页 SPA 应用（Client ID `d2bd6021-22aa-4dd3-8576-2bd186650d0c`）的 API 权限中，添加新 API 的 `Name.Assets` 委托权限，并由管理员同意。
4. 在新 API 的企业应用中按组织策略限制使用者。Worker 还会用允许的 Microsoft 用户对象 ID 名单再次核对，未列入者不能调用模型。

主页“连接设置”在登录后显示当前用户 ID，可用它收集获准使用者的对象 ID。不要在 GitHub 仓库放密钥或访问令牌。

## 2. Cloudflare Worker 部署

Worker `warehouse-ai-name` 已通过 Cloudflare 编辑器部署，地址为 `https://warehouse-ai-name.luluu22235.workers.dev`。代码变更后需重新发布 Worker；目前不与 GitHub 自动同步。

在 Worker 的 Settings → Variables and Secrets 中设置：

| 名称 | 类型 | 内容 |
| --- | --- | --- |
| `OPENAI_API_KEY` | Secret | 系统专用的 OpenAI API 密钥 |
| `API_CLIENT_ID` | Variable | 第 1 步新建的 Web API Client ID；尚待组织管理员提供 |
| `ALLOWED_OIDS` | Secret | 允许使用 AI 的 Microsoft 用户对象 ID，多个用英文逗号分隔 |
| `OPENAI_MODEL` | Variable，可选 | 默认 `gpt-5.4-mini`；可换成组织账户可用的视觉模型 |

`TENANT_ID` 和 `SPA_CLIENT_ID` 已作为公开资源标识配置在 Worker。`OPENAI_API_KEY` 与 `ALLOWED_OIDS` 已作为加密 Secret 保存；不要把它们放入代码或聊天。管理员完成 API 应用设置后，添加 `API_CLIENT_ID`。

## 3. 连接主页

Worker 地址已预置在 `src/ai-config.js`。管理员提供新 Web API Client ID 后，将它填入同文件的 `apiClientId` 团队默认值并重新发布网页；同时在 Worker 设置 `API_CLIENT_ID`。随后点击“智能AI起名”测试一条“待命名”记录。所有获准同事即可直接使用。

AI 调用每条记录一次，照片通过 Worker 转交 OpenAI；Worker 不保存照片，调用时设置 `store: false`。请在 OpenAI 项目中设置适合团队的使用额度。
