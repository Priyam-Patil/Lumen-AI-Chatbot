import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Lumen AI — Personal AI Assistant", description: "Illuminate your curiosity with Lumen AI, your thoughtful personal assistant." };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) { return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:`try{const t=localStorage.getItem('lumen-theme')||'system';document.documentElement.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):t}catch{}`}} /></head><body>{children}</body></html>; }
