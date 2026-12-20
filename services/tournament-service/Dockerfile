FROM node:20-alpine

WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmjs.org/

RUN apk add --no-cache openssl

RUN npm config set fetch-retries 5
RUN npm config set fetch-retry-factor 5
RUN npm config set fetch-retry-mintimeout 20000
RUN npm config set fetch-retry-maxtimeout 120000
# Official npm registry by default. If your network needs a mirror:
#   docker compose build --build-arg NPM_REGISTRY=https://registry.npmmirror.com
RUN npm config set registry ${NPM_REGISTRY}

# package*.json also copies package-lock.json so installs honour the lockfile
COPY package*.json ./
RUN npm install

COPY . .
RUN npx prisma generate
RUN npm run build

EXPOSE 4007
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
