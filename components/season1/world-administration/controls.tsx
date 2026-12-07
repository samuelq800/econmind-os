"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import registry from "@/lib/season1/world-administration-registry.json";
import {
  parseWorldAdministrationCsv,
  worldAdministrationCsv,
} from "@/lib/season1/world-administration-csv";
import {
  changeWorldAdministration,
  searchWorldAccounts,
  type Account,
  type Administration,
  type BatchResult,
  type Change,
  type ChangeRow,
} from "@/lib/supabase/season1-world-administration";
import {
  actions,
  describeChange,
  explainActionError,
  templates,
} from "./actions";
import s from "./administration.module.css";

export const countries = registry.countries;
export const offices = registry.offices;
export const countryNames = new Map(
  countries.map(({ code, name }) => [code, name]),
);
export const officeNames = new Map(offices.map(({ id, name }) => [id, name]));
export const roleNames = {
  supreme: "Supreme Administrator",
  administrator: "World Administrator",
  observer: "World Observer",
};
export const human = (str: string | null | undefined) =>
  !str
    ? "—"
    : str.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export function formatDate(str: string | null | undefined) {
  return str && Number.isFinite(Date.parse(str))
    ? new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(new Date(str)) + " UTC"
    : "Not set";
}
export function download(name: string, contents: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF", contents], { type: "text/csv;charset=utf-8" }),
  );
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
export function Badge({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: "good" | "issue";
}) {
  return (
    <span className={`${s.badge} ${tone ? s[tone] : ""}`}>{children}</span>
  );
}

