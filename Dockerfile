FROM node:24-alpine
WORKDIR /game
ENV HOST=0.0.0.0 PORT=4173
COPY --chown=node:node public/ ./public/
COPY --chown=node:node local-server.mjs ./
USER node
EXPOSE 4173
CMD ["node","local-server.mjs"]
