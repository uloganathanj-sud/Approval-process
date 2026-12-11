# Cloud Run image for the Approval Process portal.
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
ENV NODE_ENV=production
# Cloud Run provides PORT (8080); the server reads it.
CMD ["npx", "tsx", "server.ts"]
