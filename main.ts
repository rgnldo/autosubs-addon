import { handleRequest } from "./src/app.ts";

const env = Deno.env.toObject();
const handler = (request: Request) => handleRequest(request, env);

const deploymentId = Deno.env.get("DENO_DEPLOYMENT_ID");
if (deploymentId) {
  // Deno Deploy chooses the listening address itself.
  Deno.serve(handler);
} else {
  const port = Number.parseInt(Deno.env.get("PORT") ?? "8000", 10);
  const safePort = Number.isFinite(port) && port > 0 && port < 65536 ? port : 8000;
  Deno.serve({ port: safePort, hostname: "0.0.0.0" }, (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/configure") {
      console.log(`${request.method} ${url.pathname}`);
    }
    return handler(request);
  });
}
