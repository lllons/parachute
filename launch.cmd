@echo off
rem Parachute: start the daemon and Edge with the bridge extension + anti-freeze flags. Close every Edge window first.
node "%~dp0mcp.mjs" launch
timeout /t 8
