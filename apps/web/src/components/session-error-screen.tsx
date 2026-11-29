import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";

import { SessionError } from "@/lib/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface SessionErrorScreenProps {
  error: unknown;
  reset: () => void;
}

export function SessionErrorScreen({ error, reset }: SessionErrorScreenProps) {
  const router = useRouter();
  const queryErrorResetBoundary = useQueryErrorResetBoundary();

  useEffect(() => {
    queryErrorResetBoundary.reset();
  }, [queryErrorResetBoundary]);

  const message =
    error instanceof SessionError
      ? error.message
      : "Something went wrong while checking your session. Try again.";

  const retry = () => {
    reset();
    void router.invalidate();
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <Alert variant="destructive" className="w-full max-w-md" data-testid="session-error">
        <AlertTitle>Session check failed</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
        <div className="mt-3">
          <Button size="sm" variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      </Alert>
    </div>
  );
}
