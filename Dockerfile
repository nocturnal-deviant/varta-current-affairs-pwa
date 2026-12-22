FROM node:22-slim

WORKDIR /app

COPY package.json ./
COPY server.mjs ./
COPY lib ./lib
COPY api ./api
COPY public ./public

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

EXPOSE 8080

CMD ["node", "server.mjs"]
