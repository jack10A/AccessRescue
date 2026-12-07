@echo off
setlocal

set "JAVA_HOME=%LOCALAPPDATA%\AccessRescue\jdk21\jdk-21.0.13.1+2"
set "HADOOP_HOME=%LOCALAPPDATA%\AccessRescue\hadoop\hadoop-3.4.1"
set "PYSPARK_PYTHON=%~dp0.venv\Scripts\python.exe"
set "PATH=%HADOOP_HOME%\bin;%JAVA_HOME%\bin;%~dp0.venv\Scripts;%PATH%"

if not exist "%JAVA_HOME%\bin\java.exe" (
    echo Java 21 is missing from %JAVA_HOME%
    exit /b 1
)
if not exist "%HADOOP_HOME%\bin\hadoop.dll" (
    echo Hadoop Windows helpers are missing from %HADOOP_HOME%
    exit /b 1
)
if not exist "%PYSPARK_PYTHON%" (
    echo Project dependencies are missing. Create .venv and install requirements-dev.txt.
    exit /b 1
)

cd /d "%~dp0"
"%PYSPARK_PYTHON%" -m streamlit run dashboard.py
