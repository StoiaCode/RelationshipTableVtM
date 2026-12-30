import { homeEmbed } from "@/lib/embed";
import { homeImage } from "@/lib/embedImage";

export const dynamic = "force-dynamic";

/** The preview image of the site. Public: see lib/embed. */
export async function GET() {
  return homeImage(await homeEmbed());
}
