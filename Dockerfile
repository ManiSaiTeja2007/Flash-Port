# Stage 1: Build the Go backend
FROM golang:alpine AS backend-builder
WORKDIR /app
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -o flashport .

# Stage 2: Build the React frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# Stage 3: Minimal package stage
FROM alpine:latest
WORKDIR /app
# Install utility tools for networking analysis
RUN apk add --no-cache curl bind-tools iproute2

COPY --from=backend-builder /app/flashport .
COPY --from=frontend-builder /app/dist ./frontend/dist
COPY config.json .

# Create transfers directories
RUN mkdir -p files/temp

# Ports exposed:
# - HTTP interface: 8080
# - Control interface: 8081
# - UDP streaming & discovery: 9000-9008
EXPOSE 8080 8081 9000-9008/udp

CMD ["./flashport", "server"]
