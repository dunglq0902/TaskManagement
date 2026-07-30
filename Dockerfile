# Stage 1: Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json prisma/ ./
RUN npm ci
COPY . .
RUN npm run build && npx prisma generate

# Stage 2: Runtime stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --only=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/public ./public

EXPOSE 8000
CMD ["node", "dist/app.js"]
