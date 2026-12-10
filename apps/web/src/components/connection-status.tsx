import { RefreshCwIcon } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { UnauthorizedError } from "@/lib/api";
import type { ConnectionState } from "@/lib/socket";
import type { RetryResult } from "@/hooks/use-chat-connection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

const STATUS_LABEL: Record<ConnectionState["status"], string> = {
  connecting: "Connecting…",
  connected: "Connected",
  error: "Connection failed",
  disconnected: "Disconnected",
};

const STATUS_VARIANT: Record<
  ConnectionState["status"],
  "default" | "secondary" | "destructive" | "outline"
> = {
  connecting: "secondary",
  connected: "default",
  error: "destructive",
  disconnected: "outline",
};

interface ConnectionStatusPillProps {
  connection: ConnectionState;
  retrying: boolean;
  onRetry: () => Promise<RetryResult>;
}

export function ConnectionStatusPill({ connection, retrying, onRetry }: ConnectionStatusPillProps) {
  const navigate = useNavigate();
  const status = connection.status;

  const handleRetry = async () => {
    if (retrying) {
      return;
    }
    const result = await onRetry();
    if (!result.ok) {
      if (result.error instanceof UnauthorizedError) {
        void navigate({ to: "/signup" });
        return;
      }
      toast.error("Session check failed. Try again in a moment.");
    }
  };

  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      <Badge data-testid="connection-status" variant={STATUS_VARIANT[status]} className="gap-1.5">
        {status === "connecting" && <Spinner className="size-3" aria-hidden="true" />}
        {STATUS_LABEL[status]}
      </Badge>
      {(status === "error" || status === "disconnected") && (
        <Button size="sm" variant="outline" disabled={retrying} onClick={() => void handleRetry()}>
          {retrying ? (
            <Spinner className="size-3.5" aria-hidden="true" />
          ) : (
            <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
          )}
          {retrying ? "Checking session…" : "Reconnect"}
        </Button>
      )}
    </div>
  );
}
