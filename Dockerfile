# Optional. The app runs entirely from a static file system; you do not
# need a server. This image is only useful if you want to preview a
# production build inside a container. Nothing about it is fancy.

FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
# We do not commit a lockfile in the repo; in production you would.
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
RUN npm install --no-audit --no-fund --global serve@14
COPY --from=build /app/dist ./dist
# COOP/COEP are set via serve.json so SharedArrayBuffer works.
COPY serve.json ./
EXPOSE 3000
CMD ["serve", "-s", "dist", "-l", "3000", "--config", "/app/serve.json"]
