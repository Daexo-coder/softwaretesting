#!/usr/bin/env bash
set -e

echo "Starting Datamak Technologies E-Commerce System..."
echo ""
echo "  Admin Panel   -> http://localhost:5175"
echo "  Customer Web  -> http://localhost:5173"
echo "  Mobile App    -> http://localhost:5174"
echo ""

# Check node is installed
if ! command -v node &> /dev/null; then
  echo "ERROR: Node.js is not installed."
  echo "Download it from https://nodejs.org"
  exit 1
fi

# Install if node_modules missing
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
  echo ""
fi

# Start all three in background
npm run dev:admin &
ADMIN_PID=$!

npm run dev:web &
WEB_PID=$!

npm run dev:mobile &
MOBILE_PID=$!

# Give servers a moment to start
sleep 3

# Open browsers
if command -v open &> /dev/null; then
  # macOS
  open http://localhost:5175
  open http://localhost:5173
  open http://localhost:5174
elif command -v xdg-open &> /dev/null; then
  # Linux
  xdg-open http://localhost:5175
  xdg-open http://localhost:5173
  xdg-open http://localhost:5174
fi

echo ""
echo "All apps running. Press Ctrl+C to stop everything."

# Wait and clean up on exit
trap "kill $ADMIN_PID $WEB_PID $MOBILE_PID 2>/dev/null; echo 'Servers stopped.'" EXIT
wait
