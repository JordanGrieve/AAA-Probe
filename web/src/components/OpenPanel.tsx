"use client";

// Ways to open reports: choose files, choose a folder, drop either, or open the example.
// The drop area is for pointer users; the two file inputs inside it do the same from the
// keyboard, so dropping is never the only way. While files are read (a large .zip takes a
// moment) the panel says so, in a status line, and is marked busy.
import { useRef, useState, type DragEvent } from "react";
import type { InputFile } from "@/lib/files";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";

interface Props {
  /** Resolves once the files are open: until then the panel says it is reading. */
  onFiles: (files: InputFile[]) => Promise<void>;
  onExample: () => void;
  onError: (message: string) => void;
  /** A report is already showing: a smaller panel, headed "Open another report". */
  compact?: boolean;
}

export function OpenPanel({ onFiles, onExample, onError, compact = false }: Props) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  // A drag over the zone's own parts (the hint, the fields) leaves the zone and enters the part:
  // count entries and leaves, so the mark stays until the drag has left the zone itself.
  const dragDepth = useRef(0);

  /** Reads the files and opens them, saying so while it works. */
  async function open(gather: () => Promise<InputFile[]>, problem: string) {
    setBusy(true);
    try {
      await onFiles(await gather());
    } catch (error) {
      onError(`${problem}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  function read(list: File[]) {
    return open(
      () =>
        Promise.all(
          list.map(async (file) => ({
            path: file.webkitRelativePath === "" ? file.name : file.webkitRelativePath,
            data: new Uint8Array(await file.arrayBuffer()),
          })),
        ),
      "The files couldn't be read",
    );
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const transfer = event.dataTransfer;
    return open(() => droppedFiles(transfer), "The dropped files couldn't be read");
  }

  const controls = (
    <>
      <div
        className={dragging ? "drop-zone dragging" : "drop-zone"}
        onDragEnter={(event) => {
          event.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(event) => {
          // Needed for the drop to be allowed at all.
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(event) => void onDrop(event)}
      >
        <p className="drop-hint">Drop files, a folder or a .zip here, or use the buttons below.</p>
        <div className="file-field">
          <label htmlFor="open-files">Choose report files or a .zip</label>
          <input
            id="open-files"
            type="file"
            multiple
            accept=".json,.jpg,.jpeg,.png,.zip,.url,.exit,.err,application/json,image/jpeg,application/zip"
            onChange={(event) => {
              const list = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              if (list.length > 0) void read(list);
            }}
          />
        </div>
        <div className="file-field">
          <label htmlFor="open-folder">Choose a folder of reports</label>
          <input
            id="open-folder"
            type="file"
            // webkitdirectory is the folder picker in every current browser, not only WebKit.
            {...{ webkitdirectory: "" }}
            onChange={(event) => {
              const list = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              if (list.length > 0) void read(list);
            }}
          />
        </div>
      </div>
      <p>
        <Button onClick={onExample}>View an example report</Button>
      </p>
    </>
  );

  // With a report showing, the controls fold away so the report comes first; one click opens them.
  return (
    <Card
      className={compact ? "open-panel compact" : "open-panel"}
      aria-labelledby="open-heading"
      aria-busy={busy ? true : undefined}
    >
      {/* With a report showing, its title is the page's h1 and comes first among the headings, so
          this panel, above it, is named by a plain line rather than a heading. */}
      {compact ? (
        <p id="open-heading" className="open-title">
          Open another report
        </p>
      ) : (
        <h2 id="open-heading">Open a report</h2>
      )}
      {compact ? (
        <>
          <p>
            Reports, a folder of them or a <code>.zip</code> of them, and your <code>probe-decisions.json</code>. Read
            here in your browser: nothing is uploaded.
          </p>
          <details className="open-more">
            <summary>Choose files to open</summary>
            {controls}
          </details>
        </>
      ) : (
        <>
          <p>
            Open a report you downloaded from a scan (the <code>.zip</code> its Download report button saves), or a WCAG
            Checker report (<code>.json</code>) together with the screenshot it names (<code>.jpg</code>), a folder of
            them, or a <code>.zip</code> of them. Add your <code>probe-decisions.json</code>, with the reports or on its
            own, to see the decisions already made. Everything is read here in your browser: nothing is uploaded.
          </p>
          {controls}
        </>
      )}
      {/* Outside the folded controls, so it is heard (and seen) however the panel is shown. */}
      <p role="status" className="small open-status">
        {busy ? "Reading files…" : ""}
      </p>
    </Card>
  );
}

/** Files from a drop, walking into any dropped folders. */
async function droppedFiles(transfer: DataTransfer): Promise<InputFile[]> {
  const entries = Array.from(transfer.items)
    .map((item) => (item.kind === "file" ? item.webkitGetAsEntry() : null))
    .filter((entry): entry is FileSystemEntry => entry !== null);
  if (entries.length === 0) {
    return Promise.all(
      Array.from(transfer.files).map(async (file) => ({
        path: file.name,
        data: new Uint8Array(await file.arrayBuffer()),
      })),
    );
  }
  const out: InputFile[] = [];
  for (const entry of entries) {
    await walk(entry, out);
  }
  return out;
}

async function walk(entry: FileSystemEntry, out: InputFile[]): Promise<void> {
  const path = entry.fullPath.replace(/^\//, "");
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    out.push({ path, data: new Uint8Array(await file.arrayBuffer()) });
    return;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns the folder in batches; an empty batch means the end.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (batch.length === 0) break;
      for (const child of batch) {
        await walk(child, out);
      }
    }
  }
}
