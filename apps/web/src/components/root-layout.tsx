import { Outlet } from "@tanstack/react-router";

import { Toaster } from "@/components/ui/sonner";

export function RootLayout() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <Outlet />
      <Toaster position="top-center" richColors />
    </div>
  );
}
