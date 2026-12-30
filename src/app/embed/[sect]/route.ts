import { homeEmbed, sectEmbed } from "@/lib/embed";
import { homeImage, sectImage } from "@/lib/embedImage";

export const dynamic = "force-dynamic";

/** The preview image of a sect's table. Public: see lib/embed. Unknown and turned-off sects look the same. */
export async function GET(_req: Request, { params }: { params: Promise<{ sect: string }> }) {
  const sect = await sectEmbed((await params).sect);
  return sect ? sectImage(sect) : homeImage(await homeEmbed());
}
