FROM node:22.22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json package-lock.json ./
# only the lock file: a schema or migration change must not reinstall everything (the build runs "prisma generate")
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM node:22.22-alpine AS run
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
COPY --from=build /app/tsconfig.json /app/next.config.ts ./
USER node
EXPOSE 3000
# apply pending database migrations, then start
CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p ${PORT}"]
