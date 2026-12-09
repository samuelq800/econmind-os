# EconMind OS 组织迁移预案

状态：仅准备。Season 1 正式结束前不转仓；本文件及 [迁移配置](econmind-org-transfer-profile.json) 不被 Actions 或部署脚本读取。当前生产、Team Lobby、Cloudflare、DNS 和 Supabase 保持不变。

## 现在能做

- 确认 `EconMind` 组织有可操作的所有者；由源仓管理员和目标组织管理员分别验证权限。不要抢先创建 `EconMind/econmind-os` 或同名 fork。用配置里的仓库数字 ID 做迁移前后核对，不能只看名字或跳转。
- 记录已启用的设置，不导出密钥值：`main` 分支保护与必需检查、Actions 默认权限、环境及其审批、GitHub App 安装范围、连接部署的分支和构建规则，以及 registry、webhook 或 OIDC 信任（如有）。有 GitHub Pages 或 Pages 自定义域名时，先确认用途和当前发布位置；未查到的绑定不能默认不存在。
- 用下面的命令重新盘点。在迁移专用分支逐项整改，再以旧、新两套名称做只读演练。不改生产保护，不创建常驻 staging。保留历史文件、签名、提交和摘要的原始字节。

~~~sh
git grep -nIiE 'samuelq800/|github\.repository|GITHUB_REPOSITORY(_ID)?|github\.io|pages\.dev|supabase-production' HEAD -- .github scripts docs
~~~

| 已确认的代码位置 | 迁移准备 |
| --- | --- |
| `.github/workflows/release-world-v2-schema.yml` | `github.repository` 条件写死 OS 原路径，且 World 有固定 clone 地址和 origin 校验。新身份须按受保护配置校验；保留 `main`、环境、凭据范围及其审批，不信任 PR 输入给出的仓库名。 |
| `.github/workflows/ci.yml` | 两处 CI 从旧 World URL 拉取。OS 单独迁移时 World 仍留在原地址，不能一并替换。 |
| `scripts/run-world-v2-season1-h0-managed-enrollment.mjs` | World API 路径写死。对历史批准继续校验 PR、审查者、提交和摘要；不要把旧地址的 HTTP 跳转当作新身份的证明。 |
| [OS #170](https://github.com/samuelq800/econmind-os/pull/170)（本清单创建时未合并） | 合并预检也识别旧 OS 路径；若进入默认分支，切换前加进重跑清单。 |

预演至少覆盖：旧 OS + 旧 World；新 OS + 旧 World；若 World 日后也转仓，再测新 OS + 新 World。验收既要证明正确身份可用，也要证明错误仓库、错误分支或错误目标仍被拒绝。演练不调用发布工作流，不写生产数据库。

## Season 1 结束后：切换窗口

1. 确认赛季结束、预演全绿、转仓权限有效、当前线上版本仍可继续服务。记录当前 `main` SHA 和线上部署标识；暂停发版和合并，不暂停比赛页面或服务。不需要为转仓复制数据库。
2. 由管理员在 GitHub 使用 **Transfer** 原仓库到 `EconMind`，保留仓库名和可见性。核对数字仓库 ID、默认分支 SHA、PR/Issue/Release 是否保留。不要在旧路径创建同名仓库，以免破坏 GitHub 的旧链接重定向。World 如要迁移，另按依赖顺序和预演结果决定切换时间。
3. 核对目标组织下的分支保护、必需检查、Actions 环境和凭据授权。若确有 Cloudflare Pages 的 GitHub 源绑定，在原 Cloudflare 项目授权并重连新仓库；重连可能触发构建，先核对生产分支和自动部署开关。旧 GitHub Pages URL 不自动跳转，单独验证可达性。不把重连和 DNS 变更捆在一起。
4. 从新路径运行正常 CI、只读发布预检，核对线上首页、登录、World 入口和 Team Lobby。只有检查全部通过才恢复自动发版。不要为了试迁移写入开局数据或启动赛季。
5. CI、权限或绑定异常时，保持自动发版暂停，沿用现有线上版本，不尝试用移除保护、修改 DNS 或开放生产凭据来解阻。需要转回时，由管理员复核旧路径可用、授权和部署绑定后再处理。

参考：[GitHub 转仓说明](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository)、[Cloudflare Pages 重连 GitHub 仓库](https://developers.cloudflare.com/pages/configuration/git-integration/troubleshooting/#reconnect-a-github-repository)。
