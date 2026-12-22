"use client";

import { useEffect, useState } from "react";
import { usePiAuth } from "@/contexts/pi-auth-context";
import { RulesDialog } from "@/components/gm/rules-dialog";
import { PracticeRound } from "@/components/gm/practice-round";

const STUCK_AFTER_MS = 15000;

export function AuthLoadingScreen() {
  const { authMessage, hasError, reinitialize } = usePiAuth();
  const [stuck, setStuck] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [practicing, setPracticing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setStuck(false);
    if (hasError) return;
    const timer = window.setTimeout(() => setStuck(true), STUCK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [hasError, attempt]);

  const retry = () => {
    setAttempt((value) => value + 1);
    void reinitialize();
  };

  if (practicing) return <PracticeRound onExit={() => setPracticing(false)} />;

  const showRetry = hasError || stuck;

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-background">
      <div className="max-w-md w-full px-6 text-center space-y-6">
        <div className="flex justify-center">
          {hasError ? (
            <div className="w-20 h-20 rounded-full bg-destructive/10 flex items-center justify-center">
              <svg
                className="w-10 h-10 text-destructive"
                fill="none"
                strokeWidth="2"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                />
              </svg>
            </div>
          ) : (
            <div className="relative">
              <div className="w-20 h-20 rounded-full border-4 border-primary/20" />
              <div className="absolute inset-0 w-20 h-20 rounded-full border-4 border-primary border-t-transparent animate-spin" />
            </div>
          )}
        </div>

        <div className="space-y-2" role="status" aria-live="polite">
          <h2 className="text-2xl font-semibold">
            {hasError ? "Sign-in failed" : stuck ? "Sign-in is taking a while" : "Signing in with Pi"}
          </h2>
          <p className={`text-sm ${hasError ? "text-destructive" : "text-muted-foreground"}`}>
            {stuck && !hasError ? "Pi did not respond yet. Make sure you are using Pi Browser, then try again." : authMessage}
          </p>
        </div>

        <div className="flex flex-col gap-3">
          {showRetry ? (
            <button
              type="button"
              onClick={retry}
              className="px-6 py-3 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-medium"
            >
              Retry sign-in
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setPracticing(true)}
            className="px-6 py-3 border border-border rounded-lg hover:bg-secondary transition-colors font-medium"
          >
            Try a practice round
          </button>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="px-6 py-3 text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            View rules and prizes
          </button>
          <p className="text-xs text-muted-foreground">Practice needs no sign-in. It is not saved, not ranked and gives no rewards.</p>
        </div>
      </div>
      <RulesDialog open={rulesOpen} onOpenChange={setRulesOpen} />
    </div>
  );
}
