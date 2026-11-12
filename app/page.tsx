import WorkspaceApp from "./workspace-app";
import { requireChatGPTUser } from "./chatgpt-auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await requireChatGPTUser("/");
  return <WorkspaceApp authenticatedUser={{email:user.email, name:user.displayName}}/>;
}
