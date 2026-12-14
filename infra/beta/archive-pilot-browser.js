const prefix = "/beta/archive/";
const form = document.querySelector("#new-activity");
const list = document.querySelector("#activities");
const status = document.querySelector("#status");
let busy = false;
let draft;
async function call(path, method = "GET", payload, headers = undefined) {
  const response = await fetch(prefix + path, {
    method,
    cache: "no-store",
    redirect: "error",
    headers:
      headers ?? (payload ? { "content-type": "application/json" } : undefined),
    body: headers ? payload : payload ? JSON.stringify(payload) : undefined,
  });
  if (!response.ok)
    throw new Error(
      response.status === 404 || response.status === 401
        ? "记录不可用，或 Beta 登录已过期。"
        : "请求未成功，请刷新档案后核对已保存的版本。",
    );
  return response.json();
}
function add(parent, tag, label) {
  const el = document.createElement(tag);
  el.textContent = label;
  parent.append(el);
  return el;
}
function button(parent, label, action) {
  const el = add(parent, "button", label);
  el.type = "button";
  el.addEventListener("click", () => void run(action));
  return el;
}
async function refresh() {
  const { records, files, actor } = await call("list");
  list.replaceChildren();
  if (!records.length) add(list, "p", "暂无可见活动。");
  for (const r of records) {
    const card = add(list, "article", "");
    add(card, "h2", r.title || "未命名活动");
    add(
      card,
      "p",
      [r.activity_date, r.school_name, r.city, r.participant_count]
        .filter((v) => v !== null && v !== undefined && v !== "")
        .join(" · "),
    );
    add(card, "p", r.notes ?? "");
    add(
      card,
      "p",
      r.visibility === "league" ? "已向获准测试成员分享" : "仅自己可见",
    );
    const attachments = files.filter((f) => f.record_id === r.id);
    for (const f of attachments) {
      const row = add(card, "p", f.display_name + " ");
      if (f.state === "ready") {
        const link = add(row, "a", "下载已核验附件");
        link.href = prefix + "files/" + encodeURIComponent(f.id);
        link.download = f.display_name;
      } else {
        add(row, "span", f.state === "pending" ? "待核验" : "未获批准");
      }
    }
    if (r.owner_id !== actor) continue;
    if (r.visibility === "league") {
      button(card, "撤回为私有", async () => {
        await call("withdraw", "POST", { id: r.id });
        return "已撤回。";
      });
    } else if (
      attachments.length &&
      attachments.every((f) => f.state === "ready")
    ) {
      const label = add(card, "label", "");
      const check = add(label, "input", "");
      check.type = "checkbox";
      label.append(" 我有权分享这些测试材料。");
      const share = button(card, "分享", async () => {
        if (!check.checked) return "请先确认分享权限。";
        await call("save", "POST", {
          id: r.id,
          version: r.version,
          title: r.title,
          activityDate: r.activity_date,
          schoolName: r.school_name,
          city: r.city,
          notes: r.notes,
          count: r.participant_count,
          visibility: "league",
          authorizedShare: true,
        });
        return "已分享。";
      });
      share.disabled = true;
      check.addEventListener("change", () => {
        share.disabled = !check.checked;
      });
    }
  }
}
async function run(action) {
  if (busy) return;
  busy = true;
  status.textContent = "";
  try {
    const message = await action();
    await refresh();
    status.textContent = message;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
  }
}
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const files = data.getAll("file").filter((file) => file instanceof File && file.name);
  if (files.length > 15 || files.some((file) => !file.size || file.size > 6 * 1024 * 1024)) {
    status.textContent = "请选择不超过 15 个非空附件，每件不超过 6 MiB。";
    return;
  }
  void run(async () => {
    // No automatic retry of a storage write with an uncertain outcome.
    draft ??= await call("create", "POST");
    const saved = await call("save", "POST", {
      id: draft.id,
      version: draft.version,
      title: data.get("title"),
      activityDate: data.get("date") || null,
      schoolName: data.get("school") || null,
      city: data.get("city") || null,
      notes: data.get("notes") || null,
      count: data.get("count") === "" ? null : Number(data.get("count")),
      visibility: "private",
    });
    // The record is already saved. Never create a second record or retry a
    // reservation automatically if a write acknowledgment is lost.
    draft = undefined;
    form.reset();
    let version = saved.version;
    let uploaded = 0;
    for (const file of files) {
      let result;
      try {
        result = await call("upload", "POST", file, {
          "content-type": file.type || "application/octet-stream",
          "x-archive-name": encodeURIComponent(file.name),
          "x-archive-id": saved.id,
          "x-archive-version": String(version),
        });
      } catch {
        return "活动已私有保存。已收到 " + uploaded + "/" + files.length +
          " 个附件回执；请核对该活动，不要重复提交。";
      }
      if (result.recordVersion !== version + 1) {
        return "活动已私有保存。附件版本回执不一致，请核对该活动，不要重复提交。";
      }
      version = result.recordVersion;
      uploaded++;
    }
    return files.length ? "已私有保存。附件待核验。" : "已私有保存。";
  });
});
document
  .querySelector("#refresh")
  .addEventListener("click", () => void run(async () => "已刷新。"));
void run(async () => "档案已加载。");
