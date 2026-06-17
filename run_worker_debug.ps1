cd "C:\Users\ishaan.shukla_codita\Desktop\Temporal_POC"
uv run python worker.py 2>&1 | Tee-Object -FilePath "worker_live.txt"
