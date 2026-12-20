import { clearMessages } from "@/lib/assistant/repo";
import { signInFirst, userFromRequest } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await userFromRequest(request);
  if (!viewer) return signInFirst();
  await clearMessages(await getDb(), viewer.id);
  return Response.redirect(new URL("/assistant", request.url), 303);
}
