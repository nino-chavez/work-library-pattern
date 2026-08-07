import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PortalHeader } from "@/app/components/portal-header";

export default async function CollectionLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  if (requestHeaders.get("x-work-library-authenticated") !== "1") redirect("/");

  return <div className="portal-shell"><PortalHeader />{children}</div>;
}
