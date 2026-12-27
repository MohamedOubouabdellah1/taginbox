import "@fontsource-variable/inter";
import "./globals.css";
export const metadata = {
  title: "TagInbox",
  description: "A personal task planner · Planificateur personnel",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
