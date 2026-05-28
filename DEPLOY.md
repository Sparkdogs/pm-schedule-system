# PM排班管理系统部署说明

## 1. 准备数据库

在 Vercel 项目里绑定一个 Postgres 数据库，或使用任意 PostgreSQL 服务。

需要配置环境变量之一：

- `DATABASE_URL`
- `POSTGRES_URL`

建议额外配置：

- `ADMIN_SESSION_SECRET`：用于签发管理员登录令牌，填一个足够长的随机字符串。

系统首次访问接口时会自动创建两张表：

- `schedule_state`：保存整份排班 JSON
- `admin_user`：保存管理员名称和密码哈希

## 2. 部署到 Vercel

把当前目录提交到 GitHub 后，在 Vercel 导入项目即可。

项目结构：

```text
index.html
styles.css
app.js
api/
  _auth.js
  _db.js
  admin.js
  schedule.js
package.json
```

Vercel 会自动安装 `package.json` 里的 `pg` 依赖，并把 `api/` 目录下的文件部署为 Serverless Functions。

## 3. 首次使用

部署完成后打开站点：

1. 首次访问会创建管理员。
2. 排班数据会保存到 Postgres。
3. 普通用户无需登录即可查看。
4. 管理员登录后才可以新增、删除和编辑排班。

## 4. 本地开发

如果没有配置数据库，页面会自动回退到浏览器本地存储，方便本地预览。

要在本地测试数据库接口，需要安装依赖并提供数据库环境变量：

```bash
npm install
DATABASE_URL="postgres://..." ADMIN_SESSION_SECRET="..." npx vercel dev
```
