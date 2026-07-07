import { NextResponse } from "next/server";
import { refreshNews } from "@/lib/news-refresh";

export const maxDuration = 300;

/** Daily scheduled entry point; the pipeline itself lives in lib/news-refresh. */
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await refreshNews();
  if ("error" in result) {
    return NextResponse.json(result, { status: 502 });
  }
  return NextResponse.json(result);
}
