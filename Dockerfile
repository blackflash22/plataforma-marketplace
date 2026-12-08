FROM node:24-slim
WORKDIR /app
COPY . .
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data
CMD ["node","server.mjs"]
