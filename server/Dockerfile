FROM node:20-alpine

# Install dependencies
RUN apk add --no-cache libc6-compat

# Install pnpm
RUN npm install -g pnpm

# Set working directory
WORKDIR /app

# Copy workspace package files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json ./server/
COPY client/package.json ./client/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Prisma's config reads DATABASE_URL while loading, even when only generating
# the client during image build. Runtime gets the real value from Compose/host env.
ARG DATABASE_URL="postgresql://supportdesk:supportdesk@localhost:5432/supportdesk?schema=public"
ENV DATABASE_URL=$DATABASE_URL

# Generate Prisma client
RUN cd server && pnpm prisma:generate

# Build the application
RUN cd server && pnpm build

# Create non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nodejs

# Change to server directory and set ownership
WORKDIR /app/server
RUN chown -R nodejs:nodejs /app

USER nodejs

EXPOSE 3000

ENV PORT=3000
ENV NODE_ENV=production

CMD ["node", "dist/index.js"]
