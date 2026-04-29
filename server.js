const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static("public"));

let sensorData = [];

// Receive data
app.post("/data", (req, res) => {
  const data = req.body;

  // AI LOGIC
  let status = "Healthy";
  let efficiency = Math.round((data.energy / data.sunlight) * 100);

  if (data.dust > 100) status = "Needs Cleaning";
  if (data.temp > 45) status = "Overheating";

  if (efficiency < 50) status = "Low Efficiency";

  const entry = {
    ...data,
    efficiency,
    status,
    time: new Date()
  };

  sensorData.push(entry);

  res.json({ message: "Data processed", entry });
});

// Latest data
app.get("/latest", (req, res) => {
  res.json(sensorData.slice(-10));
});

// Prediction (fake AI but looks cool)
app.get("/prediction", (req, res) => {
  if (sensorData.length === 0) {
    return res.json({ msg: "No data yet" });
  }

  const last = sensorData[sensorData.length - 1];

  let prediction = "Stable performance";

  if (last.temp > 40) {
    prediction = "Efficiency may drop due to heat";
  }

  if (last.dust > 80) {
    prediction = "Dust accumulation will reduce output soon";
  }

  res.json({
    prediction,
    recommendation: "Clean panel / monitor temperature"
  });
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});