import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { type NextRequest } from "next/server";

import { env } from "@/env";
import { appRouter } from "@/server/api/root";
import { createTRPCContext } from "@/server/api/trpc";

/**
 * This wraps the `createTRPCContext` helper and provides the required context for the tRPC API when
 * handling a HTTP request (e.g. when you make requests from Client Components).
 */
const createContext = async (req: NextRequest) => {
  return createTRPCContext({
    headers: req.headers,
  });
};

const handler = async (req: NextRequest) => {
  try {
    return fetchRequestHandler({
      endpoint: "/api/trpc",
      req,
      router: appRouter,
      createContext: () => createContext(req),
      onError:
        env.NODE_ENV === "development"
          ? ({ path, error, input }) => {
              console.error(
                `❌ tRPC failed on ${path ?? "<no-path>"}: ${error.message}`,
              );
              if (error.cause) {
                console.error("Cause:", error.cause);
              }
              if (error.stack) {
                console.error(error.stack);
              }
              try {
                console.error("Input:", input);
              } catch {}
            }
          : undefined,
    });
  } catch (error) {
    console.error(
      "/api/trpc [trpc] handler failed before tRPC could respond:",
      error,
    );
    return new Response(
      JSON.stringify({ error: { message: "Internal Server Error" } }),
      { status: 500, headers: { "content-type": "application/json" } },
    );
  }
};

export { handler as GET, handler as POST };

// Ensure Node.js runtime (not Edge) for DB drivers like libsql
export const runtime = "nodejs";
