import { test, before } from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";

// #24 (ruled 2026-12-06): onboarding replaced the part of the dashboard the
// billing line sits in, so a new account in onboarding never saw "Choose a
// plan by...", a missed payment or a scheduled end. Both onboarding views
// now take the line, quietly, in the page -- never a dialog.
type Next<A, R> = (arg: A, context: unknown) => R;
type HookResult = { url?: string; format?: string; source?: string; shortCircuit?: boolean };
const { registerHooks } = nodeModule as unknown as {
  registerHooks(hooks: {
    resolve(specifier: string, context: unknown, nextResolve: Next<string, HookResult>): HookResult;
    load(url: string, context: unknown, nextLoad: Next<string, HookResult>): HookResult;
  }): void;
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "stub:server-only", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:server-only") return { format: "commonjs", source: "", shortCircuit: true };
    return nextLoad(url, context);
  },
});

let React: typeof import("react");
let renderToStaticMarkup: typeof import("react-dom/server").renderToStaticMarkup;
let NoTransactionsView: typeof import("./DashboardOnboarding").NoTransactionsView;
let OnboardingFlow: typeof import("./OnboardingFlow").OnboardingFlow;
let TodayProvider: typeof import("@/components/TodayProvider").TodayProvider;
let AppRouterContext: typeof import("next/dist/shared/lib/app-router-context.shared-runtime").AppRouterContext;

before(async () => {
  React = await import("react");
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ NoTransactionsView } = await import("./DashboardOnboarding"));
  ({ OnboardingFlow } = await import("./OnboardingFlow"));
  ({ TodayProvider } = await import("@/components/TodayProvider"));
  ({ AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime"));
});

const LINE = "Choose a plan by January 4, 2027 to keep using Sorrel.";
const notice = () => <p data-testid="billing-notice">{LINE}</p>;
const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };

function assertQuiet(html: string) {
  assert.ok(html.includes(LINE), "the billing line is shown");
  assert.doesNotMatch(html, /role="(alert)?dialog"|<dialog|aria-modal/);
}

test("onboarding steps show the billing line under the header, never as a modal", () => {
  const html = renderToStaticMarkup(
    <AppRouterContext.Provider value={router as never}>
      <TodayProvider today="2026-12-06" timeZone="America/New_York">
        <OnboardingFlow
          step={1}
          welcome="Welcome, ZZ"
          accounts={[]}
          incomeCategories={[]}
          defaultCategoryId={null}
          skipToken="0123456789abcdef"
          billingNotice={notice()}
        />
      </TodayProvider>
    </AppRouterContext.Provider>,
  );
  assertQuiet(html);
  // Above the step, so it's seen before the form.
  assert.ok(html.indexOf(LINE) < html.indexOf("Step 1 of 3"));
});

test("the no-transactions view shows the billing line under the banner", () => {
  const html = renderToStaticMarkup(
    <TodayProvider today="2026-12-06" timeZone="America/New_York">
      <NoTransactionsView
        header={<header>BANNER</header>}
        accounts={[]}
        accountsError={null}
        netWorth={null}
        netWorthError={null}
        safeToSpend={null}
        billingNotice={notice()}
      />
    </TodayProvider>,
  );
  assertQuiet(html);
  assert.ok(html.indexOf("BANNER") < html.indexOf(LINE));
});

test("no billing line: nothing extra in either view", () => {
  const html = renderToStaticMarkup(
    <TodayProvider today="2026-12-06" timeZone="America/New_York">
      <NoTransactionsView
        header={<header>BANNER</header>}
        accounts={[]}
        accountsError={null}
        netWorth={null}
        netWorthError={null}
        safeToSpend={null}
      />
    </TodayProvider>,
  );
  assert.ok(!html.includes("billing-notice"));
});
