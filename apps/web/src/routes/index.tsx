import { createFileRoute, redirect } from "@tanstack/react-router";

import { ChatView } from "@/components/chat-view";
import { SessionErrorScreen } from "@/components/session-error-screen";
import { UnauthorizedError } from "@/lib/api";
import { meQueryOptions } from "@/lib/query";

export const Route = createFileRoute("/")({
  loader: ({ context }) =>
    context.queryClient
      .query({ ...meQueryOptions, staleTime: "static" })
      .catch((error: unknown) => {
        if (error instanceof UnauthorizedError) {
          throw redirect({ to: "/signup" });
        }
        throw error;
      }),
  component: ChatView,
  errorComponent: SessionErrorScreen,
});
