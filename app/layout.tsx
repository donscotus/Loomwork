import type { Metadata, Viewport } from "next";
import "@fontsource-variable/public-sans";
import "./globals.css";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: { default: APP_NAME, template: `%s · ${APP_NAME}` }, description: "Projects and tasks for teams on Google Workspace." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f6b5c" };
export default function Root({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
