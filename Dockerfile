FROM denoland/deno:2.9.10

WORKDIR /app

COPY deno.json main.ts worker.ts ./
COPY src ./src

USER deno

EXPOSE 8000

CMD ["run", "--allow-net", "--allow-env", "main.ts"]
