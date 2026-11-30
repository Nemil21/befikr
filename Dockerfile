FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 BEFIKR_DATA_DIR=/data
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.js ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
COPY eval ./eval
EXPOSE 3000
CMD ["node", "server.js"]
