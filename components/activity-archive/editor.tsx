"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { FilePlus2, X } from "lucide-react";
import {
  accept,
  validateFile,
  type Activity,
  type Fields,
} from "@/lib/activity-archive/client";
import {
  localArchiveDate,
  suggestedTitle,
} from "@/lib/activity-archive/suggestions";
import s from "./archive.module.css";

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-label={title}
    >
      <header className={s.dialogHeader}>
        <h2>{title}</h2>
        <button
          className={s.icon}
          type="button"
          onClick={onClose}
          aria-label="Close"
        >
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export const fileHelp =
  "JPG, PNG, WebP, HEIC, HEIF, MP4, WebM, MOV, PDF, DOCX, PPTX, XLSX, TXT or CSV. Up to 50 MB per file. A lower project limit may apply.";

export function Editor({
  activity,
  onClose,
  onSave,
}: {
  activity?: Activity;
  onClose: () => void;
  onSave: (fields: Fields, files: File[]) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState(activity?.title);
  const [initialDate] = useState(
    () => activity?.date ?? localArchiveDate(new Date()),
  );
  const close = () => {
    if (!saving) onClose();
  };
  function pick(next: File[]) {
    try {
      next.forEach(validateFile);
      setFiles([...files, ...next]);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    if (!field("title")) {
      setError("Add a title for this activity.");
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          title: field("title"),
          date: field("date"),
          school: field("school"),
          venue: field("venue"),
          attendance: field("attendance") ? Number(field("attendance")) : null,
          notes: field("notes"),
        },
        files,
      );
    } catch {
      setError(
        "Could not confirm the save. Refresh your archive before trying again.",
      );
      setSaving(false);
    }
  }
  return (
    <Modal title={activity ? "Edit activity" : "New activity"} onClose={close}>
      <form onSubmit={save}>
        <fieldset disabled={saving} className={s.form}>
          <div className={s.wide}>
            <label className={s.picker}>
              <FilePlus2 size={18} />
              Add photos, videos or documents
              <input
                type="file"
                multiple
                accept={accept}
                onChange={(e) => {
                  pick(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </label>
            {!activity && (
              <p className={s.hint}>
                Just a video? Choose it and save. You can edit the suggested
                title and add details later.
              </p>
            )}
            <p className={s.hint}>{fileHelp}</p>
            {files.map((file, i) => (
              <div className={s.file} key={i}>
                <span>{file.name}</span>
                <button
                  type="button"
                  className={s.icon}
                  aria-label={"Remove " + file.name}
                  onClick={() => setFiles(files.filter((_, n) => i !== n))}
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
          <label className={s.wide}>
            Activity title
            <input
              required
              name="title"
              maxLength={150}
              value={title ?? suggestedTitle(files[0]?.name)}
              onChange={(event) => setTitle(event.currentTarget.value)}
              placeholder="Choose a file or enter a title"
            />
          </label>
          <label>
            Archive date
            <input
              type="date"
              name="date"
              required
              min="0001-01-01"
              max="9999-12-31"
              defaultValue={initialDate}
            />
          </label>
          <label>
            Attendance <span>Optional</span>
            <input
              name="attendance"
              type="number"
              min="0"
              max="2147483647"
              step="1"
              defaultValue={activity?.attendance ?? ""}
              placeholder="Number of participants"
            />
          </label>
          <p className={s.wide + " " + s.hint}>
            {activity ? "" : "The date defaults to today. You can change it. "}
            Archive dates and attendance are excluded from official totals.
          </p>
          <label>
            School or group <span>Optional</span>
            <input
              name="school"
              maxLength={150}
              defaultValue={activity?.school}
            />
          </label>
          <label>
            Location <span>Optional</span>
            <input
              name="venue"
              maxLength={200}
              defaultValue={activity?.venue}
            />
          </label>
          <label className={s.wide}>
            Notes <span>Optional</span>
            <textarea
              name="notes"
              maxLength={5000}
              rows={3}
              defaultValue={activity?.notes}
              placeholder="Highlights, decisions or reflections"
            />
          </label>
          <p className={s.wide + " " + s.hint}>
            {activity?.recipients.length
              ? "Saving changes ends existing shares. You can approve them again after saving."
              : "Private by default. Only include materials you have permission to store."}
          </p>
          {error && (
            <p className={s.wide + " " + s.error} role="alert">
              {error}
            </p>
          )}
          <div className={s.wide + " " + s.actions}>
            <button className={s.secondary} type="button" onClick={close}>
              Cancel
            </button>
            <button className={s.primary} type="submit">
              {saving ? "Saving…" : activity ? "Save changes" : "Save activity"}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
