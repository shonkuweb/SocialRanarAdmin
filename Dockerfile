FROM node:20-alpine

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4100

COPY package.json server.js index.html styles.css app.js ./

USER node

EXPOSE 4100

CMD ["node", "server.js"]
