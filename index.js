import express from "express";
import { MongoClient, ObjectId } from "mongodb";
import cors from "cors";
import "dotenv/config";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());
app.use(
  cors({
    origin: "*",
  }),
);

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

  const myJoinedEvents = await participant
    .find({ "user.id": userId })
    .toArray();

  res.send(myJoinedEvents);
});

// Vercel invokes the exported Express app as a serverless function.
// Keep the listener for local development only.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

export default app;
