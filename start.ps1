# Paytm StockBridge AI — Windows Startup Script
Write-Host "Starting Paytm StockBridge AI (AI Engine + API Gateway + Frontend)..." -ForegroundColor Cyan

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\ai-engine'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\gateway'; npm start"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\frontend'; npm run dev"

Write-Host "Services launching:" -ForegroundColor Green
Write-Host "  AI Engine   : http://localhost:8000/docs"
Write-Host "  API Gateway : http://localhost:4000/health"
Write-Host "  Frontend UI : http://localhost:5173"
