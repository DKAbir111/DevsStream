FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build
CMD ["npm", "run", "start:prod"]
