FROM python:3.11-slim

# Install ffmpeg so large .MP4 / .MOV / .HEVC videos extract audio super fast on Linux cloud
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY server.py ./
COPY public ./public

ENV HOST=0.0.0.0
ENV PORT=8080
ENV PYTHONUNBUFFERED=1

EXPOSE 8080

CMD ["python3", "server.py"]
