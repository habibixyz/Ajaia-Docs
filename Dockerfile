FROM node:22-slim

WORKDIR /app

# Install build tools only if native fallback is needed, then clean up
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3001
ENV SQLITE_PATH=/app/data/ajaia-docs.db

EXPOSE 3001

CMD ["npm", "start"]
