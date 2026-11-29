// Runs lib/readXlsx.ts in a Web Worker and stops it after XLSX_TIMEOUT_MS,
// so a file that takes too long ends in a message, never a frozen tab.

import { XLSX_MESSAGES, XLSX_TIMEOUT_MS, type XlsxRequest, type XlsxResult } from "@/lib/importXlsx";

export function readXlsxInWorker(bytes: ArrayBuffer, sheet: number | null): Promise<XlsxResult> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./xlsx.worker.ts", import.meta.url), { type: "module" });
    } catch {
      resolve({ ok: false, error: XLSX_MESSAGES.unreadable });
      return;
    }
    const finish = (result: XlsxResult) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, error: XLSX_MESSAGES.timeout }), XLSX_TIMEOUT_MS);
    worker.onmessage = (e: MessageEvent<XlsxResult>) => finish(e.data);
    worker.onerror = (e) => {
      // Nothing from the file reaches the console.
      e.preventDefault();
      finish({ ok: false, error: XLSX_MESSAGES.unreadable });
    };
    // A copy: the page keeps its bytes while a different sheet may be chosen.
    const copy = bytes.slice(0);
    const request: XlsxRequest = { bytes: copy, sheet };
    worker.postMessage(request, [copy]);
  });
}
