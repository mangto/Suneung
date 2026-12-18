# Cloudflare quick tunnel: retry every 2 minutes when creation fails (e.g. 429 rate limit); stays connected once up.
while ($true) {
  cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8787
  Write-Host "[tunnel] failed or stopped - retrying in 2 minutes (Ctrl+C to stop)"
  Start-Sleep -Seconds 120
}
