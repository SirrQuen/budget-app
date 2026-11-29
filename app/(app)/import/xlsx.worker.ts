/// <reference lib="webworker" />
// The import page's Excel reader, off the main thread (docs/Goals-and-Import.md,
// Part C, rule 6). Started only when someone reads an .xlsx; this file, fflate
// and read-excel-file are a separate chunk, never in the main bundle. It gets
// the file's bytes and returns Records or a message -- it sends nothing
// anywhere and logs nothing.

import { readXlsx } from "@/lib/readXlsx";
import type { XlsxRequest } from "@/lib/importXlsx";

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async (event: MessageEvent<XlsxRequest>) => {
  const { bytes, sheet } = event.data;
  scope.postMessage(await readXlsx(new Uint8Array(bytes), sheet));
};