export function Modal({
  title,
  children,
  close,
  drawer,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`${s.dialog} ${drawer ? s.drawer : ""}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className={s.dialogHeader}>
        <h3 id={id}>{title}</h3>
        <Button
          variant="ghost"
          size="sm"
          type="button"
          aria-label="Close dialog"
          onClick={close}
        >
          <X size={17} />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export function DefinitionList({ data }: { data: [string, ReactNode][] }) {
  return (
    <dl className={s.detailList}>
      {data.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export type GridRow = {
  id: string;
  label: string;
  values: (string | number)[];
  tags: string[];
  search?: string;
  exportId?: string;
};
export function DataGrid({
  type,
  columns,
  rows,
  query,
  filter,
  changeQuery,
  changeFilter,
  filters,
  open,
  canExport,
  exportRecords,
  onBatch,
}: {
  type: string;
  columns: string[];
  rows: GridRow[];
  query: string;
  filter: string;
  changeQuery: (value: string) => void;
  changeFilter: (value: string) => void;
  filters: [string, string][];
  open: (id: string) => void;
  canExport: boolean;
  exportRecords?: (
    ids: string[],
  ) => readonly (readonly (string | number | boolean | null)[])[] | null;
  onBatch?: (ids: string[]) => void;
}) {
  const [sort, setSort] = useState({ index: 0, ascending: true });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const matched = rows
    .filter((row) => !filter || row.tags.includes(filter))
    .filter((row) =>
      [row.label, ...row.values, row.search]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    );
  const ordered = [...matched].sort((a, b) => {
    const x = sort.index === 0 ? a.label : a.values[sort.index - 1];
    const y = sort.index === 0 ? b.label : b.values[sort.index - 1];
    const compare =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), "en", { numeric: true });
    return compare * (sort.ascending ? 1 : -1);
  });
  const pageSize = 25;
  const last = Math.max(0, Math.ceil(ordered.length / pageSize) - 1);
  const current = Math.min(page, last);
  const visible = ordered.slice(current * pageSize, (current + 1) * pageSize);
  const active = selected.filter((id) => matched.some((row) => row.id === id));
  const allVisible =
    visible.length > 0 && visible.every((row) => active.includes(row.id));
  const selectedRows = active.length
    ? ordered.filter((row) => active.includes(row.id))
    : ordered;
  return (
    <>
      <div className={s.toolbar}>
        <label>
          Search {type.toLowerCase()}
          <input
            value={query}
            type="search"
            onChange={(event) => {
              setPage(0);
              changeQuery(event.target.value);
            }}
          />
        </label>
        {filters.length > 0 && (
          <label>
            Filter
            <select
              value={filter}
              aria-label="Filter"
              onChange={(event) => {
                setPage(0);
                changeFilter(event.target.value);
              }}
            >
              <option value="">All records</option>
              {filters.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {canExport && (
          <Button
            variant="secondary"
            disabled={!selectedRows.length}
            onClick={() =>
              download(
                `season-1-${type.toLowerCase().replaceAll(" ", "-")}.csv`,
                worldAdministrationCsv(
                  exportRecords?.(selectedRows.map((row) => row.id)) ?? [
                    ["Reference", ...columns],
                    ...selectedRows.map((row) => [
                      row.exportId ?? row.id,
                      row.label,
                      ...row.values,
                    ]),
                  ],
                ),
              )
            }
          >
            <Download size={15} aria-hidden="true" />
            {active.length
              ? `Export ${active.length} selected`
              : "Export filtered CSV"}
          </Button>
        )}
        {onBatch && (
          <Button
            variant="secondary"
            disabled={!active.length}
            onClick={() => onBatch(active)}
          >
            Review selected
          </Button>
        )}
      </div>
      <div className={s.panel}>
        <div className={s.scroll} tabIndex={0} role="region" aria-label={type}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="Select all on this page"
                    disabled={!visible.length}
                    checked={allVisible}
                    onChange={() =>
                      setSelected(
                        allVisible
                          ? selected.filter(
                              (id) => !visible.some((row) => row.id === id),
                            )
                          : [
                              ...new Set([
                                ...selected,
                                ...visible.map((row) => row.id),
                              ]),
                            ],
                      )
                    }
                  />
                </th>
                {columns.map((column, index) => (
                  <th
                    key={column}
                    scope="col"
                    aria-sort={
                      sort.index !== index
                        ? "none"
                        : sort.ascending
                          ? "ascending"
                          : "descending"
                    }
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSort({
                          index,
                          ascending:
                            sort.index === index ? !sort.ascending : true,
                        })
                      }
                    >
                      {column}
                      {sort.index === index &&
                        (sort.ascending ? (
                          <ArrowUp aria-hidden="true" size={12} />
                        ) : (
                          <ArrowDown aria-hidden="true" size={12} />
                        ))}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.label}`}
                      checked={active.includes(row.id)}
                      onChange={() =>
                        setSelected(
                          active.includes(row.id)
                            ? selected.filter((id) => id !== row.id)
                            : [...selected, row.id],
                        )
                      }
                    />
                  </td>
                  <td>
                    <button type="button" onClick={() => open(row.id)}>
                      {row.label}
                    </button>
                  </td>
                  {row.values.map((value, index) => (
                    <td key={index}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && (
            <p className={`${s.muted} ${s.pad}`} role="status">
              No records match these filters.
            </p>
          )}
        </div>
        <div className={s.pagination}>
          <span className={s.muted}>
            {ordered.length
              ? `${current * pageSize + 1}–${Math.min(ordered.length, (current + 1) * pageSize)} of ${ordered.length}`
              : "0 records"}
          </span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft size={15} />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={current === last}
              onClick={() => setPage(current + 1)}
              aria-label="Next page"
            >
              <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

function AccountPicker({
  label,
  value,
  change,
  data,
}: {
  label: string;
  value: string;
  change: (id: string) => void;
  data: Administration;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Account[]>();
  const [chosen, setChosen] = useState<Account>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function search() {
    setLoading(true);
    setError("");
    setFound(undefined);
    try {
      setFound(await searchWorldAccounts(query));
    } catch {
      setError("Account search is unavailable.");
    } finally {
      setLoading(false);
    }
  }
  const name =
    chosen?.id === value
      ? chosen.name
      : (data.participants.find((person) => person.id === value)?.name ??
        data.permissions.find((person) => person.id === value)?.name);
  return (
    <div className="min-w-0">
      <label>
        {label}
        <input
          aria-label={`${label} search`}
          placeholder="Name, exact email, or account ID"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (query.trim().length >= 3 && !loading) void search();
            }
          }}
        />
      </label>
      <Button
        variant="secondary"
        size="sm"
        type="button"
        className="mt-2"
        disabled={query.trim().length < 3 || loading}
        onClick={() => void search()}
      >
        <Search size={14} />
        {loading ? "Searching…" : "Find account"}
      </Button>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {found?.length === 0 && (
        <p className={s.muted}>No matching registered accounts.</p>
      )}
      {found && found.length > 0 && (
        <label className="mt-2">
          Choose an account
          <select
            aria-label="Choose an account"
            value={value}
            onChange={(event) => {
              setChosen(found.find((item) => item.id === event.target.value));
              change(event.target.value);
            }}
          >
            <option value="">Select an account</option>
            {found.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name ?? "Unnamed account"}
                {item.email ? ` · ${item.email}` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {value && (
        <p className={s.muted}>Selected: {name ?? "Account selected"}</p>
      )}
    </div>
  );
}

function ActionField({
  field,
  value,
  change,
  data,
}: {
  field: (typeof actions)[string]["fields"][number];
  value: string;
  change: (value: string) => void;
  data: Administration;
}) {
  if (field.type === "account")
    return (
      <AccountPicker
        label={field.label}
        value={value}
        change={change}
        data={data}
      />
    );
  const choices =
    field.options ??
    (field.type === "team"
      ? data.teams
          .filter((team) => team.status !== "dissolved")
          .map((team) => [team.id, team.name])
      : field.type === "office"
        ? offices.map((office) => [office.id, office.name])
        : field.type === "country"
          ? countries.map((country) => [
              country.code,
              `${country.code} · ${country.name}`,
            ])
          : null);
  return (
    <label>
      {field.label}
      {choices ? (
        <select
          value={value}
          required={!field.optional}
          onChange={(event) => change(event.target.value)}
        >
          <option value="">{field.optional ? "None" : "Select"}</option>
          {choices.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      ) : (
        <input
          maxLength={field.key === "description" ? 500 : 256}
          value={value}
          type={field.type === "datetime" ? "datetime-local" : "text"}
          required={!field.optional}
          onChange={(event) => change(event.target.value)}
        />
      )}
    </label>
  );
}

export function ChangeEditor({
  data,
  choices,
  initial,
  close,
  prepare,
}: {
  data: Administration;
  choices: string[];
  initial?: Change;
  close: () => void;
  prepare: (changes: Change[]) => void;
}) {
  const choicesAllowed = choices.filter(
    (key) => actions[key] && (!actions[key].supreme || data.role === "supreme"),
  );
  const [form, setForm] = useState<Change>(
    initial ?? { action: choicesAllowed[0] ?? "" },
  );
  const [error, setError] = useState("");
  const spec = actions[form.action];
  function submit(event: FormEvent) {
    event.preventDefault();
    if (
      !spec ||
      spec.fields.some((field) => !field.optional && !form[field.key]?.trim())
    ) {
      setError("Complete the required fields before previewing.");
      return;
    }
    const change = { ...form };
    if (form.action === "season.set" && form.value)
      change.value = new Date(form.value + "Z").toISOString();
    prepare([change]);
  }
  return (
    <Modal title="Prepare a change" close={close}>
      <form className={s.form} onSubmit={submit}>
        <label>
          Action
          <select
            value={form.action}
            onChange={(event) => {
              setError("");
              setForm({ action: event.target.value });
            }}
          >
            {choicesAllowed.map((action) => (
              <option key={action} value={action}>
                {actions[action].label}
              </option>
            ))}
          </select>
        </label>
        {spec && (
          <div className={s.fields}>
            {spec.fields.map((field) => (
              <ActionField
                key={field.key}
                field={field}
                data={data}
                value={form[field.key] ?? ""}
                change={(value) =>
                  setForm((prev) => ({ ...prev, [field.key]: value }))
                }
              />
            ))}
          </div>
        )}
        {spec?.hint && <p className={s.muted}>{spec.hint}</p>}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={!spec}>
            Preview change
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ImportDialog({
  section,
  choices,
  close,
  prepare,
}: {
  section: string;
  choices: string[];
  close: () => void;
  prepare: (changes: Change[]) => void;
}) {
  const [input, setInput] = useState<File>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function parse(event: FormEvent) {
    event.preventDefault();
    if (!input) return;
    setBusy(true);
    setError("");
    try {
      if (input.size > 120000)
        throw new Error("The CSV is larger than 120 KB.");
      const changes = parseWorldAdministrationCsv(await input.text());
      const invalid = changes.findIndex(
        (change) => !choices.includes(change.action),
      );
      if (invalid >= 0)
        throw new Error(
          `CSV record ${invalid + 2} uses an action unavailable in this module.`,
        );
      prepare(changes);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not read the CSV.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`Import ${section.toLowerCase()}`} close={close}>
      <form className={s.form} onSubmit={(event) => void parse(event)}>
        <p className={s.muted}>
          Use identifiers from the exports. The server checks every row before
          any records are changed.
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            download("season-1-import-template.csv", templates[section])
          }
        >
          <Download size={15} /> Download CSV template
        </Button>
        <label>
          Choose a CSV file
          <input
            type="file"
            required
            accept=".csv,text/csv"
            onChange={(event) => setInput(event.target.files?.[0])}
          />
        </label>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={!input || busy}>
          {busy ? "Reading…" : "Validate and preview"}
        </Button>
      </form>
    </Modal>
  );
}

const labels: Record<string, string> = {
  team: "Team",
  country: "Country",
  nominee: "Nominee",
  captain: "Captain",
  mergedInto: "Destination team",
};
export function ChangeValues({
  state,
  data,
}: {
  state: Record<string, unknown> | null;
  data: Administration;
}) {
  if (!state || !Object.keys(state).length)
    return <span className={s.muted}>No prior record</span>;
  const lookup = (value: string) =>
    data.participants.find((x) => x.id === value)?.name ??
    data.teams.find((x) => x.id === value)?.name ??
    data.permissions.find((x) => x.id === value)?.name ??
    value;
  return (
    <dl className="space-y-1">
      {Object.entries(state).map(([key, value]) => (
        <div key={key} className="break-words">
          <dt className="inline font-semibold">{labels[key] ?? human(key)} </dt>
          <dd className="inline">
            {value === null
              ? "None"
              : Array.isArray(value)
                ? value.map((item) => lookup(String(item))).join(", ") || "None"
                : key === "country"
                  ? (countryNames.get(String(value)) ?? String(value))
                  : key === "office"
                    ? (officeNames.get(String(value)) ?? String(value))
                    : key.endsWith("At")
                      ? formatDate(String(value))
                      : typeof value === "boolean"
                        ? value
                          ? "Yes"
                          : "No"
                        : lookup(String(value))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function BatchReview({
  data,
  changes,
  close,
  completed,
}: {
  data: Administration;
  changes: Change[];
  close: () => void;
  completed: (count: number) => void;
}) {
  const [batch] = useState(() => crypto.randomUUID());
  const [result, setResult] = useState<BatchResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const expected = result?.ok ? result.expected : undefined;
  useEffect(() => {
    let active = true;
    void changeWorldAdministration(changes, batch).then(
      (value) => {
        if (!active) return;
        setResult(value);
        if (!value.ok)
          setError(
            `${value.row ? `Change ${value.row}: ` : ""}${explainActionError(value.error)}`,
          );
      },
      () => {
        if (active)
          setError("Validation could not be completed. Retry the preview.");
      },
    );
    return () => {
      active = false;
    };
  }, [batch, changes]);
  async function run(key?: string) {
    setError("");
    setBusy(true);
    if (key) setSubmitted(true);
    try {
      const next = await changeWorldAdministration(changes, batch, key);
      setResult(next);
      if (!next.ok)
        setError(
          `${next.row ? `Change ${next.row}: ` : ""}${explainActionError(next.error)}`,
        );
      if (next.ok && !next.preview) completed(next.rows.length);
    } catch {
      setError(
        key
          ? "The server response could not be confirmed. Retry this batch to check the outcome."
          : "Validation could not be completed. Refresh the workspace and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Review ${changes.length} ${changes.length === 1 ? "change" : "changes"}`}
      close={() => {
        if (!busy) close();
      }}
    >
      <p className={s.muted}>
        The preview checks the current records. The final submission applies the
        entire batch together.
      </p>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {result?.ok ? (
        <div className={`${s.panel} ${s.scroll}`}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>#</th>
                <th>Action</th>
                <th>Before</th>
                <th>After</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row: ChangeRow) => (
                <tr key={row.row}>
                  <td>{row.row}</td>
                  <td>{describeChange(row)}</td>
                  <td>
                    <ChangeValues state={row.before} data={data} />
                  </td>
                  <td>
                    <ChangeValues state={row.after} data={data} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ol className="my-3 list-decimal pl-6 text-sm">
          {changes.slice(0, 8).map((change, index) => (
            <li key={index}>{describeChange(change)}</li>
          ))}
          {changes.length > 8 && <li>… and {changes.length - 8} more</li>}
        </ol>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={close}
        >
          Cancel
        </Button>
        {expected ? (
          <Button
            type="button"
            disabled={busy}
            onClick={() => void run(expected)}
          >
            {busy
              ? "Submitting…"
              : submitted
                ? "Retry submission"
                : "Confirm changes"}
          </Button>
        ) : (
          <Button
            type="button"
            disabled={busy || (!result && !error)}
            onClick={() => void run()}
          >
            {busy || (!result && !error)
              ? "Validating…"
              : "Retry server preview"}
          </Button>
        )}
      </div>
    </Modal>
  );
}
