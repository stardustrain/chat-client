import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  ConflictError,
  SessionError,
  UnauthorizedError,
  ValidationError,
  signupUser,
  validateSignup,
  type FieldErrors,
} from "@/lib/api";
import { meQueryKey } from "@/lib/query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function SignupView() {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Create your account</CardTitle>
          <CardDescription>Sign up with an email to start chatting.</CardDescription>
        </CardHeader>
        <CardContent>
          <SignupForm />
        </CardContent>
      </Card>
    </div>
  );
}

function SignupForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const errors = validateSignup({ email, password, nickname });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError(null);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setSubmitting(true);

    try {
      await signupUser({
        email: email.trim(),
        password,
        nickname: nickname.trim(),
      });
      // The 201 response set the HttpOnly session cookie; re-check /me.
      await queryClient.invalidateQueries({ queryKey: meQueryKey });
      toast.success(`Signed in as ${nickname.trim()}.`);
      void navigate({ to: "/" });
    } catch (error) {
      if (error instanceof ConflictError) {
        setFieldErrors({ email: error.message });
      } else if (
        error instanceof ValidationError ||
        error instanceof SessionError ||
        error instanceof UnauthorizedError
      ) {
        setFormError(error.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate>
      {formError !== null && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Signup failed</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <Field data-invalid={fieldErrors.email !== undefined}>
          <FieldLabel htmlFor="signup-email">Email</FieldLabel>
          <Input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            placeholder="name@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={fieldErrors.email !== undefined ? true : undefined}
          />
          {fieldErrors.email !== undefined && <FieldError>{fieldErrors.email}</FieldError>}
        </Field>

        <Field data-invalid={fieldErrors.password !== undefined}>
          <FieldLabel htmlFor="signup-password">Password</FieldLabel>
          <Input
            id="signup-password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={fieldErrors.password !== undefined ? true : undefined}
          />
          {fieldErrors.password !== undefined ? (
            <FieldError>{fieldErrors.password}</FieldError>
          ) : (
            <FieldDescription>
              Up to 72 characters. Choose something you can keep secret.
            </FieldDescription>
          )}
        </Field>

        <Field data-invalid={fieldErrors.nickname !== undefined}>
          <FieldLabel htmlFor="signup-nickname">Nickname</FieldLabel>
          <Input
            id="signup-nickname"
            name="nickname"
            type="text"
            autoComplete="off"
            placeholder="What should others call you?"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            aria-invalid={fieldErrors.nickname !== undefined ? true : undefined}
          />
          {fieldErrors.nickname !== undefined && <FieldError>{fieldErrors.nickname}</FieldError>}
        </Field>
      </FieldGroup>

      <Button type="submit" className="mt-2 w-full" disabled={submitting}>
        {submitting && <Spinner data-icon="inline-start" aria-hidden="true" />}
        {submitting ? "Signing up…" : "Sign up"}
      </Button>
    </form>
  );
}
