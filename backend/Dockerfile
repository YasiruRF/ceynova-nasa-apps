# Build from the repository root:
#   docker build -f backend/Dockerfile -t ceynova-backend .
FROM python:3.12-slim

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir --only-binary=:all: \
    -r backend/requirements.txt \
    "numpy>=1.26" "rasterio>=1.3" "numba>=0.59"

# The 80 m LOLA south polar DEM (backend/CLAUDE.md rule 3; docs/Prerequisites.md section 3), baked into the image at
# build time so a cold start does not download it. dem_fetch.py checks the byte count before keeping the file.
# If this layer is skipped or fails, the same DEM_URL makes the server download it in the background at start.
ENV DEM_URL=https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_80S_80MPP_ADJ.TIF \
    DEM_PATH=/app/dem/LDEM_80S_80MPP_ADJ.TIF \
    DEM_BYTES=189158392
COPY backend/dem_fetch.py ./backend/dem_fetch.py
RUN python -m backend.dem_fetch

COPY backend/ ./backend/
COPY pipeline/horizon/ ./pipeline/horizon/
COPY data/lander_classes.json data/README.md ./data/
RUN touch ./pipeline/__init__.py

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
