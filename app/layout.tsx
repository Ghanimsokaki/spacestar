import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SpaceStar: Frontier — Space RPG",
  description:
    "A realistic space RPG: build your ship from parts, claim outposts on procedurally-shaded planets, loot chests, fight raiders — solo or together with pilots on one shared, always-on server. Built with Three.js, deploys on Vercel.",
  keywords: [
    "space game",
    "RPG",
    "three.js",
    "multiplayer",
    "shared server",
    "space sim",
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-void text-white antialiased">{children}</body>
    </html>
  );
}
