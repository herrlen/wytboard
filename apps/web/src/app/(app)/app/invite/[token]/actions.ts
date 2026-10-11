"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { acceptInvitation } from "@wytboard/db";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { hashToken } from "@/lib/tokens";

export async function acceptInvitationAction(formData: FormData) {
  const token = z.string().min(20).max(100).safeParse(formData.get("token"));
  if (!token.success) redirect("/");
  const user = await requireUser(`/invite/${token.data}`);
  const slug = await acceptInvitation(db, {
    tokenHash: hashToken(token.data),
    userId: user.id,
    email: user.email,
  });
  redirect(slug ? `/w/${slug}` : `/invite/${token.data}`);
}
