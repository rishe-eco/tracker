import { useState, useRef, useCallback } from "react";
import i18n from "../i18n/config";
import { notifySessionExpired } from "./authSession";
import { notifyStaleBuild } from "./staleBuild";

type GraphQLResponse<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
  call: (args?: {
    variables?: Record<string, any>;
    query?: string;
  }) => Promise<T | null>;
  /** Last error message from the API when call() returned null (e.g. GraphQL errors). Use this after await call() to show server error in forms. */
  getLastError: () => string | null;
};

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/graphql";

export function useApi<T = any>(
  initialQuery?: string,
  defaultVariables?: Record<string, any>
): GraphQLResponse<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const lastErrorRef = useRef<string | null>(null);
  const defaultVariablesRef = useRef(defaultVariables);
  defaultVariablesRef.current = defaultVariables;

  const call = useCallback(
    async ({
      variables = defaultVariablesRef.current,
      query = initialQuery,
    }: {
      variables?: Record<string, any>;
      query?: string;
    } = {}): Promise<T | null> => {
      setLoading(true);
      setError(null);
      lastErrorRef.current = null;

      try {
        const token = localStorage.getItem("token");

        const res = await fetch(API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // The language the person is reading the app in. Some content is
            // authored server-side (the Feelings & Needs palettes and prompts,
            // the Skills item packs) and has to come back in that language —
            // the server reads this rather than keeping its own copy of the
            // setting. Read off the live i18n instance, not a hook, so changing
            // language does not re-render every caller of useApi.
            "Accept-Language": i18n.language || "en",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ query, variables }),
        });

        const json = await res.json();

        if (json.errors) {
          const message = json.errors[0]?.message || "Unknown error";
          // The server is the only thing that can tell us a session is over —
          // an expired token, a rotated secret, or a token naming a user the
          // database no longer has. Without this, every caller rendered its
          // own "couldn't load" card and the app went on believing it was
          // signed in. Matched on the exact string requireAuth throws
          // (api/src/graphql/auth.ts), not a substring, so a resolver whose
          // own message happens to mention authorization cannot sign anyone out.
          if (json.errors.some((e: any) => e?.message === "Unauthorized")) {
            notifySessionExpired();
          }
          // PD-11 / AC-72: a validation failure only happens when this tab's
          // bundle and the server's schema disagree — exactly the old-tab
          // case this module retires operations into. Matched on
          // extensions.code, never on message text, so it can't be confused
          // with an ordinary thrown Error (which carries no code at all).
          if (json.errors.some((e: any) => e?.extensions?.code === "GRAPHQL_VALIDATION_FAILED")) {
            notifyStaleBuild();
          }
          setError(message);
          lastErrorRef.current = message;
          setLoading(false);
          return null;
        }

        setData(json.data);
        setLoading(false);
        return json.data;
      } catch (err: any) {
        const message = err.message || "Network error";
        setError(message);
        lastErrorRef.current = message;
        setLoading(false);
        return null;
      }
    },
    [initialQuery]
  );

  const getLastError = useCallback(() => lastErrorRef.current, []);

  return { data, error, loading, call, getLastError };
}
