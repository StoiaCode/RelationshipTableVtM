import { getCurrentUser } from "@/lib/auth";
import { visibleSects } from "@/lib/sects";
import { TopBar } from "@/components/TopBar";

/** Pages that don't belong to one sect: My characters, Admin, login. */
export default async function PlainLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const sects = user ? await visibleSects(user) : [];
  return (
    <>
      <TopBar user={user} sects={sects} />
      {children}
    </>
  );
}
