/**
 * server.js — Solar Panel Monitor Backend
 * * Updated to use Gemini 1.5 Flash for better Free Tier stability.
 */

const express = require('express');
const http    = require('http');
const { WebSocketServer }  = require('ws');
const { SerialPort }       = require('serialport');
const { ReadlineParser }   = require('@serialport/parser-readline');

// ── Config ─────────────────────────────────────────────────────────────────────
const HTTP_PORT   = process.env.PORT        || 3001;
const SERIAL_PATH = process.env.SERIAL_PORT || 'COM3';
const BAUD_RATE   = parseInt(process.env.BAUD_RATE || '9600', 10);

// Use Gemini 1.5 Flash which is generally more accessible on free tier quotas
const GEMINI_KEY  = 'YOUR_ACTUAL_API_KEY_HERE'; 
const GEMINI_URL  = https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_KEY};

// ── Express + HTTP + WS ────────────────────────────────────────────────────────
const app    = express();
const server = http.createServer(app);
const wss    = new WebSocketServer({ server });

app.use(express.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// ── State ──────────────────────────────────────────────────────────────────────
let latestReading = null;
const ANALYSIS_WINDOW = 15;
const readingBuffer   = [];

// ── REST: latest reading ───────────────────────────────────────────────────────
app.get('/api/latest', (req, res) => {
  res.json(latestReading || {});
});

// ── REST: Gemini analysis ──────────────────────────────────────────────────────
app.get('/api/analyse', async (req, res) => {
  if (readingBuffer.length < 5) {
    return res.json({ analysis: 'Collecting data — please wait.' });
  }

  const n = readingBuffer.length;
  const avg = key => (readingBuffer.reduce((s, r) => s + (r[key] || 0), 0) / n).toFixed(2);
  const summary = {
    samples: n,
    light: avg('light'),
    temp: avg('temp'),
    humidity: avg('humidity'),
    voltage: avg('voltage'),
    current: avg('current'),
    power: avg('power'),
  };

  const prompt = Solar data summary: ${JSON.stringify(summary)}. Provide a brief efficiency status and a maintenance recommendation. Use plain text.;

  try {
    const response = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });

    const result = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({ 
        analysis: API Error: ${result.error?.message || 'Check your quota/billing.'} 
      });
    }

    // THIS IS THE LINE THAT WAS CAUSING THE ERROR:
    const analysis = result.candidates?.[0]?.content?.parts?.[0]?.text || 'No response.';   
    res.json({ analysis, summary, timestamp: new Date().toISOString() });

  } catch (err) {
    res.status(500).json({ analysis: 'Server error connecting to Gemini.' });
  }
});

// ── WebSocket ──────────────────────────────────────────────────────────────────
function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === 1) client.send(msg);
  });
}

wss.on('connection', (ws) => {
  if (latestReading) ws.send(JSON.stringify(latestReading));
});

// ── Serial Port ────────────────────────────────────────────────────────────────
function startSerial() {
  const port   = new SerialPort({ path: SERIAL_PATH, baudRate: BAUD_RATE });
  const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));

  port.on('open', () => console.log([serial] connected to ${SERIAL_PATH}));

  parser.on('data', (line) => {
    try {
      const data = JSON.parse(line.trim());
      data.ts = Date.now();
      latestReading = data;
      readingBuffer.push(data);
      if (readingBuffer.length > ANALYSIS_WINDOW) readingBuffer.shift();
      broadcast(data);
    } catch (e) {
      // Ignore non-JSON lines
    }
  });

  port.on('error', () => setTimeout(startSerial, 5000));
}

// ── Start ──────────────────────────────────────────────────────────────────────
server.listen(HTTP_PORT, () => {
  console.log([http] server running on port ${HTTP_PORT});
  startSerial();
});