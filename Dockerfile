FROM node:18-alpine

WORKDIR /app

# Copy dependency catalogs
COPY package*.json ./
RUN npm install

# Copy source assets
COPY . .

# Build Next.js project
RUN npm run build

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["npm", "run", "start"]
