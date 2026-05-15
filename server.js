const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const cors = require('cors');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) {
    return;
  }

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = String(line || '').trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      return;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  });
}

function loadLocalEnv() {
  const envPath = path.join(__dirname, '.env');
  loadEnvFile(envPath);

  // Fallback only when .env is missing/unset, so local .env remains the primary source.
  if (!process.env.GOOGLE_API_KEY) {
    const envExamplePath = path.join(__dirname, '.env.example');
    loadEnvFile(envExamplePath);
  }
}

loadLocalEnv();

const app = express();
const PORT = 3000;
const DATASET_DIR = path.join(__dirname, 'dataset');
const DATASET_FILE = path.join(DATASET_DIR, 'barcode_events.csv');
const IOT_DATASET_FILE = path.join(DATASET_DIR, 'iot_inventory_dataset.csv');
const ML_DIR = path.join(__dirname, 'ml');
const ML_MODELS_DIR = path.join(ML_DIR, 'models');
const ML_META_FILE = path.join(ML_MODELS_DIR, 'components_meta.json');
const ML_YOLO_PREDICT_SCRIPT = path.join(ML_DIR, 'predict_yolo_detector.py');
const ML_PREDICT_SCRIPT = path.join(ML_DIR, 'predict_component_classifier.py');
const INVENTORY_DIR = path.join(__dirname, 'inventory');
const INVENTORY_PREDICT_SCRIPT = path.join(INVENTORY_DIR, 'predict_component.py');
const PROJ_EXPLAIN_DIR = path.join(__dirname, 'project_helper');
const PROJ_EXPLAIN_PREDICT_SCRIPT = path.join(PROJ_EXPLAIN_DIR, 'project_predictor.py');

// Middleware
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.static(__dirname));

function ensureDatasetStorage() {
  if (!fs.existsSync(DATASET_DIR)) {
    fs.mkdirSync(DATASET_DIR, { recursive: true });
  }

  if (!fs.existsSync(DATASET_FILE)) {
    const header = 'event_time,event_type,barcode,sku,item_name,category,price,center_num,quantity,notes\n';
    fs.writeFileSync(DATASET_FILE, header, 'utf8');
  }

  if (!fs.existsSync(IOT_DATASET_FILE)) {
    const header = 'SKU,Item Name,Category,Quantity,Price per Unit,Total Value,Date Added,Center\n';
    fs.writeFileSync(IOT_DATASET_FILE, header, 'utf8');
  }
}

function ensureMlStorage() {
  if (!fs.existsSync(ML_MODELS_DIR)) {
    fs.mkdirSync(ML_MODELS_DIR, { recursive: true });
  }
}

function csvEscape(value) {
  if (value === undefined || value === null) {
    return '';
  }
  const str = String(value).replace(/"/g, '""');
  return `"${str}"`;
}

function appendDatasetEvent(event) {
  const row = [
    new Date().toISOString(),
    event.event_type || '',
    event.barcode || '',
    event.sku || '',
    event.item_name || '',
    event.category || '',
    event.price ?? '',
    event.center_num ?? '',
    event.quantity ?? '',
    event.notes || ''
  ].map(csvEscape).join(',') + '\n';

  fs.appendFile(DATASET_FILE, row, (err) => {
    if (err) {
      console.error('Failed to append dataset event:', err);
    }
  });
}

function formatCenterName(centerNum, fallbackName) {
  const centerMap = {
    1: 'Yelahanka',
    2: 'Mysore Road',
    3: 'JP Nagar',
    4: 'Mangalore',
    5: 'Mysore',
    6: 'Belagavi',
    7: 'Hubballi',
    8: 'Kalaburgi',
    9: 'Tumakur'
  };

  const parsed = Number(centerNum);
  if (Number.isInteger(parsed) && centerMap[parsed]) {
    return centerMap[parsed];
  }

  return fallbackName ? String(fallbackName).trim() : '';
}

function normalizeComponentKey(value) {
  const raw = String(value || '').toLowerCase();
  const cleaned = raw.replace(/[^a-z0-9]+/g, ' ').trim();

  if (cleaned.includes('esp32')) {
    return 'esp32';
  }
  if (cleaned.includes('uno r3') || (cleaned.includes('uno') && cleaned.includes('r3'))) {
    return 'arduino_uno_r3';
  }
  if (cleaned.includes('uno')) {
    return 'arduino_uno';
  }

  if (cleaned.includes('nano')) {
    return 'arduino_nano';
  }

  return '';
}

function parseClassifierOutput(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let idx = lines.length - 1; idx >= 0; idx -= 1) {
    try {
      return JSON.parse(lines[idx]);
    } catch (_err) {
      continue;
    }
  }
  return null;
}

function resolvePythonCommand() {
  if (process.env.PYTHON_BIN && fs.existsSync(process.env.PYTHON_BIN)) {
    return process.env.PYTHON_BIN;
  }

  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python313', 'python.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python312', 'python.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe')
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return 'python';
}

