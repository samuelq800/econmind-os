# Season 1 只读接口发布前保护接线

状态 **HOLD**。本分支只提供待审工作流模板、只读核验器和无凭据夹具。模板未进入
`.github/workflows`。它在完整核验后只生成安装事务文件，没有生产数据库调用。

## Samuel 可在本人 GitHub 会话核对的项

1. 在 `samuelq800/econmind-os` 的 Settings → Environments 核对计划使用的
   `supabase-production`。本次读回只见 `github-pages`。不得借发布作业创建
   Environment。个人仓的 Environment 设置由仓库 owner 操作。
2. 在现行授权流程明确委任可独立评审的真实 GitHub 用户后，才登记 Required reviewers。
   保留用户数字 ID 与委任记录，启用 Prevent self-review，关闭管理员绕过。
   当前候选没有指定评审人。
3. 在 Deployment branches and tags 选择 Selected branches and tags，只添加
   类型为 Branch 的 `main`。核对没有 Tag、通配符或额外分支。保留 Environment ID、
   规则 ID 及有效设置的受信读回。
4. 将独立评审通过的未来 OS 安装提交与两份 SQL 的 SHA-256、当前原目录的核验摘要、
   项目 `vimksjrhaxdpnkvgsavz` 和已登记审计登录
   `world_v2_season1_audit_login` 放入同一份发布记录。受保护发布者与独立审计身份
   分开核验。先有真实发布和账号绑定，才可让 owner 通过仓库级 Variables 提供
   `WORLD_V2_SCOPED_READBACK_OWNER_BINDING`。同名 Environment 变量不得替换它。

[仓库 Environment 设置](https://github.com/samuelq800/econmind-os/settings/environments) ·
[GitHub 的 Environment 设置规则](https://docs.github.com/en/actions/deployment/targeting-different-environments/using-environments-for-deployment)

## 证据和执行条件

| 证据                 | 核验方式                                                                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 仓库、保护和当前分支 | 只读获取仓库身份、Environment、完整分支规则以及 `main` 当前 SHA。必须看到同一 Environment ID、严格的 `main` Branch 规则、准确的获委任数字 ID 和明示的禁止绕过状态。                                |
| 已验源代码和 SQL     | 固定查询旧的非生产运行 `47524389541` 当前已验 attempt 1 的终态、头提交 `619e0ec` 与作业列表。必须有成功的审查作业和跳过的发布作业。两份 SQL 及已审查的目录和渲染代码按字节校验。旧审查不重新调度。 |
| 新安装提交           | 仓库级 owner 记录锁定实际独立评审通过的提交；运行 API、`main`、检出的代码及工作流 SHA 同时匹配它。旧审查并不批准新增接线。                                                                         |
| 本次真实审批         | 仅接受首次运行。受保护阶段重新只读核对 Environment 与发布绑定，再从该 run 的原生审批历史核对同一 Environment ID、获委任的 reviewer ID 和 `approved`。发起人自身的审批不通过。                      |

[Environment 只读 API](https://docs.github.com/en/rest/deployments/environments#get-an-environment) ·
[分支规则只读 API](https://docs.github.com/en/rest/deployments/branch-policies#list-deployment-branch-policies) ·
[原生审批历史](https://docs.github.com/en/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run)

仓库级绑定参考 [空白 JSON 模板](templates/season1-scoped-readback-owner-binding.example.json)。
空值、内容变更、缺少委任、GitHub 返回 403/404、含未读取的其他分页或关键字段
无法验证时，前置作业不得输出 Environment 名称。GitHub REST 文档的示例未展示
`can_admins_bypass`，分支规则列表的示例也未展示 `type`。如果实际获权读回
缺少这些字段，设置完成也不能通过这里的自动核验。需要经正式流程采纳的、具备
同等级只读验证能力的来源才可继续。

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

通过本地测试不会批准发布。正式接线还缺获委任 reviewer、可核实的保护读回、
经评审的新安装提交、保护绑定和现有生产发布者及审计身份的核验。保留 HOLD，
不调度任何生产运行。
