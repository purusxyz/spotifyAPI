import type { SessionOptions } from "express-session";

export const sessionConfig: SessionOptions = {
  secret: process.env.SESSION_SECRET || "dev_secret_change",
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    maxAge: 1000 * 60 * 60 * 24 // 1 day
  }
};
