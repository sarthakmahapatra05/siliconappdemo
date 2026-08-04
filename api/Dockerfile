FROM node:20-alpine

# curl is used by the docker-compose healthcheck; Render probes /health over HTTP.
RUN apk add --no-cache curl

WORKDIR /app

# --include=dev is explicit so the install is not silently pruned if NODE_ENV
# is inherited as "production" from the build environment. drizzle-kit and tsx
# are runtime dependencies here (tsx executes the TypeScript directly), but the
# type packages are still needed for `npm run typecheck`.
COPY package*.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY . .

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "run", "start"]
