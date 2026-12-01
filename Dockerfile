FROM node:22-alpine

WORKDIR /app

COPY package.json ./
COPY client/package.json ./client/
RUN npm install --no-audit --no-fund && npm --prefix client install --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV DISABLE_TUNNEL=1
ENV PORT=3080

EXPOSE 3080
CMD ["node", "server/index.js"]
