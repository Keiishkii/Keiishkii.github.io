@echo off
cd /d "%~dp0"
bundle exec jekyll serve --livereload
exit /b %ERRORLEVEL%
