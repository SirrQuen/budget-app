import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth/dal";
import { dataZipResponse } from "@/lib/exportResponse";

// "Download my data" in Settings: a ZIP with one CSV per table and a
// README.txt (lib/dataExport.ts). A GET that only reads. A failed read sends
// the person back to Settings, as the transactions download does.
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url), 303);
  }

  const response = await dataZipResponse(user.email ?? "");
  if (response === null) {
    // From "Your subscription has ended" (?from=ended), back there: an
    // ended account can't reach Settings (docs/Payments.md section 7).
    const back =
      request.nextUrl.searchParams.get("from") === "ended"
        ? "/billing/ended?export=failed"
        : "/settings?export=failed#your-data-heading";
    return NextResponse.redirect(new URL(back, request.url), 303);
  }
  return response;
}
