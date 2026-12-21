import { Download, Monitor } from "lucide-react";
import { downloads } from "@/lib/em-pet";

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
      </section>
    );
  return (
    <section id="em-pet" className="post-app" aria-label="EM-Pet downloads">
      <strong>
        <Monitor size={16} /> EM-Pet · {release}
      </strong>
      <p>
        {ready
          ? "Open EM-Pet, choose Sign in, then confirm the matching label in your browser. Your charms sync automatically and work offline."
          : "Bring a little snow to your desktop. This release uses Redeem."}
      </p>
      <div className="em-download">
        <a href={windows}>Windows x64 {ready ? "EXE" : "MSI"} ↓</a>
        {windowsZip && <a href={windowsZip}>Windows ZIP ↓</a>}
        <a href={mac}>macOS 14+ Universal ↓</a>
        <a href={notes}>Release notes</a>
      </div>
      <p>
        {ready
          ? "Check the release notes for signing details. Keep device protections enabled."
          : zh
            ? "此版本缺少 Windows 发布者签名和 Apple 公证。请保留系统防护。"
            : "No Windows publisher signature or Apple notarization. Keep device protections enabled."}
      </p>
      {syncPreview && (
        <details>
          <summary>Optional preview · EM-Pet {syncPreview.tag}</summary>
          <p>
            Open EM-Pet, choose Sign in, and confirm the matching label in your
            browser. Preview builds can be blocked. Check the release notes and
            keep device protections enabled.
          </p>
          <div className="em-download">
            <a href={syncPreview.windows}>Windows EXE ↓</a>
            <a href={syncPreview.zip}>Windows ZIP ↓</a>
            <a href={syncPreview.mac}>macOS ↓</a>
            <a href={syncPreview.notes}>Preview notes</a>
          </div>
        </details>
      )}
      <details>
        <summary>Optional preview · EM-Pet 1.1 Beta</summary>
        <div className="em-download">
          <a href={preview.win}>Windows ZIP ↓</a>
          <a href={preview.exe}>Windows EXE ↓</a>
          <a href={preview.mac}>macOS ↓</a>
          <a href={preview.notes}>Preview notes</a>
        </div>
        <p>
          {zh
            ? "Windows 可下载 EXE，或将 ZIP 全部解压。此预览版使用兑换码，不会自动降回稳定版 1.0。未经 Windows 发布者签名或 Apple 公证，系统可能会阻止运行，请保留防护。"
            : "Uses Redeem. On Windows, choose the EXE or Extract All for the ZIP. No Windows publisher signature or Apple notarization. Your system may block this preview. Keep device protections on. This preview won’t automatically downgrade to v1.0.0."}
        </p>
      </details>
    </section>
  );
}
