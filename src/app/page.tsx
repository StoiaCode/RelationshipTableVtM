import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { homeSect } from "@/lib/sects";

/** Sends players to their own sect; players without a character yet go make one. */
export default async function Home() {
  const user = await requireUser();
  const sect = await homeSect(user);
  redirect(sect ? `/s/${sect.slug}` : "/me");
}
