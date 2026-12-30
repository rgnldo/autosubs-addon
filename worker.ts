import { handleRequest } from "./src/app.ts";

interface WorkerEnv {
  [key: string]: string | undefined;
}

/**
 * Cloudflare Workers entrypoint. All logic is Web-standard fetch/Web Crypto
 * and lives in src/app.ts, so the same code also runs on Deno Deploy.
 */
export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return await handleRequest(request, env);
  },
};
