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
    return NextResponse.redirect(new URL("/settings?export=failed#your-data-heading", request.url), 303);
  }
  return response;
}
