import { prawnwire } from "@/lib/config";
import { failed } from "@/lib/http";

// Ask the API on every request instead of once at build time.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const domains = await prawnwire().domains.list();
    return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) });
  } catch (error) {
    return failed("list domains", error);
  }
}
