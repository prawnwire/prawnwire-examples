import { prawnwire } from "@/lib/config";
import { failed, invalid, jsonBody } from "@/lib/http";
import { isEmail, isLine } from "@/lib/validate";

export async function POST(request: Request) {
  const { email, plan } = await jsonBody(request);
  const bad = [!isEmail(email) && "email", !isLine(plan, 40) && "plan"].filter(Boolean) as string[];
  if (bad.length) return invalid(bad);

  try {
    const recorded = await prawnwire().events.send({
      name: "plan_upgraded",
      email,
      properties: { plan },
    });
    return Response.json({ id: recorded.id }, { status: 201 });
  } catch (error) {
    return failed("record event", error);
  }
}
