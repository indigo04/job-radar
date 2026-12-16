import { Workspace } from "../../../components/layout/workspace";
import { title } from "../../../components/styles";
import { SignIn } from "../../../features/auth/sign-in";
import { Editor } from "../../../features/profile/editor";
import type { ProfileSnapshot } from "../../../features/profile/types";
import { readWorkspace } from "../../../lib/private-api";
import { apiUrl } from "../../../lib/api-url";

/** Load the current profile only when its own route is requested. */
export default async function ProfilePage() {
  const workspace = await readWorkspace<ProfileSnapshot>("/profile");
  if (!workspace) return <SignIn />;
  return (
    <Workspace owner={workspace.owner} section="profile">
      <section className="mx-auto my-6 grid max-w-[62rem] grid-cols-1 items-center gap-4 tablet:grid-cols-[minmax(0,1fr)_auto]">
        <h1 className={title}>Matching profile</h1>
        <Editor initial={workspace.data} endpoint={apiUrl("/profile")} />
      </section>
    </Workspace>
  );
}
