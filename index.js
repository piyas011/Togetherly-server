import express from "express";
import { MongoClient, ObjectId } from "mongodb";
import cors from "cors";
import "dotenv/config";

const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = (
  process.env.FRONTEND_URLS || process.env.FRONTEND_URL || ""
)
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

// Apply CORS before body parsing so browser preflight requests are answered
// before they reach any route-specific middleware.
app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        allowedOrigins.includes(origin.replace(/\/$/, "")) ||
        /^https:\/\/[^/]+\.vercel\.app$/.test(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI);
export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}
const connectedClient = await connectToMongoDB();
const db = connectedClient.db("Togetherly");
const eventsCollection = db.collection("events");
const participant = db.collection("participants");
const newsletterCollection = db.collection("newsletter");

function isValidObjectId(id) {
  return ObjectId.isValid(id);
}

app.get("/", (req, res) => {
  res.send("Hello World!");
});

app.get("/events", async (req, res) => {
  const limit = Number(req.query.limit);
  try {
    const events = await eventsCollection.find().limit(limit).toArray();
    res.json(events);
  } catch (err) {
    console.error("Error fetching events:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});
app.get("/my-events/:userId", async (req, res) => {
  const userId = req.params.userId;
  try {
    const joinedEvents = await eventsCollection
      .find({ organizerId: userId })
      .toArray();
    res.send(joinedEvents);
  } catch (err) {
    console.error("Error fetching events : ", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});
app.get("/events/:id", async (req, res) => {
  const authHeader = req.headers.authorization;
  console.log("Authorization Header:", authHeader);

  const id = req.params.id;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid event ID." });
  }
  try {
    const event = await eventsCollection.findOne({ _id: new ObjectId(id) });
    res.send(event);
  } catch (err) {
    console.error("Error fetching events : ", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.delete("/events/:id", (req, res) => {
  const id = req.params.id;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid event ID." });
  }
  eventsCollection
    .deleteOne({ _id: new ObjectId(id) })
    .then((result) => {
      res.send(result);
    })
    .catch((err) => {
      console.error("Error deleting event:", err);
      res.status(500).json({ error: "Internal Server Error" });
    });
});

app.post("/events", async (req, res) => {
  const event = req.body;
  try {
    const result = await eventsCollection.insertOne(event);
    res.status(201).json({
      message: "Event created successfully",
      eventId: result.insertedId,
    });
  } catch (err) {
    console.error("Error creating event:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.patch("/events/:id", async (req, res) => {
  const id = req.params.id;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid event ID." });
  }
  const updatedEvent = req.body;
  try {
    const result = await eventsCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updatedEvent },
    );
    res.send(result);
  } catch (err) {
    console.error("Error updating event:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/participants", async (req, res) => {
  const participantData = req.body;
  try {
    if (!participantData?.user?.id || !participantData?.event?._id) {
      return res.status(400).json({ error: "User and event are required." });
    }
    const eventId = participantData.event._id;
    if (!isValidObjectId(eventId)) {
      return res.status(400).json({ error: "Invalid event ID." });
    }

    const existing = await participant.findOne({
      "user.id": participantData.user.id,
      "event._id": eventId,
    });
    if (existing) {
      return res.status(409).json({ error: "You have already joined this event." });
    }

    const result = await participant.insertOne(participantData);
    res.status(201).json({
      message: "Participant added successfully",
      participantId: result.insertedId,
    });
  } catch (err) {
    console.error("Error adding participant:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/joined-events/:userId", async (req, res) => {
  const userId = req.params.userId;

  try {
    const myJoinedEvents = await participant
      .find({ "user.id": userId })
      .toArray();
    res.send(myJoinedEvents);
  } catch (err) {
    console.error("Error fetching joined events:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.delete("/participants/:id", async (req, res) => {
  const id = req.params.id;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid participant ID." });
  }

  try {
    const registration = await participant.findOne({ _id: new ObjectId(id) });
    if (!registration) {
      return res.status(404).json({ error: "Registration not found." });
    }

    const eventId = registration.event?._id;
    const deleted = await participant.deleteOne({ _id: new ObjectId(id) });

    if (deleted.deletedCount > 0 && isValidObjectId(eventId)) {
      const event = await eventsCollection.findOne({ _id: new ObjectId(eventId) });
      if (event) {
        await eventsCollection.updateOne(
          { _id: new ObjectId(eventId) },
          { $set: { participants: Math.max(Number(event.participants) - 1, 0) } },
        );
      }
    }

    res.json({ message: "Registration removed successfully." });
  } catch (err) {
    console.error("Error removing participant:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/newsletter", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }

  try {
    await newsletterCollection.updateOne(
      { email },
      { $setOnInsert: { email, subscribedAt: new Date() } },
      { upsert: true },
    );
    res.status(201).json({ message: "Subscribed successfully." });
  } catch (err) {
    console.error("Error subscribing newsletter:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Vercel invokes the exported Express app as a serverless function.
// Keep the listener for local development only.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

export default app;
