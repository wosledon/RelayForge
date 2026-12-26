FROM node:22-alpine AS frontend
WORKDIR /src/RelayForge.Web
COPY src/RelayForge.Web/package.json src/RelayForge.Web/package-lock.json ./
RUN npm ci
COPY src/RelayForge.Web/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src
COPY . .
COPY --from=frontend /src/RelayForge.Web/dist ./src/RelayForge.Web/dist
RUN dotnet publish src/RelayForge/RelayForge.csproj -c Release -o /app -p:SkipFrontendBuild=true

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
COPY --from=build /app ./
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "RelayForge.dll"]
