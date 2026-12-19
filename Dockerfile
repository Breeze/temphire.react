# syntax=docker/dockerfile:1
#
# TempHire, React client: one image with the server and the client it serves.
#   1. Node builds the client (Vite's production build: same-origin API, no dev server), with the
#      Node major version pinned in .node-version.
#   2. The .NET SDK publishes the server (the server/ submodule).
#   3. The ASP.NET Core runtime image runs the server, with the client in its wwwroot.
# compose.yaml runs it next to SQL Server; see docker/README.md.  The same as temphire.angular's
# Dockerfile, but for the client's build and the port: 8444, so both versions can run at once.

# ---- 1. The client ------------------------------------------------------------------------------
FROM node:26-slim AS client
WORKDIR /src
COPY client/package.json client/package-lock.json client/
RUN cd client && npm ci --no-audit --no-fund
COPY client/ client/
# `npm run build` typechecks the tests too (tsc -b), and some import the server's validation rules.
COPY server/TempHire.Server/Validation/validation.metadata.json server/TempHire.Server/Validation/
RUN cd client && npm run build

# ---- 2. The server ------------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
WORKDIR /src/server
COPY server/ ./
RUN dotnet publish TempHire.Server/TempHire.Server.csproj -c Release -o /app

# ---- 3. The runtime -----------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=server /app ./
COPY --from=client /src/client/dist ./wwwroot

# ASP.NET Core keeps its data protection keys (sign-in cookie, antiforgery) here; compose mounts a
# volume on it so they survive a restart.  Created now so the volume belongs to the app user.
RUN mkdir -p /home/app/.aspnet/DataProtection-Keys && chown -R app:app /home/app/.aspnet

USER app
# The port inside the container is the one the browser uses: Quinn calls the server's own /mcp at
# the address the request came to, from inside the container.
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_URLS=https://+:8444
EXPOSE 8444
ENTRYPOINT ["dotnet", "TempHire.Server.dll"]
