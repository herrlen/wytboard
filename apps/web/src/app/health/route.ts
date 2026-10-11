export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    status: "ok",
    service: "web",
    version: process.env.GIT_SHA?.slice(0, 7) ?? "dev",
  });
}
