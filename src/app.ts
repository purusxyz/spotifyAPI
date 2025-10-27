import express from "express";
import session from "express-session";
import dotenv from "dotenv";
import spotifyRouter from "./routes/spotify";
import { sessionConfig } from "./config/session";

dotenv.config();

const app = express();
app.use(express.json());
app.use(session(sessionConfig));

// Mount Spotify routes
app.use("/spotify", spotifyRouter);

// Health check
app.get("/", (req, res) => {
  res.json({ status: "ok", msg: "Spotify integration server" });
});

export default app;
