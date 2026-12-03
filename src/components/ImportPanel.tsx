"use client";

import { useRef, useState, useTransition } from "react";
import { toast, UNEXPECTED } from "@/lib/toast";
import { useRouter } from "next/navigation";
import { applyImport, type PreviewResult } from "@/app/(plain)/admin/importActions";
import type { CellDiff, ImportMode, ImportReport } from "@/lib/sheetImport";

type Preview = Extract<PreviewResult, { ok: true }>;

function Diffs({ title, rows }: { title: string; rows: CellDiff[] }) {
  if (!rows.length) return null;
  return (
    <details>
      <summary>
        {title} ({rows.length})
      </summary>
      <div style={{ maxHeight: 360, overflow: "auto" }}>
        <table className="plain small">
          <thead>
            <tr>
              <th>Who → whom</th>
              <th>On the site</th>
              <th>In the sheet</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d, i) => (
              <tr key={i} style={{ verticalAlign: "top" }}>
                <td>
                  {d.from} → {d.to}
                </td>
                <td className="quote small">{d.site || <span className="muted">(empty)</span>}</td>
                <td className="quote small">{d.sheet}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Summary({ r }: { r: ImportReport }) {
  return (
    <ul className="small">
      <li>
        New characters: {r.newCharacters.length ? r.newCharacters.join(", ") : <span className="muted">none</span>}
      </li>
      {r.joined.length > 0 && <li>Existing characters added to this month: {r.joined.join(", ")}</li>}
      <li>
        Relations: <strong>{r.entries.added}</strong> new, {r.entries.same} already the same, {r.entries.differing.length} differ from the site
      </li>
      <li>
        Sect views: <strong>{r.sects.added}</strong> new, {r.sects.same} already the same, {r.sects.differing.length} differ
      </li>
      {r.sects.unknownSects.length > 0 && (
        <li className="muted">Sect columns that match no sect on the site (skipped): {r.sects.unknownSects.join(", ")}</li>
      )}
      {r.sects.unknownNames.length > 0 && (
        <li className="muted">Skipped on the Sects sheet (name not in the grid): {r.sects.unknownNames.join(", ")}</li>
      )}
      {r.hints > 0 && <li>Player names from &quot;Who plays Who&quot;: {r.hints}</li>}
    </ul>
  );
}

export function ImportPanel({
  sects,
  months,
  defaultMonth,
}: {
  sects: { id: string; name: string }[];
  months: { key: string; label: string }[];
  defaultMonth: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [month, setMonth] = useState(defaultMonth);
  const [sect, setSect] = useState(sects.length === 1 ? sects[0].id : "");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mode, setMode] = useState<ImportMode>("fill");
  const [done, setDone] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function runPreview(opts: { sheet?: string; month?: string; sect?: string; reuse?: boolean }) {
    const fd = new FormData();
    const sectId = opts.sect ?? sect;
    if (!sectId) return setError("Choose the sect this spreadsheet belongs to.");
    fd.set("sect", sectId);
    fd.set("month", opts.month ?? month);
    if (opts.sheet) fd.set("sheet", opts.sheet);
    const file = fileRef.current?.files?.[0];
    // a different sheet needs the file again; a different month can reuse the upload
    if (opts.reuse && preview) fd.set("draftId", preview.draftId);
    else if (file) fd.set("file", file);
    else return setError("Choose a file first.");
    setError(null);
    setDone(null);
    start(async () => {
      try {
        const res = (await (await fetch("/api/admin/import-preview", { method: "POST", body: fd })).json()) as PreviewResult;
        if (res.ok) setPreview(res);
        else setError(res.error);
      } catch (err) {
        console.error(err);
        setError("Couldn't read the file: something went wrong. Try again, or reload the page.");
      }
    });
  }

  function apply() {
    if (!preview) return;
    start(async () => {
      let res: Awaited<ReturnType<typeof applyImport>>;
      try {
        res = await applyImport({ draftId: preview.draftId, sect, month, mode });
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
        return;
      }
      if (res.ok) {
        toast.ok("Spreadsheet imported");
        setDone(res.report);
        setPreview(null);
        if (fileRef.current) fileRef.current.value = "";
        router.refresh();
      } else {
        setError(res.error);
        toast.error(res.error);
      }
    });
  }

  const r = preview?.report;
  const differing = r ? r.entries.differing.length + r.sects.differing.length : 0;

  return (
    <div className="card stack">
      <p className="small muted" style={{ margin: 0 }}>
        Upload the spreadsheet as .xlsx (Google Sheets: File → Download → Microsoft Excel). Only visible sheets are read. Nothing is deleted:
        new characters, cells and sects are added, and you decide what happens where the sheet and the site disagree.
      </p>
      <div className="row">
        <input ref={fileRef} type="file" accept=".xlsx" onChange={() => setPreview(null)} />
        <label className="inline">
          sheet of
          <select
            value={sect}
            onChange={(e) => {
              setSect(e.target.value);
              if (preview) runPreview({ sect: e.target.value, reuse: true, sheet: preview.report.sheet });
            }}
          >
            {sects.length !== 1 && <option value="">choose a sect…</option>}
            {sects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          into
          <select
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              if (preview) runPreview({ month: e.target.value, reuse: true, sheet: preview.report.sheet });
            }}
          >
            {months.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => runPreview({})} disabled={pending}>
          {pending && !preview ? "Reading…" : "Preview"}
        </button>
      </div>
      {error && <div className="notice error">{error}</div>}

      {preview && r && (
        <div className="stack">
          {preview.gridSheets.length > 1 && (
            <label className="inline small">
              Relations sheet:
              <select value={r.sheet} onChange={(e) => runPreview({ sheet: e.target.value })} disabled={pending}>
                {preview.gridSheets.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
          <div>
            <strong>
              Sheet &quot;{r.sheet}&quot; into {sects.find((s) => s.id === sect)?.name}, {months.find((m) => m.key === month)?.label ?? month}
            </strong>
            <Summary r={r} />
          </div>
          <Diffs title="Relations that differ" rows={r.entries.differing} />
          <Diffs title="Sect views that differ" rows={r.sects.differing} />
          {differing > 0 && (
            <div className="stack small">
              <label className="inline">
                <input type="radio" name="mode" checked={mode === "fill"} onChange={() => setMode("fill")} />
                Keep the site&apos;s version where they differ (only add what&apos;s new)
              </label>
              <label className="inline">
                <input type="radio" name="mode" checked={mode === "sheet"} onChange={() => setMode("sheet")} />
                Use the sheet&apos;s version for those {differing} cells
              </label>
            </div>
          )}
          <div className="row">
            <button className="primary" type="button" onClick={apply} disabled={pending}>
              {pending ? "Working…" : "Import"}
            </button>
            <button type="button" onClick={() => setPreview(null)} disabled={pending}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {done && (
        <div className="notice">
          <strong className="saved">Imported &quot;{done.sheet}&quot;.</strong>
          <Summary r={done} />
          {done.mode === "fill" && done.entries.differing.length + done.sects.differing.length > 0 && (
            <span className="small muted">Cells that differ were left as they are on the site.</span>
          )}
        </div>
      )}
    </div>
  );
}
