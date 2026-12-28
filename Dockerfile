# One file, two small images. Compose picks one with "target".

FROM node:26-alpine AS signaling
WORKDIR /app
COPY package.json package-lock.json ./
# Only "ws". React and the tools are devDependencies, the server does not need them.
RUN npm ci --omit=dev
COPY shared ./shared
COPY server ./server
USER node
EXPOSE 8080
# Node runs TypeScript files directly, so there is no build step.
CMD ["node", "server/src/index.ts"]

FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY shared ./shared
COPY web ./web
RUN npm run build

FROM nginx:1.31-alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
