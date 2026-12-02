import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { addDaysISO } from "@/lib/date";
import { PROGRAMME_START } from "@/lib/founding";

// The only write a dashboard load makes for the Founding 50 is this effect's
// (DayOpened, mounted by AppShell). Before the programme starts it never
// asks; from the start day it asks once per day.

let dom: JSDOM;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let React: any, act: any, createRoot: any, RecordDayOpened: any;

before(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const g = globalThis as Record<string, unknown>;
  for (const key of ["window", "self", "document", "navigator", "HTMLElement", "Node", "Element"]) {
    Object.defineProperty(g, key, {
      value: key === "window" || key === "self" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key],
      configurable: true,
      writable: true,
    });
  }
  g.IS_REACT_ACT_ENVIRONMENT = true;
  React = await import("react");
  act = React.act;
  ({ createRoot } = await import("react-dom/client"));
  ({ RecordDayOpened } = await import("./RecordDayOpened"));
});
after(() => dom.window.close());

async function mounted(today: string) {
  let calls = 0;
  const record = async () => {
    calls += 1;
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<RecordDayOpened today={today} record={record} />));
  return {
    calls: () => calls,
    rerender: (day: string) => act(async () => root.render(<RecordDayOpened today={day} record={record} />)),
    unmount: () => act(async () => root.unmount()),
  };
}

const DAY_BEFORE = addDaysISO(PROGRAMME_START, -1);

test("the day before the programme starts, a load records nothing", async () => {
  const m = await mounted(DAY_BEFORE);
  assert.equal(m.calls(), 0);
  await m.unmount();
});

test("a week before, nothing either", async () => {
  const m = await mounted(addDaysISO(PROGRAMME_START, -7));
  assert.equal(m.calls(), 0);
  await m.unmount();
});

test("on the start day, a load records the day once", async () => {
  const m = await mounted(PROGRAMME_START);
  assert.equal(m.calls(), 1);
  await m.rerender(PROGRAMME_START);
  assert.equal(m.calls(), 1, "a re-render on the same day doesn't ask again");
  await m.unmount();
});

test("a tab left open across the start's midnight starts recording on the day", async () => {
  const m = await mounted(DAY_BEFORE);
  assert.equal(m.calls(), 0);
  await m.rerender(PROGRAMME_START);
  assert.equal(m.calls(), 1);
  await m.unmount();
});
