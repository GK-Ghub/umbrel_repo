FROM node:20-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY server.js ./
COPY public ./public

RUN mkdir -p /data
VOLUME /data

ENV NODE_ENV=production
ENV PORT=4100
ENV DATA_DIR=/data

EXPOSE 4100

CMD ["node", "server.js"]
