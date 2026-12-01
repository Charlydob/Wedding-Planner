FROM node:24-bookworm-slim
WORKDIR /app
RUN install -d -o node -g node -m 0700 /data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --chown=node:node package.json server.mjs backup.mjs initial-access.mjs guest-service.mjs invitation-service.mjs room-service.mjs catalog-service.mjs catalog-seed.mjs media.mjs account-mail.mjs plan-admin.mjs ./
COPY --chown=node:node public ./public
USER node
ENV PORT=3047 HOST=0.0.0.0 DB_PATH=/data/wedding.sqlite NODE_ENV=production
EXPOSE 3047
CMD ["node","server.mjs"]
