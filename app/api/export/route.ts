import { env } from "cloudflare:workers";
import { requireWorkspaceAccess } from "../../access";
import { createExport, parseOptions } from "./archive.mjs";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireWorkspaceAccess(["Admin"], { initialize: false });
  if ("error" in access) return access.error;
  let options;
  try {
    options = parseOptions(request.url);
  } catch {
    return Response.json({error:"Invalid export part, cursor or limit."},{status:400,headers:{"Cache-Control":"private, no-store"}});
  }
  return createExport(env, access.account.email, options);
}

