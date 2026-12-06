# Season 1 只读接口发布前保护接线

状态 **HOLD**。待审工作流模板位于 `docs/templates`，完成保护和原生审批核验后只生成
事务文件。独立的执行器仅接受标记为一次性的原生 PostgreSQL 容器。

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
   仓库级 `WORLD_V2_SCOPED_READBACK_MANIFEST` 对应一次安装或回滚。它固定仓库与
   `main` 提交、Environment ID、项目与数据库、World/Seed/完整指纹、目录基线、
   两份 SQL 指纹、安装登录、审计登录、三个身份/目标绑定引用和有效期限。所有者绑定
   中的 `authorizedManifestSha256`、发起参数 `manifest_sha256` 和 GitHub run 名称
   必须匹配同一份清单。回滚使用另一份清单及其本次原生审批。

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
再次核对保护及原生审批，再渲染清单指明的安装或回滚事务。候选没有生产数据库传输。

GitHub 以名称解析 Environment，预检与调度之间不存在原子“只引用既有 ID”
操作。即使预检通过，后来删除并同名重建仍是控制面变化。候选保持未注册；
正式发布接线还需防止该时间窗口内的配置变更。后继核验检测到变化时停止，
不可把它当作允许 GitHub 自动创建无保护 Environment 的方式。

```sh
node --test scripts/test-world-v2-season1-install-protection.mjs
WORLD_SEED_READBACK_FIXTURE_ROOT=/path/to/econmind-os-world-simulation \
  node --test scripts/test-world-v2-season1-isolated-installer.mjs
```

第二条命令使用本机缓存的固定 Docker PostgreSQL 镜像、固定 World fixture 提交和两个随机
SCRAM 口令，调用实际 `--isolated render|apply|reconcile|readback` 入口。执行器只读取
一次性无网络容器，安装会话和独立审计会话各自验证实际登录。夹具票据用于隔离测试，
生产审批仍以 GitHub 原生记录和已核验的生产绑定为准。

- `render` 回执只记录渲染和摘要。`apply` 在执行前以排他创建的本地日志登记一次尝试，
  在同一事务校验安装身份、批准期限及事务前后目录。只有 COMMIT 之后的固定回执才
  确认数据库应答；错误、断线或回执不符均进入 HOLD。保留原日志以阻止相同操作重试。
- `reconcile` 使用安装者的只读会话查看实际目录与固定基线。读到目标目录状态只能证明
  当前状态，无法单凭该状态归因某次执行。只读调和不会重新提交安装，也不会自动回滚。
- `readback` 使用另一条审计登录连接。限定范围内的 `OBSERVED` 只证实授权可见的 World
  元数据。准入和运行开关在该接口中仍为 `UNKNOWN`，正式开局需要各自的独立证据。

## 分段所有权方案的隔离回执