function runComponentClassifier(componentName, imagePath) {
  const pythonCommand = resolvePythonCommand();
  
  // Path to the unified model.h5 file
  const modelPath = path.join(PROJ_EXPLAIN_DIR, 'inventory', 'model.h5');
  
  if (!fs.existsSync(modelPath)) {
    throw new Error(`Model file not found at ${modelPath}. Please train the model first.`);
  }

  const result = spawnSync(
    pythonCommand,
    [
      ML_PREDICT_SCRIPT,
      '--image', imagePath,
      '--model', modelPath,
      '--json'
    ],
    {
      encoding: 'utf8',
      timeout: 120000,
      cwd: __dirname,
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: '2',
        TF_ENABLE_ONEDNN_OPTS: '0'
      },
      maxBuffer: 1024 * 1024
    }
  );

  if (result.error) {
    throw new Error(`Classifier execution failed: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    const parsedError = parseClassifierOutput(stdout);
    const errorMessage = parsedError && parsedError.error
      ? parsedError.error
      : stderr || `Classifier exited with status ${result.status}`;

    throw new Error(errorMessage);
  }

  const parsed = parseClassifierOutput(result.stdout);
  if (!parsed || parsed.error) {
    throw new Error(parsed && parsed.error ? parsed.error : 'Invalid classifier response');
  }

  // If parsed contains class_index, map to component name using labels.json
  if (parsed.class_index !== undefined) {
    // load labels mapping from proj_explain/labels.json
    const labelsPath = path.join(__dirname, 'proj_explain', 'labels.json');
    let labels = {};
    try {
      labels = JSON.parse(fs.readFileSync(labelsPath, 'utf8'));
    } catch (_err) {
      labels = {};
    }

    // labels maps name->index; invert it
    const inv = {};
    Object.keys(labels).forEach((k) => { inv[String(labels[k])] = k; });

    const idx = String(parsed.class_index);
    const compKey = inv[idx] || null;
    const compName = compKey ? compKey.replace(/_/g, ' ') : null;

    // attach component info
    parsed.component_key = compKey;
    parsed.component_name = compName;

    // run per-component originality predictor if available
    if (compKey) {
      const originalityScript = path.join(__dirname, 'ml', 'predict_originality.py');
      if (fs.existsSync(originalityScript)) {
        const orig = spawnSync(
          pythonCommand,
          [originalityScript, '--component-key', compKey, '--image', imagePath, '--json'],
          { encoding: 'utf8', timeout: 120000, cwd: __dirname, env: { ...process.env, TF_CPP_MIN_LOG_LEVEL: '2', TF_ENABLE_ONEDNN_OPTS: '0' }, maxBuffer: 1024 * 1024 }
        );

        if (!orig.error && orig.status === 0) {
          try {
            const op = JSON.parse(String(orig.stdout || '').trim().split(/\r?\n/).filter(Boolean).pop() || '{}');
            if (!op.error) {
              parsed.originality = op.prediction;
              parsed.originality_confidence = op.confidence;
            }
          } catch (_e) {
            // ignore
          }
        }
      }
    }
  }

  return parsed;
}

function runComponentOriginalityClassifier(componentKey, imagePath) {
  const pythonCommand = resolvePythonCommand();
  const originalityScript = path.join(__dirname, 'ml', 'predict_originality.py');
  
  if (!fs.existsSync(originalityScript)) {
    throw new Error('Originality predictor script not found. Please ensure ml/predict_originality.py exists.');
  }

  const result = spawnSync(
    pythonCommand,
    [
      originalityScript,
      '--component-key', componentKey,
      '--image', imagePath,
      '--json'
    ],
    {
      encoding: 'utf8',
      timeout: 120000,
      cwd: __dirname,
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: '2',
        TF_ENABLE_ONEDNN_OPTS: '0'
      },
      maxBuffer: 1024 * 1024
    }
  );

  if (result.error) {
    throw new Error(`Originality classifier execution failed: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    const parsedError = parseClassifierOutput(stdout);
    const errorMessage = parsedError && parsedError.error
      ? parsedError.error
      : stderr || `Originality classifier exited with status ${result.status}`;

    throw new Error(errorMessage);
  }

  const parsed = parseClassifierOutput(result.stdout);
  if (!parsed || parsed.error) {
    throw new Error(parsed && parsed.error ? parsed.error : 'Invalid originality classifier response');
  }

  return parsed;
}

function runInventoryComponentDetector(imagePath) {
  const pythonCommand = resolvePythonCommand();

  if (!fs.existsSync(INVENTORY_PREDICT_SCRIPT)) {
    throw new Error('Inventory prediction script not found.');
  }

  const result = spawnSync(
    pythonCommand,
    [
      INVENTORY_PREDICT_SCRIPT,
      '--image', imagePath,
      '--base-dir', INVENTORY_DIR,
      '--json'
    ],
    {
      encoding: 'utf8',
      timeout: 120000,
      cwd: __dirname,
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: '2',
        TF_ENABLE_ONEDNN_OPTS: '0'
      },
      maxBuffer: 1024 * 1024
    }
  );

  if (result.error) {
    throw new Error(`Inventory classifier execution failed: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    const parsedError = parseClassifierOutput(stdout);
    const errorMessage = parsedError && parsedError.error
      ? parsedError.error
      : stderr || `Inventory classifier exited with status ${result.status}`;

    throw new Error(errorMessage);
  }

  const parsed = parseClassifierOutput(result.stdout);
  if (!parsed || parsed.error) {
    throw new Error(parsed && parsed.error ? parsed.error : 'Invalid inventory classifier response');
  }

  return parsed;
}

function runStudentComponentClassifier(imagePath) {
  const pythonCommand = resolvePythonCommand();
  const studentPredictScript = path.join(__dirname, 'ml', 'predict_student_classifier.py');

  if (!fs.existsSync(studentPredictScript)) {
    throw new Error('Student prediction script not found. Run training first.');
  }

  const result = spawnSync(
    pythonCommand,
    [
      studentPredictScript,
      '--image', imagePath,
      '--model-dir', ML_MODELS_DIR,
      '--json'
    ],
    {
      encoding: 'utf8',
      timeout: 120000,
      cwd: __dirname,
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: '2',
        TF_ENABLE_ONEDNN_OPTS: '0'
      },
      maxBuffer: 1024 * 1024
    }
  );

  if (result.error) {
    throw new Error(`Student classifier execution failed: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    const parsedError = parseClassifierOutput(stdout);
    const errorMessage = parsedError && parsedError.error
      ? parsedError.error
      : stderr || `Student classifier exited with status ${result.status}`;

    throw new Error(errorMessage);
  }

  const parsed = parseClassifierOutput(result.stdout);
  if (!parsed || parsed.error) {
    throw new Error(parsed && parsed.error ? parsed.error : 'Invalid classifier response');
  }

  return parsed;
}

