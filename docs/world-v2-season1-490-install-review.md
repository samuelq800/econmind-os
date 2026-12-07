# World Season 1 历史开局来源安装评审

OS 的现有 World V2 渲染器提供 `--review-season1-simulation`。该入口从干净的官方 World checkout 读取固定 Git 对象，对照 23 项基线迁移、490 条 JSONL、转换清单和三份提案 SQL 的校验和。它输出按依赖排序的元数据与摘要。既有 World V2 历史安装和恢复仍使用各自的固定版本。 [World #222](https://github.com/samuelq800/econmind-os-world-simulation/pull/222)

```sh
WORLD_V2_RELEASE_SOURCE_ROOT=/absolute/path/to/pinned-world-checkout \
  node scripts/render-world-v2-release-query.mjs --review-season1-simulation
```

| 顺序 | 提案                                | 事务边界                                              |
| ---- | ----------------------------------- | ----------------------------------------------------- |
| 1    | `runtime-read-binding-storage`      | 由 OS 外层事务封装                                    |
| 2    | `runtime-admission-publication`     | 原件与剥离外层 `BEGIN`／`COMMIT` 后的正文分别计算摘要 |
| 3    | `season1-opening-simulation-source` | 原件与剥离外层 `BEGIN`／`COMMIT` 后的正文分别计算摘要 |

评审从格式与 SQL 提案目录修复后的 `2ffc365c161f0f30dd832b056ed1431ce10adf83` 取源。与原评审提交 `7978e08d` 相比，转换清单、490 条 JSONL 和三份提案 SQL 的字节摘要一致。正式登记字段 `season1SimulationInstallRegistration` 保持空值，等待 Lagesan（GitHub ID `134145263`）对精确 head 的独立批准和实际合并。GitHub 的预览合并 SHA 无法通过。后续登记还须核实最终合并提交位于 World `main` 历史中，且合并树中的固定文件匹配评审摘要。

受保护发布集成需要通过以下证据检查。

- 对同一 OS `main` 提交和首次运行验证既有 `supabase-production` 环境、唯一评审人、自审及绕过禁止、独立发起人和精确清单摘要原生批准。
- 取得经 TLS 校验的目标项目及数据库读回。该回执须对应同一运行和精确 H0 种子，确认版本和序列为 `0/0`、未准入、赛钟关闭，并逐项确认本三步计划的目录前置。混合或未知安装状态需要重新核对。
- 绑定已核实且彼此独立的安装者和只读审计身份，以及包含目录/H0 守卫与原子账本的审查过的外层事务、预期目录摘要和回滚引用。使用独立会话读回实际安装目录。未知提交须先核验回执。

本候选只有评审入口和失败关闭的证据验证器。即使测试中的完整观测都匹配，结果仍为 `EVIDENCE_MATCHED_REVIEW_ONLY`，而且没有 SQL 输出或数据库传输。CI 从固定 World 提交取源并使用合成审批与目录观测核对拒绝路径。正式接入的首个依赖是 World 的独立评审和真实合并，其后才能锁定 OS 安装版本、受信环境批准和目标回执。

## 前向候选登记门槛

原 #222 的不可变来源仍可用于历史只读重放。生产预检须使用最终
登记的前向纠正 PR、审查头和该 PR 的编号 scope 摘要。OS 核对
已采纳的 World #223 规则在候选历史中、仓主原生评审提名、独立
评审绑定的 scope、声明且适用的强制检查均早于审批、审批早于合并、
旧审批记录保留以及审查树和最终合并树相同。缺任一项即拒绝。

本变更仍将生产登记保持为空。OS #163 的合并事件无原生批准记录，
后续代码审查应覆盖继承的生产入口及本次前向证据校验。正式目标、
H0、运行环境批准、独立发起人、受限安装和写入角色、审计身份及
受信签发仍由现有正式流程验证。