PostgreSQL 17 要求非超管能够 `SET ROLE` 到新所有者才能转移函数所有权；非超管用
`CREATEROLE` 创建角色还会得到由引导超管授予的管理成员关系。原 SQL、函数正文与
原 `INSTALLED_EXACT` 目录断言继续固定。隔离清单用 `stagedSchemaOwner` 和
`stagedPlanSha256` 绑定分段权限方案，生产模板的清单校验拒绝这个变体。
[函数所有权](https://www.postgresql.org/docs/17/sql-alterfunction.html) · [角色创建](https://www.postgresql.org/docs/17/role-attributes.html)

| 阶段       | 隔离执行身份与精确验收                                                                                                                                                                                                                                                                                                            |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 预配置     | 一次性管理夹具在保护事务内预建无登录定义者，将原函数的所有权交给它，固定函数 ACL。独立审计登录无接口 schema 的 `USAGE`，定义者无 World schema 访问、World 读写权限或成员关系。验证 `UNINSTALLED → PREPARED_EXACT`，World 目录基线摘要相同。                                                                                       |
| 安装       | 受限发布登录在隔离管理链授予的短时维护窗口内继承范围明确的对象权限，无 `CREATEROLE`、数据库 `CREATE`、`SET ROLE`、管理选项或其他成员关系。它只在固定事务内加上必要列权限、两条既有 FORCE RLS 表的选定 World 策略和审计 schema 的 `USAGE`。保留原安装精确断言，验证 `PREPARED_EXACT → INSTALLED_EXACT`。窗口结束撤销临时成员关系。 |
| 独立读回   | 独立 SCRAM 审计会话调用原函数，真实 PostgreSQL 读回夹具的 H0 和固定指纹 `EXACT`。这是对夹具中已存指纹的核验。审计登录无 World 直接读写权限。                                                                                                                                                                                      |
| 回滚并清理 | 另经批准的回滚在同一事务撤销审计 schema 的 `USAGE`、World 列权限和选定 World 策略，恢复 `PREPARED_EXACT`，保留无法读取世界数据的休眠函数。独立审计连接验证接口不可达，同一会话的旧预备语句也不能读回。管理夹具随后非级联删除休眠函数、schema 与定义者，复核原目录 `UNINSTALLED` 的完全相同摘要。审计登录和种子行仍保留。          |

原生测试还构造了一次事前目录匹配、执行过程中缺少必要授权的失败事务。失败后仍为同一
`PREPARED_EXACT`，临时窗口收回，审计登录、定义者、发布者和维护角色均无遗留成员关系。
PostgreSQL 对 schema `USAGE` 的撤销无法单独阻止已解析对象的旧语句。该方案在同一
事务中撤销底层读权和策略，测试覆盖同一连接跨事务的旧预备语句。
[schema 权限语义](https://www.postgresql.org/docs/17/ddl-priv.html#DDL-PRIV)

## 发布进程失联时的维护窗口

在现有分段设计中，管理会话和受限发布会话各自使用独立连接。原生 PostgreSQL 验证了
管理事务中的未提交成员授予对另一条发布连接不可见，因此把授权和回收放在同一个管理
事务内无法给独立发布者提供执行窗口。事务级服务端代理可以用固定例程代办 DDL，从设计
上省去发布登录的临时成员关系，但需要增加一条持久、可执行的特权入口和独立的授权校验，
不在本候选中实施。普通角色成员关系没有自动到期；`VALID UNTIL` 只限密码生效期。
[事务可见性](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED)
· [成员授权](https://www.postgresql.org/docs/17/sql-grant.html)
· [密码有效期](https://www.postgresql.org/docs/17/sql-createrole.html)

新增演练沿用现有的一次性 PostgreSQL 17.12 夹具。独立管理会话预先设定 12 秒硬截止，
在截止前 3 秒启动回收。发布进程在实际 COMMIT 后、收到应答前被强制终止；管理者读回
临时成员关系此时仍有效。管理会话先提交 `REVOKE`，再仅终止该数据库中专用发布者的
既有客户端连接，并在硬截止前核实成员关系归零。旧发布会话被切断，原登录可重连但不能
获取维护锁，同一审计会话保持可用。恢复只用 CLI 只读对账，辨认出 `INSTALLED_EXACT`；
同一尝试日志拒绝再次执行。该窗口覆盖仅在隔离目标上运行。 [终止后端的权限与超时](https://www.postgresql.org/docs/17/functions-admin.html#FUNCTIONS-ADMIN-SIGNAL)

```sh
WORLD_SEED_READBACK_FIXTURE_ROOT=/path/to/econmind-os-world-simulation \
  node --test --test-name-pattern 'independent supervisor' scripts/test-world-v2-season1-isolated-installer.mjs
```

## 数据库跨截止时间重启

OS 主线的 `20260901010000_expire_live_world_anonymous_users.sql` 和
`20260804000000_world_governance_continuous_upgrade.sql` 采用 `pg_cron`。对目标项目
`vimksjrhaxdpnkvgsavz`，现有获授权的只读证据未覆盖扩展和调度器状态、作业执行角色、
最近运行状态，均记为 `UNKNOWN`。登记目录回执只覆盖原有目录范围。本次未扩大该入口、
查询作业命令或触发生产工作流。 [登记目录回执](https://github.com/samuelq800/econmind-os/actions/runs/47516953835)

在新的 PostgreSQL 17.12 夹具中，先提交临时成员关系，再在授权截止前关闭数据库。
截止后保留同一数据卷启动，按 PostgreSQL 系统标识与启动时钟验证为同一数据库的真实重启。
尚未启动任何监管或 cron 回收。结果如下。

| 恢复窗口中的检查                                   | 数据库实绩                                                                                    |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 在到期前由正常入口生成、到期后才送达的固定安装事务 | 数据库返回 `SCOPED_RELEASE_APPROVAL_EXPIRED`，未生成 COMMIT 回执，目录仍为 `PREPARED_EXACT`。 |
| 原已提交的维护成员与所继承的对象管理权             | 授权仍有效，发布登录仍能执行测试表的无净变化 DDL。测试事务当即回滚，目录摘要精确未变。        |

```sh
WORLD_SEED_READBACK_FIXTURE_ROOT=/path/to/econmind-os-world-simulation \
  node --test --test-name-pattern 'restart after expiry' scripts/test-world-v2-season1-isolated-installer.mjs
```

**当前维护授权方案不能上线。** 数据库内的批准期限只约束经过该门槛的事务。普通成员
关系跨重启保留，已失效的发布登录仍具备继承的 DDL 权限。即便目标项目日后证实具有
`pg_cron`，定时清理也无法保证服务恢复时立即拒绝这类写入。
[Supabase Cron 状态来源](https://supabase.com/docs/guides/cron)
· [PostgreSQL 成员授权](https://www.postgresql.org/docs/17/sql-grant.html)

## 受信迁移身份直接执行

新的正向候选丢弃外部发布登录的临时维护授权。一次性夹具先预配置原 NOLOGIN 审计定义者和
休眠的固定函数。安装与回滚由已经拥有所需对象权限的专用迁移登录直接执行。该登录没有
超管、数据库 CREATE、CREATEROLE、BYPASSRLS 或额外角色成员关系。外部发布登录只保留
既有非维护读取权限，从未取得迁移凭据、对象所有权或维护成员关系。

独立签发登录写入受保护的审批记录，绑定集群标识、数据库、项目、World/Seed 和指纹、
SQL 与控制合约哈希、动作、提交、目录基线和有效期限。迁移登录能读取并锁定审批表，
不能修改审批。一次事务取得现有 World 锁和审批锁，核实实际数据库会话、精确审批及
服务器 `clock_timestamp()`，执行固定 SQL，核对精确目录和零额外成员，再写入同事务回执。
延期约束触发器在 COMMIT 边界重新核验签发者、期限和成员关系。只读独立审计继续走原函数。
[PostgreSQL 延期约束触发器](https://www.postgresql.org/docs/17/sql-createtrigger.html)

```sh
WORLD_SEED_READBACK_FIXTURE_ROOT=/path/to/econmind-os-world-simulation \
  node --test --test-name-pattern 'trusted direct migration' scripts/test-world-v2-season1-isolated-installer.mjs
```

新增的 PostgreSQL 17.12 演练实际提交安装和回滚，独立审计返回夹具的 `H0 / EXACT`。
错误绑定、错误集群和过期审批由数据库拒绝。最后一条写语句完成后暂停到审批过期，
COMMIT 仍失败，目录和回执一起回滚。另一笔回滚事务断线后，在截止过后启动同一
数据库，期间没有启动监管；原发布账号重连仍无法执行所有者 DDL。最终清理后目录摘要
与原值完全一致，未留下额外成员。

**生产继续 HOLD。** 隔离签发记录和控制表仅验证数据库合同。仍需证明现有 Supabase
有独立于外部 runner 的受信迁移执行端，已经获准持有对应对象所有权、范围限于指定列的
授权能力、目录锁与集群身份读回权限，并且只允许提交审核后的固定事务。还需独立签发
身份及受保护的审批和回执绑定、预配置与清理授权、实际目标和目录证据。此候选未注册
工作流，也没有真实数据库或管理 API 传输。持久临时成员关系的旧方案继续作为反例保留。
