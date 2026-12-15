FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json prisma.config.js ./
COPY prisma ./prisma
COPY packages ./packages
RUN npm pkg delete scripts.prepare && npm ci
COPY src ./src
RUN npm run build

FROM node:26-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
ENV MIGRATE_ON_START=true
COPY package.json package-lock.json prisma.config.js ./
COPY prisma ./prisma
COPY packages ./packages
RUN npm pkg delete scripts.prepare && npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]