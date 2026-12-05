# Season 1 只读接口发布前保护接线

状态 **HOLD**。本分支只提供待审工作流模板、只读核验器和无凭据夹具。模板未进入
`.github/workflows`。它在完整核验后只生成安装事务文件，没有生产数据库调用。

## 已读回的 GitHub 保护

仓库 owner 已配置 `samuelq800/econmind-os` 的 `supabase-production`。
云端通过 GitHub REST 独立读回 Environment ID `29683682828`，唯一
Required reviewer 为 GitHub 用户 `samuelq800`（`258837680`），评审规则 ID
`75361138`，`prevent_self_review=true`，`can_admins_bypass=false`。
自定义部署分支规则已启用，分支保护规则 ID `75361182` 下恰有一条
`type=branch`、`name=main` 的策略（ID `69637180`）。

[仓库 Environment 设置](https://github.com/samuelq800/econmind-os/settings/environments) ·
[GitHub 的 Environment 设置规则](https://docs.github.com/en/actions/deployment/targeting-different-environments/using-environments-for-deployment)

## 正式安装仍需绑定

1. 现行发布流程需出示已经获准发起此项安装的独立 GitHub 身份与授权记录。将该身份的
   GitHub 数字 ID 写入 `authorizedDispatcherId`。目前没有这项有效绑定，唯一
   评审人 `samuelq800` 不能发起此次工作流。发起人与本次原生评审必须由各自身份执行。
2. 独立确认项目 `vimksjrhaxdpnkvgsavz` 的受保护安装发布者和专用审计登录
   `world_v2_season1_audit_login`。仍需确认实际角色、有效权限以及受保护的生产
   凭据绑定。发布者和审计登录各自核验，只在受信发布记录引用绑定，避免携带凭据值。
3. 完成新增接线的审查后，将获准的 `main` 安装提交、两份 SQL 的 SHA-256、
   当前生产目录基线摘要、项目及身份关联到同一发布记录。完成这些核验后，由 owner
   提供仓库级变量 `WORLD_V2_SCOPED_READBACK_OWNER_BINDING`，并确认实际 Actions
   只读 token 能读取所需字段。同名 Environment 变量不得替换仓库级变量。

## 证据和执行条件

| 证据                 | 核验方式                                                                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 仓库、保护和当前分支 | 只读获取仓库身份、Environment、完整分支规则以及 `main` 当前 SHA。必须看到同一 Environment ID、严格的 `main` Branch 规则、准确的获委任数字 ID 和明示的禁止绕过状态。                                |
| 已验源代码和 SQL     | 固定查询旧的非生产运行 `47524389541` 当前已验 attempt 1 的终态、头提交 `619e0ec` 与作业列表。必须有成功的审查作业和跳过的发布作业。两份 SQL 及已审查的目录和渲染代码按字节校验。旧审查不重新调度。 |
| 新安装提交           | 仓库级 owner 记录锁定实际独立评审通过的提交；运行 API、`main`、检出的代码及工作流 SHA 同时匹配它。旧审查并不批准新增接线。                                                                         |
| 独立发起人           | 首次运行的 `GITHUB_ACTOR_ID`、REST `actor.id` 和 `triggering_actor.id` 都必须等于已核验的 `authorizedDispatcherId`，且与唯一评审人不同。                                                           |
| 本次真实审批         | 仅接受首次运行。受保护阶段重新只读核对 Environment 与发布绑定，再从该 run 的原生审批历史核对同一 Environment ID、获委任的 reviewer ID 和 `approved`。发起人自身的审批不通过。                      |

[Environment 只读 API](https://docs.github.com/en/rest/deployments/environments#get-an-environment) ·
[分支规则只读 API](https://docs.github.com/en/rest/deployments/branch-policies#list-deployment-branch-policies) ·
[原生审批历史](https://docs.github.com/en/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run)

仓库级绑定参考 [JSON 模板](templates/season1-scoped-readback-owner-binding.example.json)。
空值、内容变更、缺少委任、GitHub 返回 403/404、含未读取的其他分页或关键字段
无法验证时，前置作业不得输出 Environment 名称。云端 CLI 已看到 `can_admins_bypass`
和分支策略的 `type`。正式运行仍须用实际 Actions 只读 token 取得同样的字段。

## 模板边界和本地测试

[工作流模板](templates/install-world-v2-season1-scoped-readback.yml) 的前置作业
没有 `environment`，只使用 GitHub Actions 的只读 GitHub token。后继作业
必须获得成功结果和经过核验的名称，才会解析动态 Environment。受保护阶段
再次核对保护及 native 审批，再生成固定的 forward 安装 SQL。
没有 SQL 执行、回滚调度、Supabase 凭据、种子写入或运行激活步骤。

GitHub 以名称解析 Environment，预检与调度之间不存在原子“只引用既有 ID”
操作。即使预检通过，后来删除并同名重建仍是控制面变化。候选保持未注册；
正式发布接线还需防止该时间窗口内的配置变更。后继核验检测到变化时停止，
不可把它当作允许 GitHub 自动创建无保护 Environment 的方式。

```sh
node --test scripts/test-world-v2-season1-install-protection.mjs
```

无凭据夹具使用已读回的公开保护字段，发起人、安装提交和生产目录摘要使用合成值。
正式安装继续 HOLD，等候独立发起人、受保护的安装及审计身份的绑定和经审查的安装发布记录。