function runYoloComponentDetector(imagePath) {
  const pythonCommand = resolvePythonCommand();

  if (!fs.existsSync(ML_YOLO_PREDICT_SCRIPT)) {
    throw new Error('YOLO prediction script not found. Run YOLO training first.');
  }

  const yoloModelPath = path.join(__dirname, 'runs', 'detect', 'ml', 'models', 'component_detector', 'weights', 'best.pt');
  if (!fs.existsSync(yoloModelPath)) {
    throw new Error(`YOLO model not found: ${yoloModelPath}`);
  }

  const result = spawnSync(
    pythonCommand,
    [
      ML_YOLO_PREDICT_SCRIPT,
      '--image', imagePath,
      '--model', yoloModelPath,
      '--json'
    ],
    {
      encoding: 'utf8',
      timeout: 120000,
      cwd: __dirname,
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: '2',
        TF_ENABLE_ONEDNN_OPTS: '0'
      },
      maxBuffer: 1024 * 1024
    }
  );

  if (result.error) {
    throw new Error(`YOLO detector execution failed: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    const parsedError = parseClassifierOutput(stdout);
    const errorMessage = parsedError && parsedError.error
      ? parsedError.error
      : stderr || `YOLO detector exited with status ${result.status}`;

    throw new Error(errorMessage);
  }

  const parsed = parseClassifierOutput(result.stdout);
  if (!parsed || parsed.error) {
    throw new Error(parsed && parsed.error ? parsed.error : 'Invalid YOLO detector response');
  }

  return parsed;
}

function runObjectDetector(imagePath) {
  const pythonCommand = resolvePythonCommand();
  const detectScript = path.join(__dirname, 'ml', 'detect_objects.py');

  if (!fs.existsSync(detectScript)) {
    throw new Error('Object detection script not found.');
  }

  const result = spawnSync(
    pythonCommand,
    [
      detectScript,
      '--image', imagePath,
      '--json'
    ],
    {
      encoding: 'utf8',
      timeout: 30000,
      cwd: __dirname,
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: '2',
        TF_ENABLE_ONEDNN_OPTS: '0'
      },
      maxBuffer: 1024 * 1024
    }
  );

  if (result.error) {
    throw new Error(`Object detection execution failed: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    let errorMessage = stderr || `Object detection exited with status ${result.status}`;

    try {
      const parsed = JSON.parse(stdout);
      if (parsed.error) {
        errorMessage = parsed.error;
      }
    } catch (_e) {
      // Not JSON, use stderr
    }

    throw new Error(errorMessage);
  }

  try {
    const parsed = JSON.parse(result.stdout);
    return parsed;
  } catch (e) {
    throw new Error(`Invalid object detection response: ${e.message}`);
  }
}

function runProjectPredictor(projectName) {
  const pythonCommand = resolvePythonCommand();

  if (!fs.existsSync(PROJ_EXPLAIN_PREDICT_SCRIPT)) {
    throw new Error('Project predictor script not found.');
  }

  const result = spawnSync(
    pythonCommand,
    [
      PROJ_EXPLAIN_PREDICT_SCRIPT,
      '--project', projectName,
      '--json'
    ],
    {
      encoding: 'utf8',
      timeout: 30000,
      cwd: PROJ_EXPLAIN_DIR,
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: '2',
        TF_ENABLE_ONEDNN_OPTS: '0'
      },
      maxBuffer: 1024 * 1024
    }
  );

  if (result.error) {
    throw new Error(`Project predictor execution failed: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    let errorMessage = stderr || `Project predictor exited with status ${result.status}`;

    try {
      const parsed = JSON.parse(stdout);
      if (parsed.error) {
        errorMessage = parsed.error;
      }
    } catch (_e) {
      // Not JSON, use stderr
    }

    throw new Error(errorMessage);
  }

  try {
    const parsed = JSON.parse(result.stdout);
    return parsed;
  } catch (e) {
    throw new Error(`Invalid project predictor response: ${e.message}`);
  }
}

function extractGeminiText(payload) {
  if (!payload || !Array.isArray(payload.candidates) || payload.candidates.length === 0) {
    return '';
  }

  const firstCandidate = payload.candidates[0] || {};
  const parts = firstCandidate.content && Array.isArray(firstCandidate.content.parts)
    ? firstCandidate.content.parts
    : [];

  const text = parts
    .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
    .join('\n')
    .trim();

  return text;
}

function buildDummyStudentReply(question) {
  const q = String(question || '').toLowerCase();

  // Check for explanation/definition questions first
  if ((q.includes('what is') || q.includes('explain') || q.includes('definition') || q.includes('tell me about')) && q.includes('arduino')) {
    return 'Arduino is an open-source microcontroller platform for learning electronics and programming. It has a simple programming language and many pins to connect sensors, LEDs, motors, and other components. Popular boards include Arduino Uno (most common), Arduino Nano (smaller), and Arduino Mega (more pins). You can build weather stations, robots, IoT projects, and more!';
  }
  if ((q.includes('what is') || q.includes('explain') || q.includes('definition')) && q.includes('esp32')) {
    return 'ESP32 is a powerful microcontroller with WiFi and Bluetooth built-in. Perfect for IoT projects that need wireless connectivity. More powerful than Arduino but slightly more complex to program.';
  }

  if (q.includes('arduino') || q.includes('uno')) {
    return 'For Arduino, start with a breadboard, jumper wires, USB cable, and one sensor. Connect 5V and GND first, then signal pins. Test with a simple blink or sensor-read sketch.';
  }
  if (q.includes('esp32') || q.includes('wifi') || q.includes('bluetooth')) {
    return 'For ESP32 projects, use a USB cable, breadboard, jumper wires, and a sensor module. Verify board/port settings in Arduino IDE before uploading code.';
  }
  if (q.includes('motor') || q.includes('servo') || q.includes('robot')) {
    return 'Use a motor driver for DC motors, separate motor power, and common ground with the controller. For servo, power from a stable 5V source and use one PWM pin.';
  }
  if (q.includes('sensor') || q.includes('dht') || q.includes('ultrasonic')) {
    return 'Connect VCC, GND, and signal correctly, then run a basic example sketch first. If readings are unstable, check wiring, delays, and power supply quality.';
  }
  if (q.includes('hello') || q.includes('hi') || q.includes('help')) {
    return 'Hi! Ask about wiring, parts list, coding steps, troubleshooting, or mini project ideas and I will guide you.';
  }

  return 'I can answer general student lab questions. Ask your goal, board name, what components you need, or how to connect things - and I will guide you!';
}

async function requestGoogleChat(apiKey, model, promptText) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);

  try {
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: promptText }]
          }
        ],
        generationConfig: {
          temperature: 0.5,
          maxOutputTokens: 500
        }
      })
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const upstreamMessage = payload && payload.error && payload.error.message
        ? String(payload.error.message)
        : `Google API request failed with status ${upstream.status}`;
      return { ok: false, error: upstreamMessage };
    }

    const reply = extractGeminiText(payload);
    if (!reply) {
      return { ok: false, error: 'No response text received from Google model.' };
    }

    return { ok: true, reply };
  } catch (err) {
    const messageText = err && err.name === 'AbortError'
      ? 'Google API request timed out. Please try again.'
      : (err && err.message ? String(err.message) : 'Unable to process chatbot request.');
    return { ok: false, error: messageText };
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractChatCompletionText(payload) {
  if (!payload || !Array.isArray(payload.choices) || payload.choices.length === 0) {
    return '';
  }

  const firstChoice = payload.choices[0] || {};
  const content = firstChoice.message && firstChoice.message.content;

  if (typeof content === 'string') {
    return content.trim();
  }

  if (Array.isArray(content)) {
    const text = content
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item.text === 'string') return item.text;
        return '';
      })
      .join('\n')
      .trim();
    return text;
  }

  return '';
}

function normalizeStudentChatReply(text) {
  const raw = String(text || '');
  if (!raw.trim()) return '';

  // Keep plain text output for UI readability and remove markdown/markdown-link artifacts.
  let cleaned = raw
    .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
    .replace(/[*_`#>|~]/g, '')
    .trim();

  // Collapse excessive spaces but preserve paragraph breaks where possible.
  cleaned = cleaned.replace(/[ \t]+/g, ' ').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  // Allow longer, more complete replies while still guarding against extremely large responses.
  if (cleaned.length > 2000) {
    cleaned = cleaned.slice(0, 2000).trim();
  }

  return cleaned;
}

function isLikelyIncompleteStudentReply(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return true;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length < 8) return true;

  if (/[.!?]["']?$/.test(cleaned)) {
    return false;
  }

  const lastWord = String(words[words.length - 1] || '').toLowerCase();
  const danglingEndings = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'to', 'of', 'for', 'with', 'in', 'on', 'at', 'from', 'by', 'as', 'is', 'are', 'was', 'were'
  ]);

  if (danglingEndings.has(lastWord)) {
    return true;
  }

  return true;
}

