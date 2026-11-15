# Build from the repository root:
#   docker build -f backend/Dockerfile -t ceynova-backend .
FROM python:3.12-slim

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir --only-binary=:all: \
    -r backend/requirements.txt \
    "numpy>=1.26" "rasterio>=1.3" "numba>=0.59"

COPY backend/ ./backend/
COPY pipeline/horizon/ ./pipeline/horizon/
RUN touch ./pipeline/__init__.py

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
