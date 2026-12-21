import { Download, Monitor } from "lucide-react";
import { downloads } from "@/lib/em-pet";

// Public release digests reported by GitHub. File identity does not certify a publisher.
const publishedFiles = [
  [
    "v1.0.0",
    "EM-Pet-macOS-Universal.zip",
    "6cf6cc2e9a234f265a7c9a0461bd40ba44cf03181a50f238d3d39a41e6ac3d88",
  ],
  [
    "v1.0.0",
    "EM-Pet-Windows-x64.msi",
    "c781c07150b10c7e266f1d0a6c4793157207c79e2184674e033c6024bcc4618e",
  ],
  [
    "v1.1.0-beta.1",
    "EM-Pet-macOS-Universal.zip",
    "4165804cf63d367f94f92c076768654437a7b6253b7745ea82c8916e3711dca7",
  ],
  [
    "v1.1.0-beta.1",
    "EM-Pet-Windows-x64.exe",
    "ae87b7dd90088c55d0be73600ad1f3746d6fa5fd2c0e96afcef3c89fc756f507",
  ],
  [
    "v1.1.0-beta.1",
    "EM-Pet-Windows-x64.zip",
    "c88d66ee66b22d8ee05ac24e307fd3ad3b4cdd44de064591bb5060435bcc8c0f",
  ],
] as const;
function Checksums({ tag, zh }: { tag: string; zh: boolean }) {
  const rows = publishedFiles.filter(([version]) => version === tag);
  if (!rows.length) return null;
  return (
    <details className="post-checksums">
      <summary>
        {zh ? "核对下载文件" : "Check the downloaded files"} · SHA-256
      </summary>
      <p>
        {zh
          ? "核对文件与 GitHub 发布记录是否一致。哈希值无法证明发布者身份。"
          : "Compare with the files on GitHub. A matching hash confirms file identity only."}
      </p>
      {rows.map(([, name, hash]) => (
        <p key={name}>
          {name}
          <br />
          <code dir="ltr">{hash}</code>
        </p>
      ))}
    </details>
  );
}

export function PetDownloads({
  compact = false,
  zh = false,
}: {
  compact?: boolean;
  zh?: boolean;
}) {
  const {
    mac,
    windows,
    notes,
    preview,
    syncPreview,
    ready,
    release,
    windowsZip,
  } = downloads();
  if (compact)
    return (
      <section aria-label="Download EM-Pet" className="post-download">
        <div className="post-actions">
          <a href={windows}>
            <Download size={15} /> Windows
          </a>
          <a href={mac}>
            <Download size={15} /> macOS
          </a>
        </div>
        <small>
          {ready
            ? "Open EM-Pet, choose Sign in and match the label in your browser."
            : "EM-Pet 1.0 · Claim your charm, then use your medal wall code."}
        </small>
        <small>
          Windows x64 · macOS 14+ ·{" "}
          {ready
            ? "Check the release notes for signing details."
            : "Unsigned on Windows. No Apple notarization."}{" "}
          Keep device protections on.
        </small>
        {syncPreview && (
          <small>
            <a href={syncPreview.notes}>
              Optional browser sign-in · {syncPreview.tag} ↗
            </a>
          </small>
        )}
      </section>
    );
  return (
    <section id="em-pet" className="post-app" aria-label="EM-Pet downloads">
      <strong>
        <Monitor size={16} /> EM-Pet · {zh ? "稳定版" : "Stable"} · {release}
      </strong>
      <p>
        {ready
          ? "Open EM-Pet, choose Sign in, then confirm the matching label in your browser. Your charms sync automatically and work offline."
          : zh
            ? "把雪夜带回桌面。此版本使用勋章墙兑换码。"
            : "Bring a little snow to your desktop. This release uses Redeem."}
      </p>
      <div className="em-download">
        <a href={windows}>Windows x64 {ready ? "EXE" : "MSI"} ↓</a>
        {windowsZip && <a href={windowsZip}>Windows ZIP ↓</a>}
        <a href={mac}>macOS 14+ Universal ↓</a>
        <a href={notes}>
          {zh ? "在 GitHub 查看官方发布" : "Official GitHub release"}
        </a>
      </div>
      <p>
        {ready
          ? "Check the release notes for signing details. Keep device protections enabled."
          : zh
            ? "此版本缺少 Windows 发布者签名和 Apple 公证。请保留系统防护。"
            : "No Windows publisher signature or Apple notarization. Keep device protections enabled."}
      </p>
      <Checksums tag={release} zh={zh} />
      {syncPreview && (
        <details className="post-sync-preview">
          <summary>
            {zh
              ? "浏览器登录 · 自愿试用"
              : "Browser sign-in · Optional preview"}{" "}
            · EM-Pet {syncPreview.tag}
          </summary>
          <p>
            {zh
              ? "打开 EM-Pet，选择 Sign in，在系统浏览器核对八位标识后确认。已同步的桌宠可离线使用。"
              : "Open EM-Pet and choose Sign in. Confirm the eight characters in your browser. Synced pets stay available offline."}
          </p>
          <p>
            {zh
              ? "Windows 便携包未签发布者证书。macOS 仅有本地完整性签名，未经 Apple 公证。保留系统防护。此预览版不会自动降回 1.0。"
              : "Windows has no publisher signature. macOS has an ad hoc signature without Apple notarization. Keep device protections on. This preview won’t automatically downgrade to 1.0."}
          </p>
          <div className="em-download">
            <a href={syncPreview.windows}>Windows EXE ↓</a>
            <a href={syncPreview.zip}>Windows ZIP ↓</a>
            <a href={syncPreview.mac}>macOS ↓</a>
            <a href={syncPreview.notes}>
              {zh ? "发布说明与校验值" : "Release notes and checksums"}
            </a>
          </div>
          <Checksums tag={syncPreview.tag} zh={zh} />
        </details>
      )}
      <details className="post-preview">
        <summary>
          {zh ? "自愿试用" : "Optional preview"} · EM-Pet 1.1 Beta
        </summary>
        <div className="em-download">
          <a href={preview.win}>Windows ZIP ↓</a>
          <a href={preview.exe}>Windows EXE ↓</a>
          <a href={preview.mac}>macOS ↓</a>
          <a href={preview.notes}>Preview notes</a>
        </div>
        <Checksums tag="v1.1.0-beta.1" zh={zh} />
        <p>
          {zh
            ? "Windows 可下载 EXE，或将 ZIP 全部解压。此预览版使用兑换码，不会自动降回稳定版 1.0。未经 Windows 发布者签名或 Apple 公证，系统可能会阻止运行，请保留防护。"
            : "Uses Redeem. On Windows, choose the EXE or Extract All for the ZIP. No Windows publisher signature or Apple notarization. Your system may block this preview. Keep device protections on. This preview won’t automatically downgrade to v1.0.0."}
        </p>
      </details>
    </section>
  );
}