async function requestChatCompletionApi(options) {
  const {
    endpoint,
    apiKey,
    model,
    systemPrompt,
    userMessage,
    providerName,
    extraHeaders = {}
  } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage }
        ],
        temperature: 0.5,
        max_tokens: 500
      })
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const upstreamMessage = payload && payload.error && payload.error.message
        ? String(payload.error.message)
        : `${providerName} request failed with status ${upstream.status}`;
      return { ok: false, error: upstreamMessage };
    }

    const reply = extractChatCompletionText(payload);
    if (!reply) {
      return { ok: false, error: `No response text received from ${providerName}.` };
    }

    return { ok: true, reply };
  } catch (err) {
    const messageText = err && err.name === 'AbortError'
      ? `${providerName} request timed out. Please try again.`
      : (err && err.message ? String(err.message) : `Unable to process ${providerName} request.`);
    return { ok: false, error: messageText };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function requestGroqChat(apiKey, model, systemPrompt, userMessage) {
  return requestChatCompletionApi({
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    apiKey,
    model,
    systemPrompt,
    userMessage,
    providerName: 'Groq'
  });
}

async function requestOpenRouterChat(apiKey, model, systemPrompt, userMessage) {
  return requestChatCompletionApi({
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    apiKey,
    model,
    systemPrompt,
    userMessage,
    providerName: 'OpenRouter',
    extraHeaders: {
      'HTTP-Referer': 'http://localhost:3000',
      'X-Title': 'Inventory Student Chatbot'
    }
  });
}

function appendIotInventoryRow(entry) {
  const quantity = Math.max(1, parseInt(entry.quantity, 10) || 1);
  const price = Number.parseFloat(entry.price) || 0;
  const totalValue = Number((quantity * price).toFixed(2));

  const row = [
    entry.sku || '-',
    entry.item_name || '',
    entry.category || 'Other',
    quantity,
    Number(price.toFixed(2)),
    totalValue,
    entry.date_added || new Date().toISOString().slice(0, 10),
    formatCenterName(entry.center_num, entry.center_name)
  ].map(csvEscape).join(',') + '\n';

  fs.appendFile(IOT_DATASET_FILE, row, (err) => {
    if (err) {
      console.error('Failed to append iot inventory row:', err);
    }
  });
}

// Initialize SQLite Database
const db = new sqlite3.Database('inventory.db', (err) => {
  if (err) {
    console.error('Database connection error:', err);
  } else {
    console.log('Connected to SQLite database');
    initializeDatabase();
  }
});

// Initialize Database Tables
function initializeDatabase() {
  ensureDatasetStorage();
  ensureMlStorage();

  db.serialize(() => {
    // Users table
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT NOT NULL,
        center_num INTEGER,
        center_name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Inventory Items table
    db.run(`
      CREATE TABLE IF NOT EXISTS inventory_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        center_num INTEGER NOT NULL,
        item_name TEXT NOT NULL,
        category TEXT,
        quantity INTEGER NOT NULL,
        price REAL NOT NULL,
        date_added DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Inventory Requests table
    db.run(`
      CREATE TABLE IF NOT EXISTS inventory_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_from_center INTEGER NOT NULL,
        request_from_user TEXT NOT NULL,
        item_name TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        status TEXT DEFAULT 'pending',
        request_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        approved_by TEXT,
        approval_date DATETIME
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS barcode_catalog (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        barcode TEXT UNIQUE NOT NULL,
        sku TEXT UNIQUE,
        item_name TEXT NOT NULL,
        category TEXT,
        price REAL NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('Database tables initialized');
  });
}

function generateBarcodeValue() {
  const now = Date.now().toString();
  const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return `${now}${random}`;
}

function movingAverage(values, windowSize = 3) {
  if (!values || values.length === 0) return 0;
  const recent = values.slice(-windowSize).map((v) => Number(v) || 0);
  const sum = recent.reduce((s, n) => s + n, 0);
  return recent.length === 0 ? 0 : sum / recent.length;
}

function roundMetric(value) {
  if (!Number.isFinite(value)) return null;
  return Number(value.toFixed(4));
}

function buildForecastAnalytics(monthlyRows) {
  if (!monthlyRows || monthlyRows.length === 0) {
    return {
      trend: { labels: [], totals: [] },
      prediction: { labels: [], actual: [], predicted: [], next_month_forecast: [] },
      metrics: { mae: null, rmse: null, mape: null, samples: 0 }
    };
  }

  const monthSet = new Set();
  const categorySet = new Set();
  const valueMap = new Map();

  monthlyRows.forEach((row) => {
    const month = String(row.month || '');
    const category = row.category || 'Other';
    const quantity = Number(row.total_quantity) || 0;

    monthSet.add(month);
    categorySet.add(category);
    valueMap.set(`${month}::${category}`, quantity);
  });

  const months = Array.from(monthSet).sort();
  const categories = Array.from(categorySet).sort();

  const trendTotals = months.map((month) => {
    return categories.reduce((sum, category) => {
      return sum + (valueMap.get(`${month}::${category}`) || 0);
    }, 0);
  });

  const predictionLabels = [];
  const predictionActual = [];
  const predictionPredicted = [];
  const nextMonthForecast = [];

  const absoluteErrors = [];
  const squaredErrors = [];
  const absolutePercentageErrors = [];

  categories.forEach((category) => {
    const values = months.map((month) => valueMap.get(`${month}::${category}`) || 0);
    if (values.length === 0) return;

    for (let i = 1; i < values.length; i += 1) {
      const actual = values[i];
      const predicted = movingAverage(values.slice(0, i), 3);
      const error = actual - predicted;

      absoluteErrors.push(Math.abs(error));
      squaredErrors.push(error * error);
      if (actual !== 0) {
        absolutePercentageErrors.push(Math.abs(error) / Math.abs(actual));
      }
    }

    const latestActual = values[values.length - 1];
    const latestPredicted = values.length > 1 ? movingAverage(values.slice(0, -1), 3) : latestActual;
    const forecastNext = movingAverage(values, 3);

    predictionLabels.push(category);
    predictionActual.push(Number(latestActual.toFixed(2)));
    predictionPredicted.push(Number(latestPredicted.toFixed(2)));
    nextMonthForecast.push(Number(forecastNext.toFixed(2)));
  });

  const mae = absoluteErrors.length > 0 ? average(absoluteErrors) : null;
  const rmse = squaredErrors.length > 0
    ? Math.sqrt(average(squaredErrors))
    : null;
  const mape = absolutePercentageErrors.length > 0
    ? average(absolutePercentageErrors) * 100
    : null;

  return {
    trend: {
      labels: months,
      totals: trendTotals.map((val) => Number(val.toFixed(2)))
    },
    prediction: {
      labels: predictionLabels,
      actual: predictionActual,
      predicted: predictionPredicted,
      next_month_forecast: nextMonthForecast
    },
    metrics: {
      mae: roundMetric(mae),
      rmse: roundMetric(rmse),
      mape: roundMetric(mape),
      samples: absoluteErrors.length
    }
  };
}

app.get('/api/analytics/forecast-accuracy', (req, res) => {
  db.all(`
    SELECT
      strftime('%Y-%m', date_added) AS month,
      COALESCE(category, 'Other') AS category,
      SUM(CAST(quantity AS REAL)) AS total_quantity
    FROM inventory_items
    WHERE date_added IS NOT NULL
    GROUP BY month, category
    ORDER BY month ASC, category ASC
  `, [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }

    const analytics = buildForecastAnalytics(rows || []);
    res.json(analytics);
  });
});

// ==================== API ENDPOINTS ====================

// Get all inventory items
app.get('/api/inventory', (req, res) => {
  db.all(`
    SELECT * FROM inventory_items ORDER BY date_added DESC
  `, [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

// Get inventory for specific center
app.get('/api/inventory/:centerNum', (req, res) => {
  const { centerNum } = req.params;
  db.all(`
    SELECT * FROM inventory_items WHERE center_num = ? ORDER BY date_added DESC
  `, [centerNum], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

// Add inventory item
app.post('/api/inventory', (req, res) => {
  const { center_num, item_name, category, quantity, price } = req.body;
  
  db.run(`
    INSERT INTO inventory_items (center_num, item_name, category, quantity, price)
    VALUES (?, ?, ?, ?, ?)
  `, [center_num, item_name, category, quantity, price], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }

    appendIotInventoryRow({
      sku: req.body.sku || '-',
      item_name,
      category,
      quantity,
      price,
      center_num,
      center_name: req.body.center_name,
      date_added: new Date().toISOString().slice(0, 10)
    });

    res.json({ id: this.lastID, message: 'Item added successfully' });
  });
});

// Save localStorage-driven adds into iot inventory CSV file
app.post('/api/dataset/iot-inventory/add', (req, res) => {
  const { sku, item_name, category, quantity, price, center_num, center_name, date_added } = req.body || {};

  if (!item_name || center_num === undefined || center_num === null) {
    res.status(400).json({ error: 'item_name and center_num are required.' });
    return;
  }

  appendIotInventoryRow({
    sku,
    item_name,
    category,
    quantity,
    price,
    center_num,
    center_name,
    date_added
  });

  res.json({ message: 'Inventory row appended to iot_inventory_dataset.csv' });
});

// Update inventory item
app.put('/api/inventory/:id', (req, res) => {
  const { id } = req.params;
  const { item_name, category, quantity, price } = req.body;
  
  db.run(`
    UPDATE inventory_items 
    SET item_name = ?, category = ?, quantity = ?, price = ?
    WHERE id = ?
  `, [item_name, category, quantity, price, id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'Item updated successfully' });
  });
});

// Delete inventory item
app.delete('/api/inventory/:id', (req, res) => {
  const { id } = req.params;
  
  db.run(`DELETE FROM inventory_items WHERE id = ?`, [id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'Item deleted successfully' });
  });
});

// ==================== INVENTORY REQUESTS ====================

// Get all requests for master admin
app.get('/api/requests', (req, res) => {
  db.all(`
    SELECT * FROM inventory_requests ORDER BY request_date DESC
  `, [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

// Get requests for specific center
app.get('/api/requests/center/:centerNum', (req, res) => {
  const { centerNum } = req.params;
  db.all(`
    SELECT * FROM inventory_requests WHERE request_from_center = ? ORDER BY request_date DESC
  `, [centerNum], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

// Submit inventory request
app.post('/api/requests', (req, res) => {
  const { request_from_center, request_from_user, item_name, quantity } = req.body;
  
  db.run(`
    INSERT INTO inventory_requests (request_from_center, request_from_user, item_name, quantity)
    VALUES (?, ?, ?, ?)
  `, [request_from_center, request_from_user, item_name, quantity], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ id: this.lastID, message: 'Request submitted successfully' });
  });
});

// Approve request
app.put('/api/requests/:id/approve', (req, res) => {
  const { id } = req.params;
  const { approved_by } = req.body;
  
  db.run(`
    UPDATE inventory_requests 
    SET status = 'approved', approved_by = ?, approval_date = CURRENT_TIMESTAMP
    WHERE id = ?
  `, [approved_by, id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'Request approved successfully' });
  });
});

// Reject request
app.put('/api/requests/:id/reject', (req, res) => {
  const { id } = req.params;
  const { approved_by } = req.body;
  
  db.run(`
    UPDATE inventory_requests 
    SET status = 'rejected', approved_by = ?, approval_date = CURRENT_TIMESTAMP
    WHERE id = ?
  `, [approved_by, id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'Request rejected successfully' });
  });
});

// ==================== USER MANAGEMENT ====================

// Get all center users
app.get('/api/users', (req, res) => {
  db.all(`
    SELECT id, username, role, center_num, center_name FROM users ORDER BY id
  `, [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

// Add new user
app.post('/api/users', (req, res) => {
  const { username, password, role, center_num, center_name } = req.body;
  
  db.run(`
    INSERT INTO users (username, password, role, center_num, center_name)
    VALUES (?, ?, ?, ?, ?)
  `, [username, password, role, center_num, center_name], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ id: this.lastID, message: 'User added successfully' });
  });
});

// Delete user
app.delete('/api/users/:id', (req, res) => {
  const { id } = req.params;
  
  db.run(`DELETE FROM users WHERE id = ?`, [id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'User deleted successfully' });
  });
});

// ==================== BARCODE CATALOG ====================

app.get('/api/barcodes', (req, res) => {
  db.all(`
    SELECT id, barcode, sku, item_name, category, price, created_at
    FROM barcode_catalog
    ORDER BY created_at DESC
  `, [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

app.post('/api/barcodes/generate', (req, res) => {
  const barcode = generateBarcodeValue();
  res.json({ barcode });
});

app.post('/api/barcodes/save', (req, res) => {
  const { sku, barcode, item_name, category, price } = req.body;

  if (!barcode || !item_name || price === undefined || price === null) {
    res.status(400).json({ error: 'barcode, item_name, and price are required.' });
    return;
  }

  const normalizedBarcode = String(barcode).trim();
  const normalizedSku = sku && String(sku).trim() ? String(sku).trim() : null;
  const normalizedName = String(item_name).trim();
  const normalizedCategory = category || 'Other';
  const parsedPrice = parseFloat(price);

  if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
    res.status(400).json({ error: 'price must be a valid non-negative number.' });
    return;
  }

  db.run(`
    INSERT INTO barcode_catalog (barcode, sku, item_name, category, price)
    VALUES (?, ?, ?, ?, ?)
  `, [normalizedBarcode, normalizedSku, normalizedName, normalizedCategory, parsedPrice], function(err) {
    if (err) {
      const conflict = err.message && (err.message.includes('barcode_catalog.barcode') || err.message.includes('barcode_catalog.sku'));
      res.status(conflict ? 409 : 500).json({ error: conflict ? 'Barcode or SKU already exists.' : err.message });
      return;
    }

    appendDatasetEvent({
      event_type: 'SAVED',
      barcode: normalizedBarcode,
      sku: normalizedSku,
      item_name: normalizedName,
      category: normalizedCategory,
      price: parsedPrice,
      notes: 'Barcode item saved to catalog and dataset'
    });

    res.json({
      id: this.lastID,
      barcode: normalizedBarcode,
      sku: normalizedSku,
      item_name: normalizedName,
      category: normalizedCategory,
      price: parsedPrice,
      message: 'Barcode saved to catalog and dataset.'
    });
  });
});

app.get('/api/barcodes/:code', (req, res) => {
  const code = String(req.params.code || '').trim();

  db.get(`
    SELECT id, barcode, sku, item_name, category, price, created_at
    FROM barcode_catalog
    WHERE barcode = ? OR sku = ?
    LIMIT 1
  `, [code, code], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    if (!row) {
      res.status(404).json({ error: 'No catalog item found for this barcode/SKU.' });
      return;
    }
    res.json(row);
  });
});

app.post('/api/barcodes/scan', (req, res) => {
  const { barcode, center_num } = req.body;
  const quantity = Math.max(1, parseInt(req.body.quantity || 1, 10));

  if (!barcode || !center_num) {
    res.status(400).json({ error: 'barcode and center_num are required.' });
    return;
  }

  db.get(`
    SELECT id, barcode, sku, item_name, category, price
    FROM barcode_catalog
    WHERE barcode = ? OR sku = ?
    LIMIT 1
  `, [barcode, barcode], (lookupErr, item) => {
    if (lookupErr) {
      res.status(500).json({ error: lookupErr.message });
      return;
    }

    if (!item) {
      res.status(404).json({ error: 'Scanned code not found in barcode dataset/catalog.' });
      return;
    }

    db.get(`
      SELECT id, quantity
      FROM inventory_items
      WHERE center_num = ? AND item_name = ?
      LIMIT 1
    `, [center_num, item.item_name], (invErr, existingInventory) => {
      if (invErr) {
        res.status(500).json({ error: invErr.message });
        return;
      }

      const completeScan = () => {
        appendDatasetEvent({
          event_type: 'SCANNED',
          barcode: item.barcode,
          sku: item.sku,
          item_name: item.item_name,
          category: item.category,
          price: item.price,
          center_num,
          quantity,
          notes: 'Scanned and added to inventory entry'
        });

        res.json({
          message: 'Scan processed and inventory entry added.',
          item,
          entry: {
            center_num,
            quantity,
            inventory_mode: existingInventory ? 'updated' : 'created'
          }
        });
      };

      if (existingInventory) {
        const newQty = parseInt(existingInventory.quantity, 10) + quantity;
        db.run(`
          UPDATE inventory_items
          SET quantity = ?, price = ?, category = ?
          WHERE id = ?
        `, [newQty, item.price, item.category || 'Other', existingInventory.id], function(updateErr) {
          if (updateErr) {
            res.status(500).json({ error: updateErr.message });
            return;
          }
          completeScan();
        });
      } else {
        db.run(`
          INSERT INTO inventory_items (center_num, item_name, category, quantity, price)
          VALUES (?, ?, ?, ?, ?)
        `, [center_num, item.item_name, item.category || 'Other', quantity, item.price], function(insertErr) {
          if (insertErr) {
            res.status(500).json({ error: insertErr.message });
            return;
          }
          completeScan();
        });
      }
    });
  });
});

// ==================== RETURN AUTHENTICITY CLASSIFIER ====================

app.post('/api/components/authenticate-return', (req, res) => {
  const { component_name, image_base64 } = req.body || {};
  const componentKey = normalizeComponentKey(component_name);

  if (!componentKey) {
    res.status(400).json({ error: 'component_name must be ESP32, Arduino Nano, Arduino Uno, or Arduino Uno R3.' });
    return;
  }

  if (!image_base64 || typeof image_base64 !== 'string') {
    res.status(400).json({ error: 'image_base64 is required.' });
    return;
  }

  const imageData = image_base64.includes(',')
    ? image_base64.split(',').pop()
    : image_base64;

  let imageBuffer;
  try {
    imageBuffer = Buffer.from(imageData, 'base64');
  } catch (_err) {
    res.status(400).json({ error: 'Invalid base64 image data.' });
    return;
  }

  if (!imageBuffer || imageBuffer.length === 0) {
    res.status(400).json({ error: 'Decoded image data is empty.' });
    return;
  }

  const tempFile = path.join(
    os.tmpdir(),
    `component-return-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.jpg`
  );

  try {
    fs.writeFileSync(tempFile, imageBuffer);
    const originality = runComponentOriginalityClassifier(componentKey, tempFile);

    res.json({
      component_name: component_name,
      component: component_name,
      component_key: componentKey,
      prediction: originality.prediction,
      confidence: 1.0,
      originality: originality.prediction,
      originality_confidence: originality.confidence ?? 0,
      probabilities: originality.probabilities || null,
      model_version: originality.model_version || null,
      generated_at: new Date().toISOString()
    });
  } catch (err) {
    const message = err && err.message ? String(err.message) : 'Classification failed.';
    const isTimeout = /ETIMEDOUT/i.test(message);
    console.error(`[authenticate-return error] ${message}`);
    res.status(500).json({
      error: isTimeout
        ? 'Classifier timed out while loading model. Please retry once; if it repeats, keep server running and try again.'
        : message
    });
  } finally {
    if (fs.existsSync(tempFile)) {
      try {
        fs.unlinkSync(tempFile);
      } catch (_err) {
        // ignore cleanup errors
      }
    }
  }
});

// ==================== COMPONENT SCANNER (Webcam + ML + CSV) ====================
function loadComponentsDatabase() {
  // Try to load from components_description.csv first, then fallback to components_database.csv
  const csvPath1 = path.join(__dirname, 'dataset', 'components_description.csv');
  const csvPath2 = path.join(__dirname, 'dataset', 'components_database.csv');
  
  const csvPath = fs.existsSync(csvPath1) ? csvPath1 : csvPath2;
  const componentsMap = {};

  if (!fs.existsSync(csvPath)) {
    return componentsMap;
  }

  const fileContent = fs.readFileSync(csvPath, 'utf-8');
  const lines = fileContent.split('\n').slice(1); // skip header

  lines.forEach((line) => {
    if (!line.trim()) return;
    const parts = line.split(',').map(p => p.trim());
    if (parts.length < 2) return;

    // Handle both CSV formats
    // Format 1: component,description,usage,working,pin_configuration,power_requirements,common_uses_projects
    // Format 2: component_name,component_type,description,pin_configuration,power_requirements,common_uses,specifications
    
    const componentName = parts[0];
    let data;
    
    if (csvPath.includes('components_description')) {
      // New format (student dataset)
      data = {
        component_name: parts[0],
        component_type: parts[1] || 'Component',
        description: parts[1] || 'No description',
        usage: parts[2] || '',
        working: parts[3] || '',
        pin_configuration: parts[4] || 'No pin info',
        power_requirements: parts[5] || 'No power info',
        common_uses: parts[6] || 'No uses info'
      };
    } else {
      // Old format
      data = {
        component_name: parts[0],
        component_type: parts[1],
        description: parts[2],
        pin_configuration: parts[3],
        power_requirements: parts[4],
        common_uses: parts[5],
        specifications: parts[6]
      };
    }
    
    componentsMap[componentName.toLowerCase()] = data;
  });

  return componentsMap;
}

app.post('/api/components/identify', (req, res) => {
  const { image_base64 } = req.body || {};

  if (!image_base64 || typeof image_base64 !== 'string') {
    res.status(400).json({ error: 'image_base64 is required.' });
    return;
  }

  const imageData = image_base64.includes(',')
    ? image_base64.split(',').pop()
    : image_base64;

  let imageBuffer;
  try {
    imageBuffer = Buffer.from(imageData, 'base64');
  } catch (_err) {
    res.status(400).json({ error: 'Invalid base64 image data.' });
    return;
  }

  if (!imageBuffer || imageBuffer.length === 0) {
    res.status(400).json({ error: 'Decoded image data is empty.' });
    return;
  }

  const tempFile = path.join(
    os.tmpdir(),
    `component-identify-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.jpg`
  );

  try {
    fs.writeFileSync(tempFile, imageBuffer);
    const prediction = runInventoryComponentDetector(tempFile);
    const componentName = String(prediction.component_name || '').trim();

    if (!componentName) {
      res.json({
        success: true,
        detection: {
          component_name: null,
          confidence: 0,
          component_key: null
        },
        component_info: {
          component_name: 'Product Mismatch',
          component_type: 'Unknown',
          description: 'Could not identify a matching product from this image.',
          usage: '',
          working: '',
          pin_configuration: 'N/A',
          power_requirements: 'N/A',
          common_uses: 'N/A'
        },
        probabilities: {},
        generated_at: new Date().toISOString(),
        source: 'inventory-model'
      });
      return;
    }

    res.json({
      success: true,
      detection: {
        component_name: componentName,
        confidence: prediction.confidence || 0,
        component_key: prediction.class_index ?? null
      },
      component_info: {
        component_name: componentName,
        component_type: 'Component',
        description: prediction.description || 'No description available',
        usage: prediction.usage || '',
        working: prediction.working || '',
        pin_configuration: 'N/A',
        power_requirements: 'N/A',
        common_uses: 'N/A'
      },
      probabilities: {},
      generated_at: new Date().toISOString(),
      source: 'inventory-model'
    });
  } catch (err) {
    const message = err && err.message ? String(err.message) : 'Identification failed.';
    const isTimeout = /ETIMEDOUT/i.test(message);
    res.status(500).json({
      error: isTimeout
        ? 'Identifier timed out. The model is loading. Please retry.'
        : message
    });
  } finally {
    if (fs.existsSync(tempFile)) {
      try {
        fs.unlinkSync(tempFile);
      } catch (_err) {
        // ignore cleanup errors
      }
    }
  }
});

app.post('/api/student-chat', async (req, res) => {
  const message = String(req.body && req.body.message ? req.body.message : '').trim();

  if (!message) {
    res.status(400).json({ error: 'Message is required.' });
    return;
  }

  const googleApiKey = String(process.env.GOOGLE_API_KEY || '').trim();
  const groqApiKey = String(process.env.GROQ_API_KEY || '').trim();
  const openRouterApiKey = String(process.env.OPENROUTER_API_KEY || '').trim();

  if (!googleApiKey && !groqApiKey && !openRouterApiKey) {
    res.status(503).json({
      error: 'No AI provider is configured. Set GOOGLE_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY.'
    });
    return;
  }

  const systemPrompt = [
    'You are a helpful student lab assistant for electronics and IoT projects.',
    'Reply in plain text only.',
    'Do not use markdown symbols, bullets, bold, italics, or asterisks.',
    'Never answer with only one short sentence when the user asks about a component, use, type, wiring, or project idea.',
    'Give a direct answer first, then add one short practical example or use case.',
    'Keep answers concise but helpful: usually 3 to 5 sentences.',
    'If the question is about a component, explain what it does, where it is used, and one wiring or safety note if relevant.',
    'For questions like what is it, what is the use, or which types are there, answer in 3 short sentences with one sentence for definition, one for use, and one for an example.',
    'Always finish with a complete final sentence. Do not stop mid-sentence or with hanging fragments.',
    'If asked for unsafe electrical actions, warn and suggest safer alternatives.'
  ].join(' ');

  const googleModels = Array.from(new Set([
    String(process.env.GOOGLE_MODEL || '').trim(),
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-2.0-flash-001',
    'gemini-2.0-flash-lite',
    'gemini-2.0-flash',
    'gemma-3-12b-it',
    'gemma-3-4b-it'
  ].filter(Boolean)));

  const groqModels = Array.from(new Set([
    String(process.env.GROQ_MODEL || '').trim(),
    'llama-3.1-70b-versatile',
    'llama-3.1-8b-instant'
  ].filter(Boolean)));

  const openRouterModels = Array.from(new Set([
    String(process.env.OPENROUTER_MODEL || '').trim(),
    'meta-llama/llama-3.1-8b-instruct:free',
    'mistralai/mistral-7b-instruct:free',
    'google/gemma-2-9b-it:free'
  ].filter(Boolean)));

  const providersToTry = [];

  if (googleApiKey) {
    providersToTry.push({
      source: 'google',
      apiKey: googleApiKey,
      models: googleModels,
      call: (model, questionText = message) => requestGoogleChat(
        googleApiKey,
        model,
        `${systemPrompt}\n\nStudent question: ${questionText}`
      )
    });
  }

  if (groqApiKey) {
    providersToTry.push({
      source: 'groq',
      apiKey: groqApiKey,
      models: groqModels,
      call: (model, questionText = message) => requestGroqChat(groqApiKey, model, systemPrompt, questionText)
    });
  }

  if (openRouterApiKey) {
    providersToTry.push({
      source: 'openrouter',
      apiKey: openRouterApiKey,
      models: openRouterModels,
      call: (model, questionText = message) => requestOpenRouterChat(openRouterApiKey, model, systemPrompt, questionText)
    });
  }

  let lastError = '';

  for (const provider of providersToTry) {
    for (const model of provider.models) {
      const result = await provider.call(model);
      if (result.ok) {
        const cleanedReply = normalizeStudentChatReply(result.reply);
        if (!cleanedReply) {
          lastError = 'AI returned an empty response.';
          continue;
        }

        let finalReply = cleanedReply;

        if (isLikelyIncompleteStudentReply(cleanedReply)) {
          const rewritePrompt = `Rewrite a complete, helpful answer in 3 to 5 sentences for this student question: ${message}`;
          const retryResult = await provider.call(model, rewritePrompt);

          if (retryResult.ok) {
            const retriedReply = normalizeStudentChatReply(retryResult.reply);
            if (retriedReply && (!isLikelyIncompleteStudentReply(retriedReply) || retriedReply.length > finalReply.length)) {
              finalReply = retriedReply;
            }
          }
        }

        res.json({ reply: finalReply, source: provider.source, model });
        return;
      }
      lastError = result.error || lastError;
    }
  }

  res.json({
    error: lastError || 'AI provider unavailable. Please try again.'
  });
});

app.post('/api/project-helper/search', (req, res) => {
  const projectName = String(req.body && req.body.project ? req.body.project : '').trim();

  if (!projectName) {
    res.status(400).json({ error: 'Project name is required.' });
    return;
  }

  try {
    const prediction = runProjectPredictor(projectName);
    
    if (!prediction.success) {
      res.status(400).json({
        success: false,
        error: prediction.error || 'Failed to get project recommendations.'
      });
      return;
    }

    res.json({
      success: true,
      project_name: prediction.project_name,
      description: prediction.description,
      components: prediction.components,
      component_details: prediction.component_details || [],
      steps: prediction.steps,
      demo_youtube: prediction.demo_youtube || '',
      source: 'ml-model',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    const message = err && err.message ? String(err.message) : 'Project helper search failed.';
    res.status(500).json({
      success: false,
      error: message
    });
  }
});

// ==================== SERVER START ====================

app.listen(PORT, () => {
  console.log(`Inventory System Server running on http://localhost:${PORT}`);
});

// Handle database close on app exit
process.on('SIGINT', () => {
  db.close((err) => {
    if (err) console.error(err.message);
    console.log('Database closed');
    process.exit(0);
  });
});
