FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN python build_db.py
EXPOSE 8000
# Hosts like Render pass the port in $PORT and put a proxy in front: trust its headers so each visitor
# is counted separately by the per-minute chat limit instead of everyone sharing the proxy's address.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
