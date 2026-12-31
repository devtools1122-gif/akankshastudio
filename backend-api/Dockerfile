FROM node:22-alpine AS deps
WORKDIR /app/backend-api
COPY backend-api/package*.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app/backend-api
COPY --from=deps /app/backend-api/node_modules ./node_modules
COPY backend-api/package*.json ./
COPY backend-api/tsconfig.json ./
COPY backend-api/src ./src
COPY database /app/database
RUN npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app/backend-api
COPY --from=build /app/backend-api/node_modules ./node_modules
COPY --from=build /app/backend-api/dist ./dist
COPY backend-api/seed.ts ./seed.ts
COPY --from=build /app/database /app/database
COPY backend-api/package*.json ./
EXPOSE 4000
CMD ["npm", "run", "start"]