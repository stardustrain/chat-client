import { createFileRoute, isRedirect, redirect } from "@tanstack/react-router";

import { SessionErrorScreen } from "@/components/session-error-screen";
import { SignupView } from "@/components/signup-view";
import { UnauthorizedError } from "@/lib/api";
import { meQueryOptions } from "@/lib/query";

export const Route = createFileRoute("/signup")({
  beforeLoad: async ({ context }) => {
    try {
      await context.queryClient.fetchQuery({
        ...meQueryOptions,
        staleTime: 0,
      });
      throw redirect({ to: "/" });
    } catch (error) {
      if (isRedirect(error)) {
        throw error;
      }
      if (error instanceof UnauthorizedError) {
        return;
      }
      throw error;
    }
  },
  component: SignupView,
  errorComponent: SessionErrorScreen,
});
