export type WebReaderPage = {
  number: number;
  paragraphs: string[];
};

type TextItem = { str: string; hasEOL?: boolean };
type PromiseWithResolvers = <T>() => {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
};

// pdfjs-dist uses Promise.withResolvers(), which is not present in every
// embedded browser yet. Install the small standards-compatible equivalent
// before importing PDF.js so the Web Reader works in those containers too.
export function ensurePdfRuntimeCompatibility() {
  const promiseConstructor = Promise as unknown as { withResolvers?: PromiseWithResolvers };
  if (promiseConstructor.withResolvers) return;
  Object.defineProperty(promiseConstructor, "withResolvers", {
    configurable: true,
    writable: true,
    value: <T>() => {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((nextResolve, nextReject) => { resolve = nextResolve; reject = nextReject; });
      return { promise, resolve, reject };
    },
  });
}

function isTextItem(item: unknown): item is TextItem {
  if (!item || typeof item !== "object" || !("str" in item)) return false;
  return typeof (item as TextItem).str === "string";
}

function paragraphCollector() {
  const paragraphs: string[] = [];
  let line = "";
  let paragraph = "";
  function finishLine() {
    if (!line) return;
    paragraph = paragraph ? `${paragraph} ${line}` : line;
    if (/[.!?:;]$/.test(line) || paragraph.length > 900) {
      paragraphs.push(paragraph);
      paragraph = "";
    }
    line = "";
  }
  return {
    append(items: unknown[]) {
      for (const item of items) {
        if (!isTextItem(item)) continue;
        const value = item.str.replace(/\s+/g, " ").trim();
        if (value) line = line ? `${line} ${value}` : value;
        if (item.hasEOL) finishLine();
      }
    },
    finish() {
      finishLine();
      if (paragraph) paragraphs.push(paragraph);
      return paragraphs;
    },
  };
}

export function paragraphsFromPdfItems(items: unknown[]) {
  const collector = paragraphCollector();
  collector.append(items);
  return collector.finish();
}

export async function extractPdfIntoWebPages(
  pdfUrl: string,
  onProgress?: (completed: number, total: number) => void,
  signal?: AbortSignal,
): Promise<WebReaderPage[]> {
  signal?.throwIfAborted();
  ensurePdfRuntimeCompatibility();
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  signal?.throwIfAborted();
  async function read(task: ReturnType<typeof pdfjs.getDocument>) {
    let destruction: Promise<void> | undefined;
    const destroy = () => destruction ??= task.destroy();
    const abort = () => { void destroy().catch(() => {}); };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const document = await task.promise;
      const pages: WebReaderPage[] = [];
      for (let number = 1; number <= document.numPages; number++) {
        signal?.throwIfAborted();
        const page = await document.getPage(number);
        try {
          const collector = paragraphCollector();
          if (document.isPureXfa) {
            // PDF.js gets XFA form text from the form tree, not the page stream.
            collector.append((await page.getTextContent()).items);
          } else {
            const reader = page.streamTextContent().getReader();
            try {
              for (;;) {
                const { value, done } = await reader.read();
                signal?.throwIfAborted();
                if (done) break;
                collector.append(value.items);
              }
            } finally {
              reader.releaseLock();
            }
          }
          signal?.throwIfAborted();
          pages.push({ number, paragraphs: collector.finish() });
          onProgress?.(number, document.numPages);
        } finally {
          page.cleanup();
        }
      }
      return pages;
    } finally {
      signal?.removeEventListener("abort", abort);
      await destroy();
    }
  }

  const response = await fetch(pdfUrl, { signal });
  if (!response.ok) throw new Error("The PDF could not be downloaded for web reading.");
  const data = new Uint8Array(await response.arrayBuffer());
  signal?.throwIfAborted();
  const pages = await read(pdfjs.getDocument({ data }));
  if (!pages.some((page) => page.paragraphs.length)) {
    throw new Error("This PDF does not contain selectable text. A text-based PDF is required for Web Reader.");
  }
  return pages;
}
