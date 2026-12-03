# Onboarding: Modular-NeuroClips

Welcome to the **Modular-NeuroClips** repository. This system is designed to orchestrate and automate the creation of high-quality, AI-generated video content, specifically tailored for educational and narrative purposes (e.g., SCORM-compliant e-learning).

## 🏗 Architecture Overview

The system is architected as a multi-layered orchestration engine that separates concerns between narrative design, media production, and platform compatibility.

### 1. Orchestration Layer (`src/orchestrator.py` & `src/pipeline.py`)
This is the brain of the system. It manages the high-level workflow of content creation.
- **ScriptOrchestrator**: Handles the breakdown of a topic into a structured script. It manages scene counts, art style presets, and visual prompts.
- **MediaGenerationEngine**: Handles the execution of media production tasks, translating script instructions into raw assets (Images, Video Clips, Audio).

### 2. Agentic Layer (`src/agents/`)
Specialized "agents" handle discrete parts of the production pipeline:
- **ScriptWriter**: Generates the narrative content.
- **ImageGenerator**: Produces keyframes and visual assets.
- **VoiceDirector/Cloner**: Manages the textual-to-speech (TTS) and persona-consistent voice generation.

### 3. Media Processing & Services (`src/services/` & `src/compiler.py`)
- **VideoGenerationService**: Wraps the logic for generating individual video segments.
- **Compiler**: Uses FFmpeg to stitch individual scenes/clips into a final coherent video production.
- **AudioService/AlertDispatcher**: Supporting utilities for supplementary multimedia and system notifications.

### 4. SCORM & Compliance (`src/scorm/`)
Provides infrastructure to ensure that the generated content meets SCORM (ShareConosity) standards for integration with Learning Management Systems (LMS).

### 5. Dashboard & UI (`src/dashboard.py`)
A FastAPI-powered web interface for monitoring the pipeline state, viewing generated assets, and managing the production queue.

---

## 🚀 Entry Points

The project provides two primary ways to interact with the system:

### 1. CLI Pipeline (End-to-End Generation)
Use the `main.py` script to generate a full video from a single topic.
```bash
python main.py --topic "The history of Quantum Computing" --scenes 5
```
*   **What it does**: Triggers the `ScriptOrchestrator`, generates scenes, triggers the `MediaGenerationEngine` for each scene, and compiles the final file.

### 2. Web Dashboard
Use `app.py` to start the interactive web interface.
```bash
python app.py
```
*   **What it does**: Starts a Uvicorn server on `http://0.0.0.0:8000` providing a GUI for the `dashboard.py` module.

---

## 🛠 Getting Started

### Prerequisites
- **Python 3.10+**
- **FFmpeg** (Must be installed on the system path for video compilation)
- **Ollama** (Recommended for local LLM execution)
- **GPU Drivers** (Recommended for Diffusers/Torch operations)

### Installation
1. Clone the repository and navigate to the root.
2. Create a virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

### Running the Project
To run a test generation, ensure you have your environment variables set (in `.env`) and run:
```bash
python main.py --topic "How to bake a cake" --scenes 2
```
The output file will be saved to the production directory.
