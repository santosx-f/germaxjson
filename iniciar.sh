#!/bin/sh
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
echo "Abra no navegador: http://localhost:3000"
npm start
